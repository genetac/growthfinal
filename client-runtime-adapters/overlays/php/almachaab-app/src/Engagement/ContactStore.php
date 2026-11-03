<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Canonical contacts, consent, merging and segments on the kit's SQLite file. Port of ContactStore in the Node adapter. */
final class ContactStore
{
    /** Start from a verified survivor and find every merged ancestor in this business. */
    public const FAMILY_SQL = 'WITH RECURSIVE contact_family(id) AS (SELECT ? UNION SELECT c.id FROM eng_contacts c JOIN contact_family f ON c.merged_into = f.id WHERE c.tenant_id = ?)';
    public Store $engine;
    private array $refs = [];

    public function __construct(Store $engine) { $this->engine = $engine; }

    private function tenant(): string { return $this->engine->tenant; }
    private static function str(mixed $v): ?string { return $v === null ? null : (string) $v; }

    private static function toContact(array $r): array
    {
        return ['id' => (string) $r['id'], 'name' => (string) $r['name'], 'emailNorm' => self::str($r['email_norm']), 'phoneNorm' => self::str($r['phone_norm']), 'userId' => self::str($r['user_id']),
            'createdFrom' => (string) $r['created_from'], 'createdAt' => (string) $r['created_at'], 'mergedInto' => self::str($r['merged_into']), 'pseudonymized' => $r['pseudonymized_at'] !== null];
    }

