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
        $contact = (new ContactStore($this->engine))->resolve($contactId);
        return $contact ? (string) $contact['id'] : null;
    }

    public function exportContact(string $contactId, ?bool $blockedFromNewsletters): ?array
    {
        // A merge or erasure in another process must not split one export across states.
        return $this->engine->tx(fn() => $this->exportContactInside($contactId, $blockedFromNewsletters));
    }

    private function exportContactInside(string $contactId, ?bool $blockedFromNewsletters): ?array
    {
        $id = $this->survivor($contactId);
        if ($id === null) return null;
        $t = $this->tenant();
        $c = Db::one('SELECT * FROM eng_contacts WHERE id = ? AND tenant_id = ?', [$id, $t]);
        $family = (new ContactStore($this->engine))->family($id);
        $merged = array_values(array_filter($family['ids'], fn($member) => $member !== $id));
        $ids = array_fill_keys($family['ids'], true);
        // A recursive query avoids SQLite's bind-variable limit for large merge families.
        $scope = ContactStore::FAMILY_SQL . ", person_accounts(id) AS (SELECT id FROM eng_accounts WHERE tenant_id = ? AND subject_type = 'contact' AND subject_id IN (SELECT id FROM contact_family)) ";
        $query = fn(string $sql, array $args = []) => Db::all($scope . $sql, [$id, $t, $t, ...$args]);
        $accounts = $query("SELECT a.id, p.key AS program, a.status, a.balance, a.held, a.debt, a.opened_at, a.consent_version, a.consent_at, a.adult_confirmed_at, a.last_activity_at FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.id IN (SELECT id FROM person_accounts) ORDER BY a.opened_at, a.id", [$t]);
        $s = fn($v) => self::s($v);
        return [
            'schema' => 1,
            'contact' => ['id' => $id, 'name' => (string) $c['name'], 'email' => $s($c['email_norm']), 'phone' => $s($c['phone_norm']), 'userId' => $s($c['user_id']), 'createdAt' => (string) $c['created_at'], 'pseudonymizedAt' => $s($c['pseudonymized_at']), 'mergedFrom' => $merged],
            'mergedContacts' => array_map(fn($r) => ['id' => (string) $r['id'], 'name' => (string) $r['name'], 'email' => $s($r['email_norm']), 'phone' => $s($r['phone_norm']), 'userId' => $s($r['user_id']), 'createdFrom' => (string) $r['created_from'], 'createdAt' => (string) $r['created_at'], 'pseudonymizedAt' => $s($r['pseudonymized_at'])], Db::all($scope . 'SELECT id, name, email_norm, phone_norm, user_id, created_from, created_at, pseudonymized_at FROM eng_contacts WHERE tenant_id = ? AND id IN (SELECT id FROM contact_family) AND id <> ? ORDER BY id', [$id, $t, $t, $t, $id])),
            'links' => array_map(fn($r) => ['type' => (string) $r['source_type'], 'id' => (string) $r['source_id']], $query("SELECT source_type, source_id FROM eng_contact_links WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY source_type, source_id", [$t])),
            'consents' => array_map(fn($r) => ['purpose' => (string) $r['purpose'], 'state' => (string) $r['state'], 'version' => (string) $r['version'], 'source' => (string) $r['source'], 'at' => (string) $r['at']], $query("SELECT purpose, state, version, source, at FROM eng_consents WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY at, id", [$t])),
            'accounts' => array_map(fn($r) => ['id' => (string) $r['id'], 'program' => (string) $r['program'], 'status' => (string) $r['status'], 'balance' => (int) $r['balance'], 'held' => (int) $r['held'], 'debt' => (int) $r['debt'], 'joinedAt' => $s($r['opened_at']), 'consentVersion' => $s($r['consent_version']), 'consentAt' => $s($r['consent_at']), 'adultConfirmedAt' => $s($r['adult_confirmed_at']), 'lastActivityAt' => $s($r['last_activity_at'])], $accounts),
            'entries' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'kind' => (string) $r['kind'], 'delta' => (int) $r['delta'], 'balanceAfter' => (int) $r['balance_after'], 'note' => $s($r['note']), 'source' => $r['source_type'] ? $r['source_type'] . ':' . $r['source_id'] : null, 'at' => (string) $r['at']], $query("SELECT account_id, kind, delta, balance_after, note, source_type, source_id, at FROM eng_entries WHERE tenant_id = ? AND account_id IN (SELECT id FROM person_accounts) ORDER BY account_id, seq", [$t])),
            'redemptions' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'reward' => (string) $r['name'], 'cost' => (int) $r['cost'], 'state' => (string) $r['state'], 'reference' => $s($r['reference']), 'at' => (string) $r['at']], $query("SELECT r.account_id, w.name, r.cost, r.state, r.reference, r.at FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE r.tenant_id = ? AND r.account_id IN (SELECT id FROM person_accounts) ORDER BY r.at, r.id", [$t])),
            'referrals' => array_map(fn($r) => ['role' => isset($ids[(string) $r['referrer_contact_id']]) ? 'referrer' : 'referred', 'state' => (string) $r['state'], 'at' => (string) $r['issued_at'], 'rewardedAt' => $s($r['rewarded_at'])], $query("SELECT referrer_contact_id, referee_contact_id, state, issued_at, rewarded_at FROM eng_referrals WHERE tenant_id = ? AND (referrer_contact_id IN (SELECT id FROM contact_family) OR referee_contact_id IN (SELECT id FROM contact_family)) ORDER BY issued_at, id", [$t])),
            'tiers' => array_map(fn($r) => ['account' => (string) $r['account_id'], 'tier' => $s($r['tier']), 'periodEndsAt' => (string) $r['period_ends_at'], 'pendingTier' => $s($r['pending_tier'])], $query("SELECT account_id, tier, period_ends_at, pending_tier FROM eng_tier_states WHERE tenant_id = ? AND account_id IN (SELECT id FROM person_accounts) ORDER BY account_id", [$t])),
            'manualActivities' => array_map(fn($r) => ['kind' => (string) $r['kind'], 'reference' => (string) $r['reference'], 'amountMinor' => $r['amount_minor'] === null ? null : (int) $r['amount_minor'], 'state' => (string) $r['state'], 'occurredAt' => (string) $r['occurred_at'], 'at' => (string) $r['at']], $query("SELECT kind, reference, amount_minor, state, occurred_at, at FROM eng_manual_activities WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY at, id", [$t])),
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
