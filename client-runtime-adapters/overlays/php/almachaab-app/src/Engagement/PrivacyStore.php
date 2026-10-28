<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/**
 * Privacy and operations support (port of engagement adapters/sqlite/privacy.ts): everything the programs hold about one
 * person, for an access request, and a read-only integrity check for after a restore, an update or an investigation.
 */
final class PrivacyStore
{
    public function __construct(private Store $engine) {}
    private function tenant(): string { return $this->engine->tenant; }
    private static function s(mixed $v): ?string { return $v === null ? null : (string) $v; }

    public function survivor(string $contactId): ?string
    {
        $id = $contactId;
        for ($i = 0; $i < 10 && $id !== null; $i++) {
            $r = Db::one('SELECT id, merged_into FROM eng_contacts WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
            if (!$r) return null;
            if (!$r['merged_into']) return (string) $r['id'];
            $id = (string) $r['merged_into'];
        }
        return null;
    }

    public function exportContact(string $contactId, ?bool $blockedFromNewsletters): ?array
    {
        $id = $this->survivor($contactId);
        if ($id === null) return null;
        $t = $this->tenant();
        $c = Db::one('SELECT * FROM eng_contacts WHERE id = ? AND tenant_id = ?', [$id, $t]);
        $merged = array_map(fn($r) => (string) $r['id'], Db::all('SELECT id FROM eng_contacts WHERE merged_into = ? AND tenant_id = ? ORDER BY id', [$id, $t]));
        $ids = [$id, ...$merged];
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $accounts = Db::all("SELECT a.id, p.key AS program, a.status, a.balance, a.held, a.debt, a.opened_at, a.consent_version, a.consent_at, a.adult_confirmed_at, a.last_activity_at FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.subject_type = 'contact' AND a.subject_id IN ($ph) ORDER BY a.opened_at, a.id", [$t, ...$ids]);
        $acc = array_map(fn($r) => (string) $r['id'], $accounts);
        $aph = $acc ? implode(',', array_fill(0, count($acc), '?')) : "''";
        $s = fn($v) => self::s($v);
        return [
            'schema' => 1,
            'contact' => ['id' => $id, 'name' => (string) $c['name'], 'email' => $s($c['email_norm']), 'phone' => $s($c['phone_norm']), 'userId' => $s($c['user_id']), 'createdAt' => (string) $c['created_at'], 'pseudonymizedAt' => $s($c['pseudonymized_at']), 'mergedFrom' => $merged],
            'links' => array_map(fn($r) => ['type' => (string) $r['source_type'], 'id' => (string) $r['source_id']], Db::all("SELECT source_type, source_id FROM eng_contact_links WHERE tenant_id = ? AND contact_id IN ($ph) ORDER BY source_type, source_id", [$t, ...$ids])),
            'consents' => array_map(fn($r) => ['purpose' => (string) $r['purpose'], 'state' => (string) $r['state'], 'version' => (string) $r['version'], 'source' => (string) $r['source'], 'at' => (string) $r['at']], Db::all("SELECT purpose, state, version, source, at FROM eng_consents WHERE tenant_id = ? AND contact_id IN ($ph) ORDER BY at, id", [$t, ...$ids])),
            'accounts' => array_map(fn($r) => ['id' => (string) $r['id'], 'program' => (string) $r['program'], 'status' => (string) $r['status'], 'balance' => (int) $r['balance'], 'held' => (int) $r['held'], 'debt' => (int) $r['debt'], 'joinedAt' => $s($r['opened_at']), 'consentVersion' => $s($r['consent_version']), 'consentAt' => $s($r['consent_at']), 'adultConfirmedAt' => $s($r['adult_confirmed_at']), 'lastActivityAt' => $s($r['last_activity_at'])], $accounts),
            'entries' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'kind' => (string) $r['kind'], 'delta' => (int) $r['delta'], 'balanceAfter' => (int) $r['balance_after'], 'note' => $s($r['note']), 'source' => $r['source_type'] ? $r['source_type'] . ':' . $r['source_id'] : null, 'at' => (string) $r['at']], Db::all("SELECT account_id, kind, delta, balance_after, note, source_type, source_id, at FROM eng_entries WHERE tenant_id = ? AND account_id IN ($aph) ORDER BY account_id, seq", [$t, ...$acc])),
            'redemptions' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'reward' => (string) $r['name'], 'cost' => (int) $r['cost'], 'state' => (string) $r['state'], 'reference' => $s($r['reference']), 'at' => (string) $r['at']], Db::all("SELECT r.account_id, w.name, r.cost, r.state, r.reference, r.at FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE r.tenant_id = ? AND r.account_id IN ($aph) ORDER BY r.at, r.id", [$t, ...$acc])),
            'referrals' => array_map(fn($r) => ['role' => in_array((string) $r['referrer_contact_id'], $ids, true) ? 'referrer' : 'referred', 'state' => (string) $r['state'], 'at' => (string) $r['issued_at'], 'rewardedAt' => $s($r['rewarded_at'])], Db::all("SELECT referrer_contact_id, referee_contact_id, state, issued_at, rewarded_at FROM eng_referrals WHERE tenant_id = ? AND (referrer_contact_id IN ($ph) OR referee_contact_id IN ($ph)) ORDER BY issued_at, id", [$t, ...$ids, ...$ids])),
            'tiers' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'tier' => $s($r['tier']), 'periodEndsAt' => (string) $r['period_ends_at'], 'pendingTier' => $s($r['pending_tier'])], Db::all("SELECT account_id, tier, period_ends_at, pending_tier FROM eng_tier_states WHERE tenant_id = ? AND account_id IN ($aph) ORDER BY account_id", [$t, ...$acc])),
            'manualActivities' => array_map(fn($r) => ['kind' => (string) $r['kind'], 'reference' => (string) $r['reference'], 'amountMinor' => $r['amount_minor'] === null ? null : (int) $r['amount_minor'], 'state' => (string) $r['state'], 'occurredAt' => (string) $r['occurred_at'], 'at' => (string) $r['at']], Db::all("SELECT kind, reference, amount_minor, state, occurred_at, at FROM eng_manual_activities WHERE tenant_id = ? AND contact_id IN ($ph) ORDER BY at, id", [$t, ...$ids])),
            'newsletterBlocked' => $blockedFromNewsletters,
        ];
    }

    public function integrity(string $shortfall = 'block'): array
    {
        $t = $this->tenant();
        $sqlite = array_map(fn($r) => (string) array_values($r)[0], Db::all('PRAGMA integrity_check'));
        $fk = count(Db::all('PRAGMA foreign_key_check'));
        $ids = array_map(fn($r) => (string) $r['id'], Db::all('SELECT id FROM eng_accounts WHERE tenant_id = ? ORDER BY id', [$t]));
        $violations = [];
        foreach ($ids as $id) {
            $v = Invariants::checkAccount($this->engine->history($id) + ['shortfall' => $shortfall]);
            if ($v) $violations[] = ['account' => $id, 'problems' => array_map(fn($x) => $x['rule'], $v)];
        }
        $count = fn(string $sql) => (int) Db::value($sql, [$t]);
        return [
            'ok' => count($sqlite) === 1 && $sqlite[0] === 'ok' && $fk === 0 && !$violations,
            'sqlite' => array_slice($sqlite, 0, 20), 'foreignKeyProblems' => $fk,
            'accounts' => count($ids), 'violations' => array_slice($violations, 0, 50),
            'entries' => $count('SELECT COUNT(*) FROM eng_entries WHERE tenant_id = ?'),
            'openAttention' => $count("SELECT COUNT(*) FROM eng_attention WHERE tenant_id = ? AND state = 'open'"),
            'pendingApprovals' => $count("SELECT COUNT(*) FROM eng_approvals WHERE tenant_id = ? AND state = 'pending'"),
        ];
    }
}