    public function get(string $id): ?array
    {
        $r = Db::one('SELECT * FROM eng_contacts WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
        return $r ? self::toContact($r) : null;
    }

    /** Follow merges to the contact that now stands for this person. */
    public function resolve(string $id): ?array
    {
        $c = $this->get($id);
        $seen = [];
        while ($c && $c['mergedInto']) {
            if (isset($seen[$c['id']]) || count($seen) >= 10000) return null;
            $seen[$c['id']] = true;
            $c = $this->get($c['mergedInto']);
        }
        return $c;
    }

    /** The survivor and its complete merge family, limited to the current business. */
    public function family(string $contactId): array
    {
        $root = $this->resolve($contactId);
        if (!$root) throw new EngagementError('unknown_contact', 'unknown contact or invalid merge chain');
        $rows = Db::all(self::FAMILY_SQL . ' SELECT id FROM contact_family ORDER BY id', [$root['id'], $this->tenant()]);
        return ['survivor' => $root['id'], 'ids' => array_map(fn($r) => (string) $r['id'], $rows)];
    }

    public function forLink(string $sourceType, string $sourceId): ?array
    {
        $r = Db::one('SELECT contact_id FROM eng_contact_links WHERE tenant_id = ? AND source_type = ? AND source_id = ?', [$this->tenant(), $sourceType, $sourceId]);
        return $r ? $this->resolve((string) $r['contact_id']) : null;
    }

    public function forUser(string $userId): ?array
    {
        $r = Db::one('SELECT * FROM eng_contacts WHERE tenant_id = ? AND user_id = ? AND merged_into IS NULL', [$this->tenant(), $userId]);
        return $r ? self::toContact($r) : null;
    }

    public function list(): array
    {
        return array_map([self::class, 'toContact'], Db::all('SELECT * FROM eng_contacts WHERE tenant_id = ? AND merged_into IS NULL ORDER BY created_at, id', [$this->tenant()]));
    }

    private function pool(): array
    {
        return array_map(fn($c) => ['id' => $c['id'], 'emailNorm' => $c['emailNorm'], 'phoneNorm' => $c['phoneNorm'], 'userId' => $c['userId']], $this->list());
    }

    /** Find or create the contact for a person who just appeared. Unclear matches are queued for review instead of guessed. in = name, email?, phone?, userId?, createdFrom, now */
    public function ensure(array $in): array
    {
        return $this->engine->tx(function () use ($in) {
            $m = Contacts::match($this->pool(), ['email' => $in['email'] ?? null, 'phone' => $in['phone'] ?? null, 'userId' => $in['userId'] ?? null]);
            if ($m['kind'] === 'ambiguous') {
                $item = ['source' => 'ensure:' . Units::uuid(), 'candidates' => $m['contactIds'], 'reason' => $m['reason']];
                Db::exec('INSERT INTO eng_contact_review (id, tenant_id, source, candidates, reason, state, created_at) VALUES (?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $item['source'], Units::json($item['candidates']), $item['reason'], 'open', $in['now']]);
                return ['review' => $item];
            }
            $email = Contacts::normalizeEmail($in['email'] ?? null);
            $phone = Contacts::normalizePhone($in['phone'] ?? null);
            if ($m['kind'] === 'match') {
                Db::exec('UPDATE eng_contacts SET email_norm = COALESCE(email_norm, ?), phone_norm = COALESCE(phone_norm, ?), user_id = COALESCE(user_id, ?) WHERE id = ?', [$email, $phone, $in['userId'] ?? null, $m['contactId']]);
                return ['contact' => $this->get($m['contactId']), 'created' => false];
            }
            $id = Units::uuid();
            Db::exec('INSERT INTO eng_contacts (id, tenant_id, name, email_norm, phone_norm, user_id, created_from, created_at) VALUES (?,?,?,?,?,?,?,?)', [$id, $this->tenant(), $in['name'], $email, $phone, $in['userId'] ?? null, $in['createdFrom'], $in['now']]);
            return ['contact' => $this->get($id), 'created' => true];
        });
    }

    /** Build contacts from the kit's users and orders. Rerunning changes nothing that is already linked. in = users, orders */
    public function backfill(array $in, string $now): array
    {
        return $this->engine->tx(function () use ($in, $now) {
            $r = $this->backfillInside($in, $now);
            $pairs = Contacts::duplicateCandidates($this->pool());
            return ['created' => count($r['contacts']), 'linkedUsers' => count($r['userLinks']), 'linkedOrders' => count($r['orderLinks']), 'review' => count($r['review']), 'skipped' => count($r['skipped']), 'duplicatePairs' => count($pairs)];
        });
    }

    private function backfillInside(array $in, string $now): array
    {
        $linked = array_map(fn($r) => (string) $r['source_id'], Db::all("SELECT source_id FROM eng_contact_links WHERE tenant_id = ? AND source_type = 'order'", [$this->tenant()]));
        $r = Contacts::backfill(['users' => $in['users'], 'orders' => $in['orders'], 'existing' => $this->list(), 'linkedOrders' => $linked]);
        $this->refs = [];
        foreach ($r['contacts'] as $d) {
            $id = Units::uuid();
            $this->refs[$d['ref']] = $id;
            Db::exec('INSERT INTO eng_contacts (id, tenant_id, name, email_norm, phone_norm, user_id, created_from, created_at) VALUES (?,?,?,?,?,?,?,?)', [$id, $this->tenant(), $d['name'], $d['emailNorm'], $d['phoneNorm'], $d['userId'], $d['createdFrom'], ($d['createdAt'] ?? '') ?: $now]);
        }
        $id = fn(string $ref) => $this->refs[$ref] ?? $ref;
        foreach ($r['enrich'] as $contact => $e) {
            if (!empty($e['emailNorm'])) Db::exec('UPDATE eng_contacts SET email_norm = ? WHERE id = ? AND email_norm IS NULL', [$e['emailNorm'], $id((string) $contact)]);
            if (!empty($e['phoneNorm'])) Db::exec('UPDATE eng_contacts SET phone_norm = ? WHERE id = ? AND phone_norm IS NULL', [$e['phoneNorm'], $id((string) $contact)]);
        }
        foreach ($r['userLinks'] as $userId => $ref) Db::exec('UPDATE eng_contacts SET user_id = ? WHERE id = ? AND user_id IS NULL', [(string) $userId, $id($ref)]);
        foreach ($r['orderLinks'] as $orderId => $ref) Db::exec("INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?, 'order', ?, ?) ON CONFLICT DO NOTHING", [$this->tenant(), (string) $orderId, $id($ref)]);
        foreach ($r['review'] as $item) Db::exec('INSERT INTO eng_contact_review (id, tenant_id, source, candidates, reason, state, created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(tenant_id, source) DO NOTHING',
            [Units::uuid(), $this->tenant(), $item['source'], Units::json(array_map($id, $item['candidates'])), $item['reason'], 'open', $now]);
        return $r;
    }

    public function reviewList(): array
    {
        return array_map(fn($r) => ['id' => (string) $r['id'], 'source' => (string) $r['source'], 'candidates' => json_decode((string) $r['candidates'], true), 'reason' => (string) $r['reason'], 'state' => (string) $r['state']],
            Db::all("SELECT * FROM eng_contact_review WHERE tenant_id = ? AND state = 'open' ORDER BY created_at, id", [$this->tenant()]));
    }

    /** A person decides an ambiguous record: link it to one of the candidates, or dismiss it. in = by, now, contactId? */
    public function resolveReview(string $id, array $in): void
    {
        $this->engine->tx(function () use ($id, $in) {
            $r = Db::one('SELECT * FROM eng_contact_review WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
            if (!$r || $r['state'] !== 'open') throw new EngagementError('not_open', 'this review item is already resolved');
            $contactId = $in['contactId'] ?? null;
            if ($contactId) {
                if (!in_array($contactId, json_decode((string) $r['candidates'], true), true)) throw new EngagementError('not_a_candidate', 'choose one of the suggested contacts');
                $parts = explode(':', (string) $r['source']);
                $type = array_shift($parts);
                Db::exec('INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?,?,?,?) ON CONFLICT DO NOTHING', [$this->tenant(), $type, implode(':', $parts), $contactId]);
            }
            Db::exec('UPDATE eng_contact_review SET state = ?, resolved_contact_id = ?, resolved_by = ?, resolved_at = ? WHERE id = ?', [$contactId ? 'linked' : 'dismissed', $contactId, $in['by'], $in['now'], $id]);
        });
    }

    // ---- consent -------------------------------------------------------------------------------

    public function consents(string $contactId): array
    {
        return array_map(fn($r) => ['contactId' => (string) $r['contact_id'], 'purpose' => (string) $r['purpose'], 'state' => (string) $r['state'], 'version' => (string) $r['version'], 'source' => (string) $r['source'], 'at' => (string) $r['at']],
            Db::all('SELECT * FROM eng_consents WHERE contact_id = ? AND tenant_id = ? ORDER BY at, rowid', [$contactId, $this->tenant()]));
    }

    /** Record a grant or withdrawal. Withdrawing `loyalty` suspends the person's accounts; granting it again reactivates them. meta = version, source, at */
    public function recordConsent(string $contactId, string $purpose, string $state, array $meta): void
    {
        if (!in_array($purpose, Consent::PURPOSES, true)) throw new EngagementError('unknown_purpose', "unknown consent purpose $purpose");
        $this->engine->tx(function () use ($contactId, $purpose, $state, $meta) {
            $c = $this->get($contactId);
            if (!$c || $c['mergedInto']) throw new EngagementError('unknown_contact', 'unknown or merged contact');
            Db::exec('INSERT INTO eng_consents (id, tenant_id, contact_id, purpose, state, version, source, at) VALUES (?,?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $contactId, $purpose, $state, $meta['version'], $meta['source'], $meta['at']]);
            if ($purpose === 'loyalty') {
                foreach (Db::all("SELECT id, status FROM eng_accounts WHERE subject_type = 'contact' AND subject_id = ?", [$contactId]) as $a) {
                    if ($state === 'withdrawn' && $a['status'] === 'active') $this->engine->runInside((string) $a['id'], ['type' => 'status', 'status' => 'suspended'], $meta['at']);
                    if ($state === 'granted' && $a['status'] === 'suspended') $this->engine->runInside((string) $a['id'], ['type' => 'status', 'status' => 'active'], $meta['at']);
                }
            }
        });
    }

    /** Checked at send time, not at the time a list was built. */
    public function canContact(string $contactId, string $purpose): bool { return Consent::isGranted($this->consents($contactId), $purpose); }

    /** Open a loyalty account for a contact: records the loyalty consent and the adult confirmation, then enrols. in = consentVersion, adultConfirmedAt, now, source? */
    public function enrol(string $programId, string $contactId, array $in): array
    {
        return $this->engine->tx(function () use ($programId, $contactId, $in) {
            $c = $this->get($contactId);
            if (!$c || $c['mergedInto']) throw new EngagementError('unknown_contact', 'unknown or merged contact');
            if (empty($in['adultConfirmedAt'])) throw new EngagementError('adult_confirmation_required', 'members must confirm they are 18 or older (the parent or guardian enrols for a child)');
            if (!$this->canContact($contactId, 'loyalty')) $this->recordConsent($contactId, 'loyalty', 'granted', ['version' => $in['consentVersion'], 'source' => $in['source'] ?? 'enrolment', 'at' => $in['now']]);
            return $this->engine->enrol($programId, ['type' => 'contact', 'id' => $contactId], ['at' => $in['now'], 'version' => $in['consentVersion']], ['adultConfirmedAt' => $in['adultConfirmedAt'], 'now' => $in['now']]);
        });
    }

    // ---- erasure (H4) --------------------------------------------------------------------------

    /** Remove direct identifiers and write off accounts for the contact family. Consent history and contact IDs remain pseudonymous; legacy links, free-text notes, orders, provider data and backups need separate privacy handling. in = now, actor */
    public function erase(string $contactId, array $in): array
    {
        return $this->engine->tx(function () use ($contactId, $in) {
            $family = $this->family($contactId);
            $forfeited = 0;
            $accounts = [];
            foreach ($family['ids'] as $id) foreach ($this->accountIds($id) as $account) $accounts[] = $account;
            foreach ($accounts as $a) $forfeited += $this->engine->erase($a, $in['now'], $in['actor'])['forfeited'];
            foreach ($family['ids'] as $id) {
                $current = Consent::current($this->consents($id));
                foreach (Consent::PURPOSES as $purpose) {
                    if (($current[$purpose]['state'] ?? null) === 'granted') {
                        Db::exec('INSERT INTO eng_consents (id, tenant_id, contact_id, purpose, state, version, source, at) VALUES (?,?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $id, $purpose, 'withdrawn', 'erasure', 'erasure', $in['now']]);
                    }
                }
                Db::exec("UPDATE eng_contacts SET name = '', email_norm = NULL, phone_norm = NULL, user_id = NULL, pseudonymized_at = ? WHERE id = ? AND tenant_id = ? AND pseudonymized_at IS NULL", [$in['now'], $id, $this->tenant()]);
            }
            return ['forfeited' => $forfeited, 'accounts' => count($accounts)];
        });
    }

    // ---- merge ---------------------------------------------------------------------------------

    private function accountIds(string $contactId): array
    {
        return array_map(fn($r) => (string) $r['id'], Db::all("SELECT id FROM eng_accounts WHERE tenant_id = ? AND subject_type = 'contact' AND subject_id = ?", [$this->tenant(), $contactId]));
    }

    private function accountsOf(string $contactId): array
    {
        return array_map(fn($id) => $this->engine->history($id)['account'], $this->accountIds($contactId));
    }

    public function planMerge(string $survivorId, string $mergedId): array
    {
        return Contacts::planMerge($this->accountsOf($survivorId), $this->accountsOf($mergedId));
    }

    private static function fundedSteps(array $steps): array
    {
        return array_values(array_filter($steps, fn($x) => $x['action'] === 'decide' && $x['reason'] === 'both_have_value'));
    }

    /** Ask for the approval a funded merge needs. The approval names the exact pair, so it cannot be reused for another merge. in = by, now, reason */
    public function requestMergeApproval(string $survivorId, string $mergedId, array $in): array
    {
        $steps = $this->planMerge($survivorId, $mergedId);
        $funded = self::fundedSteps($steps);
        $moved = array_sum(array_map(fn($s) => $this->engine->history($s['merged'])['account']['balance'], $funded));
        if ($moved <= 0) throw new EngagementError('nothing_to_approve', 'this merge moves no value, so it needs no approval');
        $settings = $this->engine->config($this->engine->history($funded[0]['survivor'])['account']['programId'])['approvals'];
        $req = Approvals::request(['id' => Units::uuid(), 'subject' => 'balance_transfer', 'accountId' => null, 'amount' => $moved, 'reason' => $in['reason'], 'requestedBy' => $in['by'], 'now' => $in['now'], 'settings' => $settings]);
        $req['reason'] = $req['reason'] . " [merge $mergedId -> $survivorId]";
        $this->engine->saveApproval($req);
        return $req;
    }

    /** in = by, now, approvalId? */
    public function merge(string $survivorId, string $mergedId, array $in): array
    {
        return $this->engine->tx(function () use ($survivorId, $mergedId, $in) {
            if ($survivorId === $mergedId) return ['ok' => false, 'refusal' => 'same_contact'];
            $s = $this->get($survivorId); $m = $this->get($mergedId);
            if (!$s || !$m) return ['ok' => false, 'refusal' => 'unknown_contact'];
            if ($s['mergedInto'] || $m['mergedInto']) return ['ok' => false, 'refusal' => 'already_merged'];
            $steps = $this->planMerge($survivorId, $mergedId);
            $funded = self::fundedSteps($steps);
            $approval = null;
            if ($funded) {
                if (empty($in['approvalId'])) return ['ok' => false, 'refusal' => 'needs_approval', 'steps' => $steps];
                $approval = $this->engine->approval($in['approvalId']);
                $total = array_sum(array_map(fn($x) => $this->engine->history($x['merged'])['account']['balance'], $funded));
                if (!$approval || $approval['subject'] !== 'balance_transfer' || $approval['state'] !== 'approved' || $approval['amount'] !== $total
                    || !str_ends_with($approval['reason'], "[merge $mergedId -> $survivorId]")
                    || Db::one('SELECT 1 FROM eng_merges WHERE approval_id = ?', [$approval['id']])) return ['ok' => false, 'refusal' => 'approval_not_valid', 'steps' => $steps];
            }
            $moved = ['repointed' => 0, 'transferred' => 0, 'closed' => 0];
            foreach ($steps as $step) {
                if ($step['action'] === 'repoint') {
                    Db::exec('UPDATE eng_accounts SET subject_id = ? WHERE id = ?', [$survivorId, $step['account']]);
                    $moved['repointed']++;
                } elseif ($step['action'] === 'decide') {
                    $from = $this->engine->history($step['merged'])['account'];
                    if ($step['reason'] === 'both_have_value' && $from['balance'] > 0) {
                        if ($from['held'] > 0) foreach (array_filter($this->engine->history($step['merged'])['holds'], fn($x) => $x['state'] === 'held') as $h) $this->engine->runInside($step['merged'], ['type' => 'release', 'holdId' => $h['id']], $in['now']);
                        $amount = $this->engine->history($step['merged'])['account']['balance'];
                        $key = Approvals::adjustmentKey($approval);
                        $this->engine->runInside($step['merged'], ['type' => 'adjust', 'key' => "$key:out:{$step['merged']}", 'amount' => -$amount, 'approvalId' => $approval['id'], 'note' => "merged into $survivorId", 'actor' => $in['by']], $in['now']);
                        $this->engine->runInside($step['survivor'], ['type' => 'adjust', 'key' => "$key:in:{$step['survivor']}", 'amount' => $amount, 'approvalId' => $approval['id'], 'note' => "merged from $mergedId", 'actor' => $in['by']], $in['now']);
                        $moved['transferred'] += $amount;
                    }
                    $this->engine->runInside($step['merged'], ['type' => 'status', 'status' => 'closed'], $in['now']);
                    $moved['closed']++;
                }
            }
            // Consent: the most careful reading wins and is recorded on the survivor.
            $merged = Consent::merge($this->consents($survivorId), $this->consents($mergedId));
            $ownNow = Consent::current($this->consents($survivorId));
            foreach ($merged as $purpose => $state) {
                if (($ownNow[$purpose]['state'] ?? null) === $state) continue;
                $from = Consent::current($this->consents($mergedId))[$purpose] ?? $ownNow[$purpose];
                $this->recordConsent($survivorId, $purpose, $state, ['version' => $from['version'], 'source' => 'merge', 'at' => $in['now']]);
            }
            Db::exec('UPDATE eng_contacts SET merged_into = ? WHERE id = ?', [$survivorId, $mergedId]);
            Db::exec('UPDATE eng_contact_links SET contact_id = ? WHERE contact_id = ?', [$survivorId, $mergedId]);
            Db::exec('UPDATE eng_contacts SET email_norm = COALESCE(email_norm, ?), phone_norm = COALESCE(phone_norm, ?), user_id = COALESCE(user_id, ?) WHERE id = ?', [$m['emailNorm'], $m['phoneNorm'], $m['userId'], $survivorId]);
            Db::exec('INSERT INTO eng_merges (id, tenant_id, survivor_id, merged_id, plan, approval_id, by, at) VALUES (?,?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $survivorId, $mergedId, Units::json(['steps' => $steps, 'moved' => $moved]), $approval['id'] ?? null, $in['by'], $in['now']]);
            return ['ok' => true, 'steps' => $steps, 'moved' => $moved];
        });
    }

    // ---- segments ------------------------------------------------------------------------------

    /** Segment every contact from activity stats the kit supplies. stats: contactId => [count, lastAt] */
    public function segments(array $stats, array $thresholds, string $now): array
    {
        $out = [];
        foreach ($this->list() as $c) $out[$c['id']] = Segments::of($stats[$c['id']] ?? ['count' => 0, 'lastAt' => null], $thresholds, $now);
        return $out;
    }

    /** Who may be sent a win-back push today: slipping or lapsed, and push consent still granted. */
    public function winbackTargets(array $stats, array $thresholds, string $now): array
    {
        $seg = $this->segments($stats, $thresholds, $now);
        $has = array_flip(array_map(fn($r) => (string) $r['subject_id'], Db::all("SELECT DISTINCT subject_id FROM eng_accounts WHERE subject_type = 'contact' AND status <> 'closed'")));
        $rows = array_map(fn($c) => ['id' => $c['id'], 'segment' => $seg[$c['id']], 'pushGranted' => $this->canContact($c['id'], 'push'), 'hasLoyaltyAccount' => isset($has[$c['id']])], $this->list());
        return array_map(fn($r) => $r['id'], Segments::winbackAudience($rows));
    }
}
