<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/**
 * The engagement store on the kit's own SQLite file (the PHP kit has no Prisma, so unlike the Node kit it needs no separate file).
 * One BEGIN IMMEDIATE transaction per command: SQLite then allows a single writer, so two redemptions for the same member
 * are decided one after the other, never on the same stale view. Same tables and behaviour as the Node store.
 */
final class Store
{
    public string $tenant;

    /** Stores that own an approval subject settle their request here, in the same transaction. */
    public array $approvalHandlers = [];

    public function __construct(string $tenant = 'kit') { $this->tenant = $tenant; }

    public static function schemaSql(): string
    {
        $file = __DIR__ . '/schema.sql';
        if (!is_file($file)) throw new EngagementError('schema_missing', 'engagement schema.sql is missing from this kit');
        return (string) file_get_contents($file);
    }

    public function migrate(): void
    {
        // Before 0.3 eng_referrals had one row per code and was never written by any kit. An empty table of that shape is replaced.
        $old = Db::one("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'eng_referrals'");
        if ($old && str_contains((string) $old['sql'], "'issued'") && (int) Db::value('SELECT COUNT(*) FROM eng_referrals') === 0) {
            Db::pdo()->exec('DROP INDEX IF EXISTS eng_referrals_one_referee; DROP TABLE eng_referrals;');
        }
        // 0.7: eng_referrals gains release and cancel columns and the 'cancelled' state (a CHECK cannot be altered: rebuild, keeping rows).
        $ref = Db::one("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'eng_referrals'");
        if ($ref && !str_contains((string) $ref['sql'], "'cancelled'") && str_contains((string) $ref['sql'], 'referee_contact_id TEXT NOT NULL')) {
            Db::pdo()->exec('ALTER TABLE eng_referrals RENAME TO eng_referrals_v06; DROP INDEX IF EXISTS eng_referrals_code; DROP INDEX IF EXISTS eng_referrals_open;');
            Db::pdo()->exec(self::schemaSql());
            Db::pdo()->exec('INSERT INTO eng_referrals (id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at, qualified_by, rewarded_at)
                SELECT id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at, qualified_by, rewarded_at FROM eng_referrals_v06; DROP TABLE eng_referrals_v06;');
        }
        Db::pdo()->exec(self::schemaSql());
        // 0.4: refunded_minor on eng_activities (files created by 0.3 lack it).
        $cols = array_column(Db::all('PRAGMA table_info(eng_activities)'), 'name');
        if (!in_array('refunded_minor', $cols, true)) Db::pdo()->exec('ALTER TABLE eng_activities ADD COLUMN refunded_minor INTEGER NOT NULL DEFAULT 0');
        // 0.6: tier-only rewards.
        if (!in_array('min_tier', array_column(Db::all('PRAGMA table_info(eng_rewards)'), 'name'), true)) Db::pdo()->exec('ALTER TABLE eng_rewards ADD COLUMN min_tier TEXT');
    }

    public function tx(callable $fn): mixed { return Db::tx($fn); }

    // ---- row mapping -------------------------------------------------------------------------

    private static function str(mixed $v): ?string { return $v === null ? null : (string) $v; }

    public static function toAccount(array $r): array
    {
        return [
            'id' => (string) $r['id'], 'programId' => (string) $r['program_id'], 'status' => (string) $r['status'], 'balance' => (int) $r['balance'], 'held' => (int) $r['held'], 'debt' => (int) $r['debt'],
            'totals' => ['earned' => (int) $r['earned'], 'spent' => (int) $r['spent'], 'expired' => (int) $r['expired'], 'reversed' => (int) $r['reversed'], 'adjusted' => (int) $r['adjusted']],
            'lastActivityAt' => self::str($r['last_activity_at']), 'revision' => (int) $r['revision'],
        ];
    }

    private static function toEntry(array $r): array
    {
        return [
            'id' => (string) $r['id'], 'accountId' => (string) $r['account_id'], 'kind' => (string) $r['kind'], 'delta' => (int) $r['delta'], 'balanceAfter' => (int) $r['balance_after'], 'heldAfter' => (int) $r['held_after'],
            'key' => (string) $r['key'], 'sourceType' => self::str($r['source_type']), 'sourceId' => self::str($r['source_id']), 'undoes' => self::str($r['undoes']), 'approvalId' => self::str($r['approval_id']),
            'note' => self::str($r['note']), 'actor' => self::str($r['actor']), 'at' => (string) $r['at'], 'lotEffects' => json_decode((string) $r['lot_effects'], true) ?: [],
        ];
    }

    private static function toLot(array $r): array
    {
        return ['id' => (string) $r['id'], 'accountId' => (string) $r['account_id'], 'entryId' => (string) $r['entry_id'], 'original' => (int) $r['original'], 'remaining' => (int) $r['remaining'], 'earnedAt' => (string) $r['earned_at'], 'expiresAt' => self::str($r['expires_at']), 'state' => (string) $r['state']];
    }

    private static function toHold(array $r): array
    {
        return ['id' => (string) $r['id'], 'accountId' => (string) $r['account_id'], 'amount' => (int) $r['amount'], 'state' => (string) $r['state'], 'key' => (string) $r['key'], 'createdAt' => (string) $r['created_at'], 'expiresAt' => (string) $r['expires_at'], 'settledAt' => self::str($r['settled_at'])];
    }

    // ---- programs, meta, attention -----------------------------------------------------------

    /** The member's tier now: earned (eng_tier_states), raised by an active approved override. */
    public function effectiveTierOf(string $accountId, string $now): array
    {
        $a = Db::one('SELECT program_id FROM eng_accounts WHERE id = ?', [$accountId]);
        $ladder = $a ? ($this->config((string) $a['program_id'])['ladder'] ?? null) : null;
        $earned = Db::value('SELECT tier FROM eng_tier_states WHERE account_id = ?', [$accountId]);
        $earned = $earned === null || $earned === false ? null : (string) $earned;
        $o = Db::one("SELECT tier, until FROM eng_tier_overrides WHERE account_id = ? AND state = 'active' AND until > ? ORDER BY at DESC LIMIT 1", [$accountId, $now]);
        $override = $o ? ['tier' => (string) $o['tier'], 'until' => (string) $o['until']] : null;
        if (!$ladder) return ['tier' => null, 'earned' => null, 'override' => null];
        return Tiers::effectiveTier($ladder, $earned, $override, $now) + ['earned' => $earned, 'override' => $override];
    }

    public function config(string $programId): array
    {
        $r = Db::one('SELECT config FROM eng_programs WHERE id = ? AND tenant_id = ?', [$programId, $this->tenant]);
        if (!$r) throw new EngagementError('unknown_program', "unknown program $programId");
        return json_decode((string) $r['config'], true);
    }

    public function policy(string $programId): array { return Program::policyOf($this->config($programId)); }
    public function rules(string $programId): array { return $this->config($programId)['rules']; }

    public function addProgram(string $id, array $config, string $now): void
    {
        Db::exec('INSERT INTO eng_programs (id, tenant_id, key, config, status, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING', [$id, $this->tenant, $config['key'], Units::json($config), $config['status'], $now]);
    }

    public function updateProgram(string $id, array $config, string $now): void
    {
        $bad = Program::validate($config);
        if ($bad) throw new EngagementError('invalid_program', implode('; ', $bad));
        $json = Units::json($config);
        if (Db::exec('UPDATE eng_programs SET config = ?, status = ? WHERE id = ? AND tenant_id = ? AND config <> ?', [$json, $config['status'], $id, $this->tenant, $json]) > 0) $this->setMeta("program-updated:$id", $now, $now);
    }

    public function getMeta(string $key): ?string
    {
        $v = Db::value('SELECT value FROM eng_meta WHERE key = ?', ["{$this->tenant}:$key"]);
        return $v === null ? null : (string) $v;
    }

    public function setMeta(string $key, string $value, string $now): void
    {
        Db::exec('INSERT INTO eng_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', ["{$this->tenant}:$key", $value, $now]);
    }

    public function attention(string $kind, string $ref, array $detail, string $now): void
    {
        Db::exec("INSERT INTO eng_attention (id, tenant_id, kind, ref, detail, state, created_at) VALUES (?,?,?,?,?,'open',?) ON CONFLICT(tenant_id, kind, ref) DO NOTHING", [Units::uuid(), $this->tenant, $kind, $ref, Units::json($detail), $now]);
    }

    public function openAttention(): array
    {
        return array_map(fn($r) => ['id' => (string) $r['id'], 'kind' => (string) $r['kind'], 'ref' => (string) $r['ref'], 'detail' => json_decode((string) $r['detail'], true), 'createdAt' => (string) $r['created_at']],
            Db::all("SELECT * FROM eng_attention WHERE tenant_id = ? AND state = 'open' ORDER BY created_at, id", [$this->tenant]));
    }

    public function resolveAttention(string $id, string $by, string $resolution, string $now): bool
    {
        return Db::exec("UPDATE eng_attention SET state = 'resolved', resolved_at = ?, resolved_by = ?, resolution = ? WHERE id = ? AND tenant_id = ? AND state = 'open'", [$now, $by, mb_substr($resolution, 0, 300), $id, $this->tenant]) === 1;
    }

    // ---- accounts and the ledger -------------------------------------------------------------

    /** Find or create the member's account. A new account needs the consent the program asks for and the member's confirmation that they are an adult. */
    public function enrol(string $programId, array $subject, ?array $consent = null, array $opts = []): array
    {
        return $this->tx(function () use ($programId, $subject, $consent, $opts) {
            $found = Db::one('SELECT * FROM eng_accounts WHERE program_id = ? AND subject_type = ? AND subject_id = ?', [$programId, $subject['type'], $subject['id']]);
            if ($found) return self::toAccount($found);
            if (empty($opts['migrated'])) {
                $c = $this->config($programId);
                if ($c['enrolment']['consentRequired'] && !$consent) throw new EngagementError('consent_required', "this program needs the member's consent before an account is opened");
                if ($c['enrolment']['adultConfirmationRequired'] && empty($opts['adultConfirmedAt'])) throw new EngagementError('adult_confirmation_required', 'members must confirm they are 18 or older (the parent or guardian enrols for a child)');
            }
            $a = Ledger::openAccount(Units::uuid(), $programId);
            Db::exec('INSERT INTO eng_accounts (id, tenant_id, program_id, subject_type, subject_id, status, balance, held, debt, earned, spent, expired, reversed, adjusted, last_activity_at, consent_at, consent_version, opened_at, adult_confirmed_at, revision)
                VALUES (?,?,?,?,?,?,0,0,0,0,0,0,0,0,NULL,?,?,?,?,0)', [$a['id'], $this->tenant, $programId, $subject['type'], $subject['id'], $a['status'], $consent['at'] ?? null, $consent['version'] ?? null, $opts['now'] ?? $consent['at'] ?? Units::now(), $opts['adultConfirmedAt'] ?? null]);
            return $a;
        });
    }

    public function run(string $accountId, array $command, ?string $now = null): array
    {
        $now ??= Units::now();
        return $this->tx(fn() => $this->runInside($accountId, $command, $now));
    }

    /** Evaluate an activity against the program's rules and post every match, atomically. */
    public function record(string $accountId, array $activity, ?string $now = null): array
    {
        $now ??= $activity['at'];
        return $this->tx(function () use ($accountId, $activity, $now) {
            $a = Db::one('SELECT program_id FROM eng_accounts WHERE id = ?', [$accountId]);
            Db::exec('INSERT INTO eng_activities (tenant_id, account_id, source, activity_id, kind, amount_minor, eligible_minor, at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
                [$this->tenant, $accountId, $activity['source'], $activity['id'], $activity['kind'], $activity['amountMinor'] ?? null, $activity['eligibleAmountMinor'] ?? null, $activity['at']]);
            $out = [];
            foreach (Rules::evaluate($this->rules((string) $a['program_id']), $activity) as $m) {
                $out[] = $this->runInside($accountId, ['type' => 'earn', 'key' => $m['key'], 'amount' => $m['amount'], 'sourceType' => $activity['source'], 'sourceId' => $activity['id'], 'note' => "rule {$m['ruleId']}@{$m['ruleVersion']}"], $now);
            }
            return $out;
        });
    }

    public function runInside(string $accountId, array $command, string $now): array
    {
        $row = Db::one('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?', [$accountId, $this->tenant]);
        if (!$row) throw new EngagementError('unknown_account', "no account $accountId");
        $account = self::toAccount($row);
        $lots = array_map([self::class, 'toLot'], Db::all("SELECT * FROM eng_lots WHERE account_id = ? AND state = 'open'", [$accountId]));
        $holds = array_map([self::class, 'toHold'], Db::all("SELECT * FROM eng_holds WHERE account_id = ? AND state = 'held'", [$accountId]));
        $need = Commands::lookupsFor($command);
        $prior = isset($need['entryKey']) ? Db::one('SELECT * FROM eng_entries WHERE account_id = ? AND key = ?', [$accountId, $need['entryKey']]) : null;
        $priorHold = isset($need['holdKey']) ? Db::one('SELECT * FROM eng_holds WHERE account_id = ? AND key = ?', [$accountId, $need['holdKey']]) : null;
        $target = isset($need['targetEntryId']) ? Db::one('SELECT * FROM eng_entries WHERE id = ? AND account_id = ?', [$need['targetEntryId'], $accountId]) : null;
        $targetLots = $target ? array_map([self::class, 'toLot'], Db::all('SELECT * FROM eng_lots WHERE entry_id = ?', [(string) $target['id']])) : [];
        $undone = $target ? (int) Db::value('SELECT COALESCE(SUM(ABS(delta)),0) FROM eng_entries WHERE undoes = ?', [(string) $target['id']]) : 0;
        $decision = Commands::decide([
            'view' => ['account' => $account, 'lots' => $lots, 'holds' => $holds],
            'prior' => $prior ? self::toEntry($prior) : null, 'priorHold' => $priorHold ? self::toHold($priorHold) : null,
            'target' => $target ? self::toEntry($target) : null, 'targetLots' => $targetLots, 'alreadyUndone' => $undone,
        ], $command, ['now' => $now, 'policy' => $this->policy($account['programId']), 'newId' => fn(string $k) => Units::uuid()]);
        if ($decision['outcome'] === 'applied') $this->persist($decision, $account, $now);
        return $decision;
    }

    private function persist(array $d, array $before, string $now): void
    {
        $a = $d['account'];
        $changed = Db::exec('UPDATE eng_accounts SET status=?, balance=?, held=?, debt=?, earned=?, spent=?, expired=?, reversed=?, adjusted=?, last_activity_at=?, revision=? WHERE id=? AND revision=?',
            [$a['status'], $a['balance'], $a['held'], $a['debt'], $a['totals']['earned'], $a['totals']['spent'], $a['totals']['expired'], $a['totals']['reversed'], $a['totals']['adjusted'], $a['lastActivityAt'], $a['revision'], $a['id'], $before['revision']]);
        if ($changed !== 1) throw new EngagementError('stale_revision', 'stale_revision');
        $seq = (int) Db::value('SELECT COALESCE(MAX(seq),0) FROM eng_entries WHERE account_id = ?', [$a['id']]);
        foreach ($d['entries'] as $e) {
            Db::exec('INSERT INTO eng_entries (id, tenant_id, account_id, seq, kind, delta, balance_after, held_after, key, source_type, source_id, undoes, approval_id, note, actor, lot_effects, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                [$e['id'], $this->tenant, $a['id'], ++$seq, $e['kind'], $e['delta'], $e['balanceAfter'], $e['heldAfter'], $e['key'], $e['sourceType'], $e['sourceId'], $e['undoes'], $e['approvalId'], $e['note'], $e['actor'], Units::json($e['lotEffects']), $e['at']]);
        }
        foreach ($d['lots'] as $l) {
            Db::exec('INSERT INTO eng_lots (id, tenant_id, account_id, entry_id, original, remaining, earned_at, expires_at, state) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET remaining = excluded.remaining, state = excluded.state',
                [$l['id'], $this->tenant, $l['accountId'], $l['entryId'], $l['original'], $l['remaining'], $l['earnedAt'], $l['expiresAt'], $l['state']]);
        }
        foreach ($d['holds'] as $h) {
            Db::exec('INSERT INTO eng_holds (id, tenant_id, account_id, amount, state, key, created_at, expires_at, settled_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state = excluded.state, settled_at = excluded.settled_at',
                [$h['id'], $this->tenant, $h['accountId'], $h['amount'], $h['state'], $h['key'], $h['createdAt'], $h['expiresAt'], $h['settledAt']]);
        }
        foreach (Events::forDecision($d, ['tenant' => $this->tenant, 'program' => $a['programId'], 'now' => $now, 'previousStatus' => $before['status']]) as $ev) {
            Db::exec('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING', [$ev['id'], $this->tenant, $ev['type'], Units::json($ev), $now]);
        }
    }

    public function history(string $accountId): array
    {
        return [
            'account' => self::toAccount(Db::one('SELECT * FROM eng_accounts WHERE id = ?', [$accountId]) ?? throw new EngagementError('unknown_account', "no account $accountId")),
            'entries' => array_map([self::class, 'toEntry'], Db::all('SELECT * FROM eng_entries WHERE account_id = ? ORDER BY seq', [$accountId])),
            'lots' => array_map([self::class, 'toLot'], Db::all('SELECT * FROM eng_lots WHERE account_id = ?', [$accountId])),
            'holds' => array_map([self::class, 'toHold'], Db::all('SELECT * FROM eng_holds WHERE account_id = ?', [$accountId])),
        ];
    }

    /** Accounts a subject (contact) holds, one per program. */
    public function accountsOfSubject(string $subjectId): array
    {
        return array_map(fn($r) => self::toAccount($r) + ['programKey' => (string) $r['program_key']],
            Db::all("SELECT a.*, p.key AS program_key FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.subject_type = 'contact' AND a.subject_id = ? AND a.tenant_id = ?", [$subjectId, $this->tenant]));
    }

    /** Take back what an activity earned (a cancelled or refunded order). Whatever cannot be recovered is raised for a person. */
    /** Record a refund of part or all of an activity and take back the matching share of what it earned. Port of SqliteEngagement.refundSource. */
    public function refundSource(array $in): array
    {
        return $this->tx(function () use ($in) {
            $amount = $in['amountMinor'];
            if (!is_int($amount) || $amount <= 0) throw new EngagementError('invalid_amount', 'refund amount must be a whole number of cents above 0');
            $key = mb_substr(trim((string) $in['refundKey']), 0, 120);
            if ($key === '') throw new EngagementError('invalid_refund', 'a refund reference is required');
            [$st, $sid, $now, $by] = [$in['sourceType'], $in['sourceId'], $in['now'], $in['by']];
            $replay = Db::exec('INSERT INTO eng_refunds (tenant_id, source, source_id, refund_key, amount_minor, by, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', [$this->tenant, $st, $sid, $key, $amount, $by, $now]) === 0;
            $act = Db::one('SELECT MAX(amount_minor) AS amount, MAX(eligible_minor) AS eligible FROM eng_activities WHERE tenant_id = ? AND source = ? AND activity_id = ?', [$this->tenant, $st, $sid]);
            $total = $act['amount'] === null ? (int) ($in['totalMinor'] ?? 0) : (int) $act['amount'];
            $eligible = $act['eligible'] === null ? $total : (int) $act['eligible'];
            $sum = (int) Db::value('SELECT COALESCE(SUM(amount_minor),0) FROM eng_refunds WHERE tenant_id = ? AND source = ? AND source_id = ?', [$this->tenant, $st, $sid]);
            $refunded = $total > 0 ? min($total, $sum) : $sum;
            $share = ['totalMinor' => $total, 'eligibleMinor' => $eligible, 'refundedMinor' => $refunded];
            $refEligible = Refunds::refundedEligible($share);
            $full = $total > 0 && $refunded >= $total;
            Db::exec('UPDATE eng_activities SET refunded_minor = ?, reversed_at = CASE WHEN ? THEN COALESCE(reversed_at, ?) ELSE reversed_at END WHERE tenant_id = ? AND source = ? AND activity_id = ?', [$refEligible, $full ? 1 : 0, $now, $this->tenant, $st, $sid]);
            $took = 0; $unrecovered = 0;
            foreach (Db::all("SELECT id, account_id, key, delta FROM eng_entries WHERE source_type = ? AND source_id = ? AND kind = 'earn' AND tenant_id = ?", [$st, $sid, $this->tenant]) as $e) {
                $undone = (int) Db::value('SELECT COALESCE(SUM(ABS(delta)),0) FROM eng_entries WHERE undoes = ?', [$e['id']]);
                $unrec = (int) Db::value("SELECT COALESCE(SUM(json_extract(detail, '$.unrecovered')),0) FROM eng_attention WHERE tenant_id = ? AND kind = 'unrecovered_refund' AND ref LIKE ?", [$this->tenant, "$st:$sid:{$e['account_id']}%"]);
                $take = Refunds::awardToTakeBack((int) $e['delta'], $undone + $unrec, $share);
                if ($take <= 0) continue;
                $d = $this->runInside((string) $e['account_id'], ['type' => 'undo', 'key' => "refund:{$e['key']}:$key", 'targetId' => (string) $e['id'], 'amount' => $take, 'note' => "refund $key: $st $sid", 'actor' => $by], $now);
                if ($d['outcome'] === 'applied') $took += $take - $d['unrecovered'];
                if ($d['unrecovered'] > 0) {
                    $unrecovered += $d['unrecovered'];
                    $this->attention('unrecovered_refund', "$st:$sid:{$e['account_id']}:$key", ['account' => (string) $e['account_id'], 'order' => $sid, 'unrecovered' => $d['unrecovered']], $now);
                }
            }
            return ['refundedMinor' => $refunded, 'totalMinor' => $total, 'refundedEligibleMinor' => $refEligible, 'full' => $full, 'tookBack' => $took, 'unrecovered' => $unrecovered, 'replay' => $replay];
        });
    }

    /** Why an activity earned what it earned: recorded activity, entries, refunds and open attention items. */
    public function explainSource(string $st, string $sid): array
    {
        $activities = array_map(fn($r) => ['program' => (string) $r['program_key'], 'accountId' => (string) $r['account_id'], 'kind' => (string) $r['kind'], 'amountMinor' => $r['amount_minor'] === null ? null : (int) $r['amount_minor'],
            'eligibleMinor' => $r['eligible_minor'] === null ? null : (int) $r['eligible_minor'], 'refundedMinor' => (int) $r['refunded_minor'], 'at' => (string) $r['at'], 'reversedAt' => $r['reversed_at']],
            Db::all('SELECT v.*, p.key AS program_key FROM eng_activities v JOIN eng_accounts a ON a.id = v.account_id JOIN eng_programs p ON p.id = a.program_id WHERE v.tenant_id = ? AND v.source = ? AND v.activity_id = ?', [$this->tenant, $st, $sid]));
        $entries = array_map(fn($r) => ['accountId' => (string) $r['account_id'], 'kind' => (string) $r['kind'], 'delta' => (int) $r['delta'], 'note' => $r['note'], 'actor' => $r['actor'], 'at' => (string) $r['at']],
            Db::all('SELECT * FROM eng_entries WHERE tenant_id = ? AND source_type = ? AND source_id = ? ORDER BY at, seq', [$this->tenant, $st, $sid]));
        $refunds = array_map(fn($r) => ['reference' => (string) $r['refund_key'], 'amountMinor' => (int) $r['amount_minor'], 'by' => (string) $r['by'], 'at' => (string) $r['at']],
            Db::all('SELECT * FROM eng_refunds WHERE tenant_id = ? AND source = ? AND source_id = ? ORDER BY at', [$this->tenant, $st, $sid]));
        $attention = array_values(array_filter($this->openAttention(), fn($a) => str_starts_with($a['ref'], "$st:$sid:")));
        return ['activities' => $activities, 'entries' => $entries, 'refunds' => $refunds, 'attention' => $attention];
    }

    public function reverseSource(string $sourceType, string $sourceId, string $now, string $actor): array
    {
        return $this->tx(function () use ($sourceType, $sourceId, $now, $actor) {
            Db::exec('UPDATE eng_activities SET reversed_at = ? WHERE tenant_id = ? AND source = ? AND activity_id = ? AND reversed_at IS NULL', [$now, $this->tenant, $sourceType, $sourceId]);
            $reversed = 0; $unrecovered = 0; $accounts = [];
            foreach (Db::all("SELECT id, account_id, key FROM eng_entries WHERE source_type = ? AND source_id = ? AND kind = 'earn' AND tenant_id = ?", [$sourceType, $sourceId, $this->tenant]) as $e) {
                $d = $this->runInside((string) $e['account_id'], ['type' => 'undo', 'key' => 'refund:' . $e['key'], 'targetId' => (string) $e['id'], 'note' => "reversed: $sourceType $sourceId", 'actor' => $actor], $now);
                if ($d['outcome'] === 'applied') { $reversed += abs($d['entries'][0]['delta'] ?? 0); $accounts[(string) $e['account_id']] = true; }
                if ($d['unrecovered'] > 0) {
                    $unrecovered += $d['unrecovered'];
                    $this->attention('unrecovered_refund', "$sourceType:$sourceId:{$e['account_id']}", ['account' => (string) $e['account_id'], 'order' => $sourceId, 'unrecovered' => $d['unrecovered']], $now);
                }
            }
            return ['reversed' => $reversed, 'unrecovered' => $unrecovered, 'accounts' => count($accounts)];
        });
    }

    // ---- approvals ---------------------------------------------------------------------------

    private static function toApproval(array $r): array
    {
        return [
            'id' => (string) $r['id'], 'subject' => (string) $r['subject'], 'accountId' => self::str($r['account_id']), 'amount' => (int) $r['amount'], 'reason' => (string) $r['reason'], 'requestedBy' => (string) $r['requested_by'],
            'requestedAt' => (string) $r['requested_at'], 'state' => (string) $r['state'], 'decidedBy' => self::str($r['decided_by']), 'decidedAt' => self::str($r['decided_at']), 'lapsesAt' => (string) $r['lapses_at'],
            'mode' => (string) $r['mode'], 'coolOffUntil' => self::str($r['cool_off_until']), 'needs' => json_decode((string) $r['needs'], true) ?: [], 'grants' => json_decode((string) $r['grants'], true) ?: [],
        ];
    }

    public function approval(string $id): ?array
    {
        $r = Db::one('SELECT * FROM eng_approvals WHERE id = ? AND tenant_id = ?', [$id, $this->tenant]);
        return $r ? self::toApproval($r) : null;
    }

    public function saveApproval(array $a, bool $direct = false): void
    {
        Db::exec('INSERT INTO eng_approvals (id, tenant_id, subject, account_id, amount, reason, requested_by, requested_at, state, decided_by, decided_at, lapses_at, mode, cool_off_until, needs, grants, direct)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state = excluded.state, decided_by = excluded.decided_by, decided_at = excluded.decided_at, grants = excluded.grants',
            [$a['id'], $this->tenant, $a['subject'], $a['accountId'], $a['amount'], $a['reason'], $a['requestedBy'], $a['requestedAt'], $a['state'], $a['decidedBy'], $a['decidedAt'], $a['lapsesAt'], $a['mode'], $a['coolOffUntil'], Units::json($a['needs']), Units::json($a['grants']), $direct ? 1 : 0]);
    }

    public function pendingApprovals(): array
    {
        return array_map([self::class, 'toApproval'], Db::all("SELECT * FROM eng_approvals WHERE tenant_id = ? AND state = 'pending' ORDER BY requested_at, id", [$this->tenant]));
    }

    /** Solo-mode approvals decided by the requester in the period: the operator's weekly digest. */
    public function soloDigest(string $from, string $to): array
    {
        return array_map([self::class, 'toApproval'], Db::all("SELECT * FROM eng_approvals WHERE tenant_id = ? AND mode = 'solo' AND state = 'approved' AND decided_by = requested_by AND decided_at >= ? AND decided_at < ?", [$this->tenant, $from, $to]));
    }

    /** Small adjustments apply at once; larger ones wait for a second person (team) or the owner after a cool-off (solo). */
    public function requestAdjustment(string $accountId, int $amount, string $reason, string $by, string $now): array
    {
        return $this->tx(function () use ($accountId, $amount, $reason, $by, $now) {
            $acct = Db::one('SELECT program_id FROM eng_accounts WHERE id = ?', [$accountId]);
            $settings = $this->config((string) $acct['program_id'])['approvals'];
            $req = Approvals::request(['id' => Units::uuid(), 'subject' => 'adjustment', 'accountId' => $accountId, 'amount' => $amount, 'reason' => $reason, 'requestedBy' => $by, 'now' => $now, 'settings' => $settings]);
            if (!Approvals::requirementFor($settings, 'adjustment', $amount)['required']) {
                $done = array_merge($req, ['state' => 'approved', 'decidedAt' => $now, 'needs' => [], 'coolOffUntil' => null]);
                $this->saveApproval($done, true);
                $decision = $this->runInside($accountId, ['type' => 'adjust', 'key' => Approvals::adjustmentKey($done), 'amount' => $amount, 'approvalId' => $done['id'], 'note' => $done['reason'], 'actor' => $by], $now);
                return ['approval' => $done, 'decision' => $decision];
            }
            $this->saveApproval($req);
            return ['approval' => $req, 'decision' => null];
        });
    }

    /** Approve or decline. An approved adjustment is posted in the same transaction; a decided redemption continues or is cancelled. */
    public function decideRequest(string $id, array $in): array
    {
        return $this->tx(function () use ($id, $in) {
            $req = $this->approval($id);
            if (!$req) return ['ok' => false, 'refusal' => 'unknown_request'];
            $r = Approvals::decide($req, $in);
            if (!$r['ok']) return $r;
            $this->saveApproval($r['request']);
            $decision = null;
            if ($r['request']['subject'] === 'redemption' && $r['request']['state'] !== 'pending') $this->settleRedemptionApproval($r['request'], $in['now']);
            if ($r['request']['state'] !== 'pending' && isset($this->approvalHandlers[$r['request']['subject']])) ($this->approvalHandlers[$r['request']['subject']])($r['request'], $in['now']);
            if ($r['request']['state'] === 'approved' && $r['request']['subject'] === 'adjustment' && $r['request']['accountId']) {
                $decision = $this->runInside($r['request']['accountId'], ['type' => 'adjust', 'key' => Approvals::adjustmentKey($r['request']), 'amount' => $r['request']['amount'], 'approvalId' => $r['request']['id'], 'note' => $r['request']['reason'], 'actor' => $r['request']['requestedBy']], $in['now']);
            }
            return ['ok' => true, 'approval' => $r['request'], 'decision' => $decision];
        });
    }

    // ---- rewards and redemptions -------------------------------------------------------------

    public function upsertReward(string $programId, array $r): array
    {
        return $this->tx(function () use ($programId, $r) {
            $this->config($programId);
            $bad = array_map(fn($m) => $m['path'] . ': ' . $m['message'], Program::validateRewardSeed($r));
            if ($bad) throw new EngagementError('invalid_reward', implode('; ', $bad));
            Db::exec('INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, stock, per_member_limit, available_from, available_until, status, fulfilment, approval_above, min_tier) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(program_id, key) DO UPDATE SET name = excluded.name, cost = excluded.cost, stock = excluded.stock, per_member_limit = excluded.per_member_limit, available_from = excluded.available_from, available_until = excluded.available_until, status = excluded.status, fulfilment = excluded.fulfilment, approval_above = excluded.approval_above, min_tier = excluded.min_tier',
                ["rw:$programId:{$r['key']}", $this->tenant, $programId, $r['key'], $r['name'], $r['cost'], $r['stock'] ?? null, $r['perMemberLimit'] ?? null, $r['availableFrom'] ?? null, $r['availableUntil'] ?? null, $r['status'], $r['fulfilment'] ?? 'code', $r['approvalAbove'] ?? null, $r['minTier'] ?? null]);
            return $this->rewardByKey($programId, $r['key']);
        });
    }

    private static function toReward(array $r): array
    {
        return ['id' => (string) $r['id'], 'programId' => (string) $r['program_id'], 'name' => (string) $r['name'], 'cost' => (int) $r['cost'], 'stock' => $r['stock'] === null ? null : (int) $r['stock'],
            'perMemberLimit' => $r['per_member_limit'] === null ? null : (int) $r['per_member_limit'], 'availableFrom' => self::str($r['available_from']), 'availableUntil' => self::str($r['available_until']),
            'status' => (string) $r['status'], 'fulfilment' => (string) $r['fulfilment'], 'approvalAbove' => $r['approval_above'] === null ? null : (int) $r['approval_above'],
            'restricted' => (int) $r['restricted'] === 1, 'cashValue' => (int) $r['cash_value'] === 1, 'luckBased' => (int) $r['luck_based'] === 1, 'minTier' => self::str($r['min_tier'] ?? null)];
    }

    public function rewardByKey(string $programId, string $key): ?array
    {
        $r = Db::one('SELECT * FROM eng_rewards WHERE program_id = ? AND key = ? AND tenant_id = ?', [$programId, $key, $this->tenant]);
        return $r ? self::toReward($r) : null;
    }

    private static function toRedemption(array $r): array
    {
        return ['id' => (string) $r['id'], 'accountId' => (string) $r['account_id'], 'rewardId' => (string) $r['reward_id'], 'cost' => (int) $r['cost'], 'state' => (string) $r['state'], 'key' => (string) $r['key'],
            'holdId' => self::str($r['hold_id']), 'reference' => self::str($r['reference']), 'requestedBy' => (string) $r['requested_by'], 'approvedBy' => self::str($r['approved_by']), 'at' => (string) $r['at'],
            'settledAt' => self::str($r['settled_at']), 'approvalId' => self::str($r['approval_id']), 'note' => self::str($r['note'])];
    }

    public function redemptionsOf(string $accountId): array
    {
        return array_map([self::class, 'toRedemption'], Db::all('SELECT * FROM eng_redemptions WHERE account_id = ? ORDER BY at DESC, rowid DESC', [$accountId]));
    }

    public function redemptionByCode(string $code): ?array
    {
        $r = Db::one('SELECT * FROM eng_redemptions WHERE reference = ?', [$code]);
        return $r ? self::toRedemption($r) : null;
    }

    public function openRedemptions(): array
    {
        return array_map(fn($r) => self::toRedemption($r) + ['rewardName' => (string) $r['reward_name']],
            Db::all("SELECT r.*, w.name AS reward_name FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE r.tenant_id = ? AND r.state IN ('held','awaiting_approval') ORDER BY r.at DESC, r.rowid DESC", [$this->tenant]));
    }

    /** Redeem a reward → voucher (value set aside) or awaiting approval. in = accountId, rewardKey, key, by, now, clientPrice?, voucherMinutes?, codePrefix?, random? */
    public function redeem(array $in): array
    {
        return $this->tx(function () use ($in) {
            $acct = Db::one('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?', [$in['accountId'], $this->tenant]);
            if (!$acct) throw new EngagementError('unknown_account', "no account {$in['accountId']}");
            $programId = (string) $acct['program_id'];
            $reward = $this->rewardByKey($programId, $in['rewardKey']);
            if (!$reward) return ['ok' => false, 'refusal' => 'unknown_reward'];
            $prior = Db::one('SELECT * FROM eng_redemptions WHERE account_id = ? AND key = ?', [$in['accountId'], $in['key']]);
            if ($prior) {
                $p = self::toRedemption($prior);
                return $p['rewardId'] === $reward['id'] ? ['ok' => true, 'redemption' => $p, 'replayed' => true, 'clientPriceIgnored' => false] : ['ok' => false, 'refusal' => 'key_conflict'];
            }
            $config = $this->config($programId);
            $live = "('requested','awaiting_approval','held','fulfilled')";
            $memberCount = (int) Db::value("SELECT COUNT(*) FROM eng_redemptions WHERE account_id = ? AND reward_id = ? AND state IN $live", [$in['accountId'], $reward['id']]);
            $committed = (int) Db::value("SELECT COUNT(*) FROM eng_redemptions WHERE reward_id = ? AND state IN $live", [$reward['id']]);
            $checkIn = ['reward' => $reward, 'programId' => $programId, 'now' => $in['now'], 'memberCount' => $memberCount, 'committed' => $committed, 'clientPrice' => $in['clientPrice'] ?? null, 'programApprovalAbove' => $config['approvals']['redemptionApprovalAbove']];
            if (!empty($reward['minTier']) && !empty($config['ladder'])) {
                $rank = function (?string $k) use ($config): int { if ($k === null) return -1; foreach ($config['ladder']['tiers'] as $t) if ($t['key'] === $k) return (int) $t['rank']; return -1; };
                $req = $rank($reward['minTier']);
                $checkIn['tierRanks'] = ['required' => $req < 0 ? PHP_INT_MAX : $req, 'member' => $rank($this->effectiveTierOf($in['accountId'], $in['now'])['tier'])];
            }
            $check = Rewards::checkRedeem($checkIn);
            if (!$check['ok']) return ['ok' => false, 'refusal' => $check['refusal']];
            $id = Units::uuid();
            $base = ['id' => $id, 'accountId' => $in['accountId'], 'rewardId' => $reward['id'], 'cost' => $check['cost'], 'key' => $in['key'], 'requestedBy' => $in['by'], 'at' => $in['now']];
            if ($check['needsApproval']) {
                $a = self::toAccount($acct);
                if ($a['balance'] - $a['held'] < $check['cost']) return ['ok' => false, 'refusal' => 'insufficient_value'];
                $approval = Approvals::request(['id' => Units::uuid(), 'subject' => 'redemption', 'accountId' => $in['accountId'], 'amount' => $check['cost'], 'reason' => 'Redeem ' . $reward['name'], 'requestedBy' => $in['by'], 'now' => $in['now'], 'settings' => $config['approvals']]);
                $this->saveApproval($approval);
                Db::exec("INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, approval_id, note, at, settled_at) VALUES (?,?,?,?,?,'awaiting_approval',?,NULL,NULL,?,NULL,?,NULL,?,NULL)",
                    [$id, $this->tenant, $in['accountId'], $reward['id'], $check['cost'], $in['key'], $in['by'], $approval['id'], $in['now']]);
                return ['ok' => true, 'redemption' => self::toRedemption(Db::one('SELECT * FROM eng_redemptions WHERE id = ?', [$id])), 'approval' => $approval, 'replayed' => false, 'clientPriceIgnored' => $check['clientPriceIgnored']];
            }
            $placed = $this->placeHold($base, $in);
            if (!$placed['ok']) return ['ok' => false, 'refusal' => $placed['refusal']];
            return ['ok' => true, 'redemption' => $placed['redemption'], 'replayed' => false, 'clientPriceIgnored' => $check['clientPriceIgnored']];
        });
    }

    private function placeHold(array $base, array $o, ?array $approval = null): array
    {
        $d = $this->runInside($base['accountId'], ['type' => 'hold', 'key' => 'redeem:' . $base['key'], 'amount' => $base['cost'], 'minutes' => $o['voucherMinutes'] ?? null], $o['now']);
        if ($d['outcome'] === 'refused') return ['ok' => false, 'refusal' => $d['refusal']];
        $hold = $d['holds'][0];
        $prefix = $o['codePrefix'] ?? 'RWD';
        $code = Rewards::voucherCode($prefix, $o['random'] ?? null);
        for ($i = 0; $i < 20 && Db::value('SELECT 1 FROM eng_redemptions WHERE reference = ?', [$code]); $i++) $code = Rewards::voucherCode($prefix, $o['random'] ?? null);
        Db::exec("INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, approval_id, note, at, settled_at) VALUES (?,?,?,?,?,'held',?,?,?,?,?,?,NULL,?,NULL)
            ON CONFLICT(id) DO UPDATE SET state = 'held', hold_id = excluded.hold_id, reference = excluded.reference, approved_by = excluded.approved_by",
            [$base['id'], $this->tenant, $base['accountId'], $base['rewardId'], $base['cost'], $base['key'], $hold['id'], $code, $base['requestedBy'], $approval['by'] ?? null, $approval['id'] ?? null, $base['at']]);
        return ['ok' => true, 'redemption' => self::toRedemption(Db::one('SELECT * FROM eng_redemptions WHERE id = ?', [$base['id']]))];
    }

    private function settleRedemptionApproval(array $req, string $now): void
    {
        $row = Db::one('SELECT * FROM eng_redemptions WHERE approval_id = ?', [$req['id']]);
        if (!$row || $row['state'] !== 'awaiting_approval') return;
        $red = self::toRedemption($row);
        if ($req['state'] !== 'approved') { $this->setRedemption($red, 'cancelled', $now, 'approval declined'); return; }
        $placed = $this->placeHold($red, ['now' => $now], ['id' => $req['id'], 'by' => $req['decidedBy'] ?? 'unknown']);
        if (!$placed['ok']) $this->setRedemption($red, 'cancelled', $now, 'could not place hold: ' . $placed['refusal']);
    }

    private function setRedemption(array $r, string $to, string $now, ?string $note = null): void
    {
        $next = Rewards::move($r, $to, $now);
        Db::exec('UPDATE eng_redemptions SET state = ?, settled_at = ?, note = COALESCE(?, note) WHERE id = ?', [$next['state'], $next['settledAt'], $note, $r['id']]);
    }

    /** Staff use a voucher code: the held value becomes a spend. Vouchers issued before the migration have no hold and are only marked used. */
    public function useVoucher(string $code, string $by, string $now): array
    {
        return $this->tx(function () use ($code, $by, $now) {
            $r = $this->redemptionByCode(strtoupper(trim($code)));
            if (!$r) return ['ok' => false, 'refusal' => 'unknown_code'];
            if ($r['state'] === 'fulfilled') return ['ok' => false, 'refusal' => 'already_used'];
            if ($r['state'] !== 'held') return ['ok' => false, 'refusal' => $r['state'] === 'lapsed' ? 'expired' : 'not_usable'];
            if ($r['holdId']) {
                $d = $this->runInside($r['accountId'], ['type' => 'capture', 'holdId' => $r['holdId'], 'key' => 'spend:' . $r['id'], 'sourceType' => 'redemption', 'sourceId' => $r['id'], 'actor' => $by], $now);
                if ($d['outcome'] === 'refused') {
                    if (in_array($d['refusal'], ['hold_expired', 'hold_not_open'], true)) {
                        $this->runInside($r['accountId'], ['type' => 'lapse'], $now);
                        $this->setRedemption($r, 'lapsed', $now, 'voucher expired');
                        return ['ok' => false, 'refusal' => 'expired'];
                    }
                    return ['ok' => false, 'refusal' => 'not_usable'];
                }
            }
            $this->setRedemption($r, 'fulfilled', $now);
            return ['ok' => true, 'redemption' => $this->redemptionByCode($r['reference'])];
        });
    }

    public function cancelRedemption(string $id, string $by, string $now): bool
    {
        return $this->tx(function () use ($id, $by, $now) {
            $row = Db::one('SELECT * FROM eng_redemptions WHERE id = ?', [$id]);
            if (!$row) return false;
            $r = self::toRedemption($row);
            if (!in_array($r['state'], ['held', 'awaiting_approval', 'requested'], true)) return false;
            if ($r['holdId']) $this->runInside($r['accountId'], ['type' => 'release', 'holdId' => $r['holdId']], $now);
            $this->setRedemption($r, 'cancelled', $now, "cancelled by $by");
            return true;
        });
    }

    public function reverseRedemption(string $id, string $by, string $now): bool
    {
        return $this->tx(function () use ($id, $by, $now) {
            $row = Db::one('SELECT * FROM eng_redemptions WHERE id = ?', [$id]);
            if (!$row) return false;
            $r = self::toRedemption($row);
            $spend = Db::one('SELECT id FROM eng_entries WHERE account_id = ? AND key = ?', [$r['accountId'], 'spend:' . $r['id']]);
            if ($r['state'] !== 'fulfilled' || !$spend) return false;
            $d = $this->runInside($r['accountId'], ['type' => 'undo', 'key' => 'undo:' . $r['id'], 'targetId' => (string) $spend['id'], 'note' => "voucher reversed by $by", 'actor' => $by], $now);
            if ($d['outcome'] === 'refused') return false;
            $this->setRedemption($r, 'reversed', $now);
            return true;
        });
    }

    /** Vouchers nobody used: release the value (the ledger lapses the hold) and mark the redemption. Run from the reconcile job. */
    public function lapseRedemptions(string $now): int
    {
        $n = 0;
        foreach (Db::all("SELECT DISTINCT account_id FROM eng_holds WHERE state = 'held' AND expires_at <= ? AND tenant_id = ?", [$now, $this->tenant]) as $a) {
            $this->tx(function () use ($a, $now, &$n) {
                $this->runInside((string) $a['account_id'], ['type' => 'lapse'], $now);
                foreach (Db::all("SELECT r.* FROM eng_redemptions r JOIN eng_holds h ON h.id = r.hold_id WHERE r.account_id = ? AND r.state = 'held' AND h.state = 'lapsed'", [(string) $a['account_id']]) as $row) {
                    $this->setRedemption(self::toRedemption($row), 'lapsed', $now, 'voucher expired');
                    $n++;
                }
            });
        }
        return $n;
    }

    // ---- liability, erasure, retention -------------------------------------------------------

    public function liabilityReport(string $programId, string $now, ?int $costPerUnitMinor = null): array
    {
        $accounts = array_map([self::class, 'toAccount'], Db::all('SELECT * FROM eng_accounts WHERE program_id = ? AND tenant_id = ?', [$programId, $this->tenant]));
        $lots = array_map([self::class, 'toLot'], Db::all("SELECT l.* FROM eng_lots l JOIN eng_accounts a ON a.id = l.account_id WHERE a.program_id = ? AND l.state = 'open'", [$programId]));
        return Liability::report($programId, $now, $accounts, $lots, $costPerUnitMinor);
    }

    public function pseudonymize(string $accountId, string $now): bool { return $this->tx(fn() => $this->pseudonymizeInside($accountId, $now)); }

    private function pseudonymizeInside(string $accountId, string $now): bool
    {
        $r = Db::one('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?', [$accountId, $this->tenant]);
        if (!$r) throw new EngagementError('unknown_account', "no account $accountId");
        if ($r['status'] !== 'closed') throw new EngagementError('not_closed', 'only a closed account can be pseudonymized');
        if ($r['pseudonymized_at']) return false;
        Db::exec('UPDATE eng_accounts SET subject_id = ?, consent_at = NULL, consent_version = NULL, adult_confirmed_at = NULL, pseudonymized_at = ? WHERE id = ?', [Retention::pseudonymToken(), $now, $accountId]);
        $ev = Events::account('engagement.account.pseudonymized.v1', ['tenant' => $this->tenant, 'program' => (string) $r['program_id'], 'account' => $accountId, 'at' => $now]);
        Db::exec('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING', [$ev['id'], $this->tenant, $ev['type'], Units::json($ev), $now]);
        return true;
    }

    /** The person asked to be erased: write off what is left, close, and unlink. Safe to repeat. */
    public function erase(string $accountId, string $now, string $actor): array
    {
        return $this->tx(function () use ($accountId, $now, $actor) {
            $before = (int) Db::value('SELECT balance FROM eng_accounts WHERE id = ?', [$accountId]);
            $this->runInside($accountId, ['type' => 'forfeit', 'key' => "forfeit:erasure:$accountId", 'reason' => 'erasure', 'actor' => $actor], $now);
            $this->pseudonymizeInside($accountId, $now);
            return ['forfeited' => $before - (int) Db::value('SELECT balance FROM eng_accounts WHERE id = ?', [$accountId])];
        });
    }

    /** Monthly: remind at 18 months (consented, once), close and unlink at 24. Returns who was reminded and who was closed. */
    public function retentionSweep(string $now): array
    {
        $rows = Db::all('SELECT * FROM eng_accounts WHERE tenant_id = ? AND pseudonymized_at IS NULL', [$this->tenant]);
        $plan = Retention::plan(array_map(fn($r) => ['accountId' => (string) $r['id'], 'status' => (string) $r['status'], 'referenceAt' => self::str($r['last_activity_at']) ?? self::str($r['opened_at']), 'consented' => $r['consent_at'] !== null, 'pseudonymized' => false, 'remindedAt' => self::str($r['reminded_at'])], $rows), $now);
        $reminded = []; $closed = [];
        foreach ($plan as $step) {
            $this->tx(function () use ($step, $now, &$reminded, &$closed) {
                $r = Db::one('SELECT * FROM eng_accounts WHERE id = ?', [$step['accountId']]);
                if ($step['action'] === 'remind') {
                    Db::exec('UPDATE eng_accounts SET reminded_at = ? WHERE id = ?', [$now, $step['accountId']]);
                    $ev = Events::account('engagement.account.retention_reminder.v1', ['tenant' => $this->tenant, 'program' => (string) $r['program_id'], 'account' => $step['accountId'], 'at' => $now]);
                    Db::exec('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING', [$ev['id'], $this->tenant, $ev['type'], Units::json($ev), $now]);
                    $reminded[] = $step['accountId'];
                } else {
                    $this->runInside($step['accountId'], ['type' => 'expire'], $now);
                    $this->runInside($step['accountId'], ['type' => 'forfeit', 'key' => 'forfeit:inactivity:' . $step['accountId'], 'reason' => 'inactivity', 'actor' => 'retention-sweep'], $now);
                    $this->pseudonymizeInside($step['accountId'], $now);
                    $closed[] = $step['accountId'];
                }
            });
        }
        return ['reminded' => $reminded, 'closed' => $closed];
    }
}
