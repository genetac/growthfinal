<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Tiers on the kit's SQLite file (VALUE-TIERS-3). Port of adapters/sqlite/tiers.ts. */
final class TierStore
{
    public Store $engine;
    public function __construct(Store $engine)
    {
        $this->engine = $engine;
        $engine->approvalHandlers['tier_override'] = fn(array $req, string $now) => $this->settleOverride($req, $now);
    }
    private function tenant(): string { return $this->engine->tenant; }

    public function snapshot(string $accountId, array $ladder, string $now): array
    {
        $from = $ladder['windowDays'] === null ? '0000' : Units::iso(Units::ms($now) - (int) $ladder['windowDays'] * 86_400_000);
        $earned = (int) Db::value("SELECT COALESCE(SUM(e.delta),0) FROM eng_entries e WHERE e.account_id = ? AND e.at >= ? AND e.at <= ?
            AND (e.kind = 'earn' OR (e.kind = 'reverse' AND e.undoes IN (SELECT id FROM eng_entries WHERE account_id = ? AND kind = 'earn')))", [$accountId, $from, $now, $accountId]);
        $act = Db::one('SELECT COALESCE(SUM(MAX(0, COALESCE(eligible_minor, amount_minor, 0) - refunded_minor)),0) AS spend, COUNT(*) AS visits FROM eng_activities WHERE account_id = ? AND at >= ? AND at <= ? AND reversed_at IS NULL', [$accountId, $from, $now]);
        return ['valueEarned' => max(0, $earned), 'spendMinor' => (int) $act['spend'], 'visits' => (int) $act['visits'], 'at' => $now];
    }

    public function stored(string $accountId): ?array
    {
        $r = Db::one('SELECT * FROM eng_tier_states WHERE account_id = ?', [$accountId]);
        return $r ? ['tier' => $r['tier'], 'periodEndsAt' => (string) $r['period_ends_at'], 'pendingTier' => $r['pending_tier'], 'pendingAt' => $r['pending_at']] : null;
    }

    /** Recompute the tier now. Up applies at once; down at once (immediate) or at the period end. Null when the program has no ladder. */
    public function evaluate(string $accountId, string $now, string $reason = 'activity'): ?array
    {
        return $this->engine->tx(function () use ($accountId, $now, $reason) {
            $a = Db::one('SELECT program_id, opened_at FROM eng_accounts WHERE id = ? AND tenant_id = ?', [$accountId, $this->tenant()]);
            if (!$a) throw new EngagementError('unknown_account', "no account $accountId");
            $ladder = $this->engine->config((string) $a['program_id'])['ladder'] ?? null;
            if (!$ladder || !$ladder['tiers']) return null;
            $st = Db::one('SELECT * FROM eng_tier_states WHERE account_id = ?', [$accountId]);
            $start = $st ? (string) $st['period_start'] : (string) ($a['opened_at'] ?? $now);
            $endsAt = Tiers::currentPeriodEnd($start, (int) $ladder['periodMonths'], $now);
            $rolled = $st ? Units::ms((string) $st['period_ends_at']) <= Units::ms($now) : false;
            $current = $st ? $st['tier'] : null;
            $keys = array_column($ladder['tiers'], 'key');
            if ($current !== null && !in_array($current, $keys, true)) { $this->change($accountId, $current, null, 'ladder_change', $now); $current = null; }
            $snap = $this->snapshot($accountId, $ladder, $now);
            $r = Tiers::evaluate($ladder, $snap, $current, $rolled ? null : $endsAt);
            $tier = $current; $pendingTier = null; $pendingAt = null;
            if ($r['change'] === 'up' || ($r['change'] === 'down' && Units::ms($r['effectiveAt']) <= Units::ms($now))) {
                $why = $r['change'] === 'down' && $rolled ? 'period_end' : $reason;
                $this->change($accountId, $current, $r['tier'], $why, $now);
                if ($r['change'] === 'up') $this->thank($accountId, $ladder, $current, $r['tier'], $now);
                if ($r['change'] === 'down' && $why !== 'period_end') $this->unthank($accountId, $ladder, $r['tier'], $start, $now);
                $tier = $r['tier'];
            } elseif ($r['change'] === 'down') { $pendingTier = $r['tier']; $pendingAt = $r['effectiveAt']; }
            Db::exec('INSERT INTO eng_tier_states (account_id, tenant_id, tier, period_start, period_ends_at, pending_tier, pending_at, updated_at) VALUES (?,?,?,?,?,?,?,?)
                ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period_ends_at = excluded.period_ends_at, pending_tier = excluded.pending_tier, pending_at = excluded.pending_at, updated_at = excluded.updated_at',
                [$accountId, $this->tenant(), $tier, $start, $endsAt, $pendingTier, $pendingAt, $now]);
            $byKey = function (?string $k) use ($ladder): ?array { if ($k === null) return null; foreach ($ladder['tiers'] as $t) if ($t['key'] === $k) return $t; return null; };
            $measure = $ladder['basis'] === 'value_earned' ? $snap['valueEarned'] : ($ladder['basis'] === 'spend_minor' ? $snap['spendMinor'] : $snap['visits']);
            $eff = $this->engine->effectiveTierOf($accountId, $now);
            return ['ladder' => $ladder, 'tier' => $byKey($eff['tier']), 'earned' => $byKey($tier), 'override' => $eff['override'] && $byKey($eff['override']['tier']) ? ['tier' => $byKey($eff['override']['tier']), 'until' => $eff['override']['until']] : null, 'pending' => $pendingAt ? ['tier' => $byKey($pendingTier), 'at' => $pendingAt] : null,
                'next' => $r['toNext'] ? ['tier' => $byKey($r['toNext']['tier']), 'missing' => $r['toNext']['missing']] : null, 'periodEndsAt' => $endsAt, 'measure' => $measure];
        });
    }

    private function change(string $accountId, ?string $from, ?string $to, string $reason, string $now, bool $force = false): void
    {
        if ($from === $to && !$force) return;
        Db::exec('INSERT INTO eng_tier_changes (id, tenant_id, account_id, from_tier, to_tier, reason, at) VALUES (?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $accountId, $from, $to, $reason, $now]);
        $ev = ['id' => Units::uuid(), 'type' => 'engagement.tier_changed', 'tenant' => $this->tenant(), 'accountId' => $accountId, 'from' => $from, 'to' => $to, 'reason' => $reason, 'at' => $now];
        Db::exec('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?)', [$ev['id'], $this->tenant(), $ev['type'], Units::json($ev), $now]);
    }

    private static function tierName(array $l, ?string $k): string { foreach ($l['tiers'] as $t) if ($t['key'] === $k) return (string) $t['name']; return (string) $k; }

    private function thank(string $accountId, array $l, ?string $from, ?string $to, string $now): void
    {
        foreach (Tiers::thankYousFor($l, $from, $to) as $t) {
            $d = $this->engine->runInside($accountId, ['type' => 'earn', 'key' => "thanks:$accountId:{$t['tier']}", 'amount' => $t['amount'], 'sourceType' => 'tier', 'sourceId' => "$accountId:{$t['tier']}", 'note' => 'Thank you for reaching ' . self::tierName($l, $t['tier'])], $now);
            if ($d['outcome'] === 'refused') $this->engine->attention('tier_thank_you_refused', "$accountId:{$t['tier']}", ['account' => $accountId, 'tier' => $t['tier'], 'refusal' => (string) $d['refusal']], $now);
        }
    }

    private function unthank(string $accountId, array $l, ?string $to, string $periodStart, string $now): void
    {
        $rankTo = -1; foreach ($l['tiers'] as $t) if ($t['key'] === $to) $rankTo = (int) $t['rank'];
        foreach ($l['tiers'] as $t) {
            if ($t['rank'] <= $rankTo) continue;
            $e = Db::value("SELECT id FROM eng_entries WHERE account_id = ? AND key = ? AND kind = 'earn' AND at >= ?", [$accountId, "thanks:$accountId:{$t['key']}", $periodStart]);
            if (!$e) continue;
            $d = $this->engine->runInside($accountId, ['type' => 'undo', 'key' => "unthanks:$e", 'targetId' => (string) $e, 'note' => "Tier {$t['name']} lost after a refund", 'actor' => 'system'], $now);
            if ($d['unrecovered'] > 0) $this->engine->attention('unrecovered_refund', "tier:$accountId:{$t['key']}", ['account' => $accountId, 'tier' => $t['key'], 'unrecovered' => $d['unrecovered']], $now);
        }
    }

    /** Extra points for the tier held when an activity is recorded (call before evaluate). Once per activity. */
    public function boost(string $accountId, array $activity, string $now): int
    {
        return $this->engine->tx(function () use ($accountId, $activity, $now) {
            $a = Db::one('SELECT program_id, status FROM eng_accounts WHERE id = ? AND tenant_id = ?', [$accountId, $this->tenant()]);
            if (!$a || $a['status'] !== 'active') return 0;
            $l = $this->engine->config((string) $a['program_id'])['ladder'] ?? null;
            if (empty($l['benefits']['boost'])) return 0;
            $tier = $this->engine->effectiveTierOf($accountId, $now)['tier'];
            $base = (int) Db::value("SELECT COALESCE(SUM(delta),0) FROM eng_entries WHERE account_id = ? AND source_type = ? AND source_id = ? AND kind = 'earn' AND key NOT LIKE 'boost:%'", [$accountId, $activity['source'], $activity['id']]);
            $amount = Tiers::boostFor($l, $tier, $base);
            if ($amount <= 0) return 0;
            $pct = 0; foreach ($l['tiers'] as $t) if ($t['key'] === $tier) $pct = (int) ($t['boostPct'] ?? 0);
            $d = $this->engine->runInside($accountId, ['type' => 'earn', 'key' => "boost:{$activity['source']}:{$activity['id']}", 'amount' => $amount, 'sourceType' => $activity['source'], 'sourceId' => $activity['id'], 'note' => 'Tier ' . self::tierName($l, $tier) . " +$pct%"], $now);
            return $d['outcome'] === 'applied' ? $amount : 0;
        });
    }

    /** Staff ask for a member to hold at least a tier until a date; applied once approved. */
    public function requestOverride(string $accountId, string $tier, string $until, string $reason, string $by, string $now): array
    {
        return $this->engine->tx(function () use ($accountId, $tier, $until, $reason, $by, $now) {
            $a = Db::one("SELECT program_id FROM eng_accounts WHERE id = ? AND tenant_id = ? AND status = 'active'", [$accountId, $this->tenant()]);
            if (!$a) throw new EngagementError('unknown_account', 'no active account');
            $cfg = $this->engine->config((string) $a['program_id']);
            $t = null; foreach ($cfg['ladder']['tiers'] ?? [] as $x) if ($x['key'] === $tier) $t = $x;
            if (!$t) throw new EngagementError('unknown_tier', 'unknown tier');
            try { $u = Units::ms($until); } catch (\Throwable) { $u = 0; }
            if ($u <= Units::ms($now) || $u > Units::ms($now) + 366 * 86_400_000) throw new EngagementError('bad_until', 'the end date must be within the next 12 months');
            if (mb_strlen(trim($reason)) < 3) throw new EngagementError('reason_required', 'say why');
            $approval = Approvals::request(['id' => Units::uuid(), 'subject' => 'tier_override', 'accountId' => $accountId, 'amount' => (int) $t['rank'], 'reason' => mb_substr("{$t['name']} until " . substr($until, 0, 10) . ': ' . trim($reason), 0, 300), 'requestedBy' => $by, 'now' => $now, 'settings' => $cfg['approvals']]);
            $this->engine->saveApproval($approval);
            $id = Units::uuid();
            Db::exec("INSERT INTO eng_tier_overrides (id, tenant_id, account_id, tier, until, reason, approval_id, state, by, at) VALUES (?,?,?,?,?,?,?,'pending',?,?)", [$id, $this->tenant(), $accountId, $tier, Units::iso($u), mb_substr(trim($reason), 0, 300), $approval['id'], $by, $now]);
            return ['override' => $this->override($id), 'approval' => $approval];
        });
    }

    private function settleOverride(array $req, string $now): void
    {
        $o = Db::one("SELECT id, account_id FROM eng_tier_overrides WHERE approval_id = ? AND state = 'pending'", [$req['id']]);
        if (!$o) return;
        Db::exec('UPDATE eng_tier_overrides SET state = ?, decided_by = ?, decided_at = ? WHERE id = ?', [$req['state'] === 'approved' ? 'active' : 'declined', $req['decidedBy'], $now, $o['id']]);
        if ($req['state'] === 'approved') $this->change((string) $o['account_id'], null, null, 'override', $now, true);
    }

    public function cancelOverride(string $id, string $by, string $now): bool
    {
        return Db::exec("UPDATE eng_tier_overrides SET state = 'cancelled', decided_by = ?, decided_at = ? WHERE id = ? AND tenant_id = ? AND state IN ('pending','active')", [$by, $now, $id, $this->tenant()]) === 1;
    }

    private static function toOverride(array $r): array
    {
        return ['id' => (string) $r['id'], 'accountId' => (string) $r['account_id'], 'tier' => (string) $r['tier'], 'until' => (string) $r['until'], 'reason' => (string) $r['reason'], 'approvalId' => $r['approval_id'], 'state' => (string) $r['state'], 'by' => (string) $r['by'], 'at' => (string) $r['at'], 'decidedBy' => $r['decided_by'], 'decidedAt' => $r['decided_at']];
    }
    public function override(string $id): ?array { $r = Db::one('SELECT * FROM eng_tier_overrides WHERE id = ?', [$id]); return $r ? self::toOverride($r) : null; }
    public function overrides(int $limit = 100): array { return array_map([self::class, 'toOverride'], Db::all('SELECT * FROM eng_tier_overrides WHERE tenant_id = ? ORDER BY at DESC, rowid DESC LIMIT ' . max(1, min(500, $limit)), [$this->tenant()])); }

    /** Nightly: re-evaluate every active account of programs with a ladder. */
    public function evaluateAll(string $now): array
    {
        $before = (int) Db::value('SELECT COUNT(*) FROM eng_tier_changes WHERE tenant_id = ?', [$this->tenant()]);
        Db::exec("UPDATE eng_tier_overrides SET state = 'ended' WHERE tenant_id = ? AND state = 'active' AND until <= ?", [$this->tenant(), $now]);
        $n = 0;
        foreach (Db::all("SELECT a.id, p.config FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.status = 'active'", [$this->tenant()]) as $a) {
            $l = json_decode((string) $a['config'], true)['ladder'] ?? null;
            if (!$l || !$l['tiers']) continue;
            $this->evaluate((string) $a['id'], $now, 'period_end');
            $n++;
        }
        return ['evaluated' => $n, 'changed' => (int) Db::value('SELECT COUNT(*) FROM eng_tier_changes WHERE tenant_id = ?', [$this->tenant()]) - $before];
    }

    public function history(string $accountId): array
    {
        return array_map(fn($r) => ['from' => $r['from_tier'], 'to' => $r['to_tier'], 'reason' => (string) $r['reason'], 'at' => (string) $r['at']],
            Db::all('SELECT * FROM eng_tier_changes WHERE account_id = ? ORDER BY at, rowid', [$accountId]));
    }

    public function counts(): array
    {
        $out = [];
        foreach (Db::all("SELECT COALESCE(tier, '') AS t, COUNT(*) AS c FROM eng_tier_states WHERE tenant_id = ? GROUP BY tier", [$this->tenant()]) as $r) $out[(string) $r['t']] = (int) $r['c'];
        return $out;
    }
}
