<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Referrals on the kit's SQLite file (VALUE-REFER-4). Port of adapters/sqlite/referrals.ts. */
final class ReferralStore
{
    public Store $engine;
    public function __construct(Store $engine) { $this->engine = $engine; }
    private function tenant(): string { return $this->engine->tenant; }

    public static function toRow(array $r): array
    {
        return ['id' => (string) $r['id'], 'programId' => (string) $r['program_id'], 'code' => (string) $r['code'], 'referrerAccountId' => (string) $r['referrer_account_id'],
            'referrerContactId' => (string) $r['referrer_contact_id'], 'refereeContactId' => (string) $r['referee_contact_id'], 'state' => (string) $r['state'],
            'flags' => json_decode((string) $r['flags'], true), 'issuedAt' => (string) $r['issued_at'], 'lapsesAt' => $r['lapses_at'],
            'qualifiedBy' => $r['qualified_by'] ? json_decode((string) $r['qualified_by'], true) : null, 'rewardedAt' => $r['rewarded_at']];
    }

    public function policy(string $programId): ?array
    {
        $c = $this->engine->config($programId);
        return ($c['status'] ?? '') === 'active' ? ($c['referral'] ?? null) : null;
    }

    public function codeFor(string $accountId, string $now, string $seed = 'REF', ?callable $random = null): ?string
    {
        return $this->engine->tx(function () use ($accountId, $now, $seed, $random) {
            $a = Db::one("SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ? AND subject_type = 'contact'", [$accountId, $this->tenant()]);
            if (!$a || $a['status'] !== 'active' || !$this->policy((string) $a['program_id'])) return null;
            $known = Db::value('SELECT code FROM eng_referral_codes WHERE account_id = ?', [$accountId]);
            if ($known !== null && $known !== false) return (string) $known;
            $code = Referrals::referralCode($seed, $random);
            for ($i = 0; $i < 20 && Db::value('SELECT 1 FROM eng_referral_codes WHERE tenant_id = ? AND code = ?', [$this->tenant(), $code]); $i++) $code = Referrals::referralCode($seed, $random);
            Db::exec('INSERT INTO eng_referral_codes (tenant_id, code, program_id, account_id, contact_id, created_at) VALUES (?,?,?,?,?,?)', [$this->tenant(), $code, $a['program_id'], $accountId, $a['subject_id'], $now]);
            return $code;
        });
    }

    private function person(string $contactId): array
    {
        $c = Db::one('SELECT email_norm, phone_norm FROM eng_contacts WHERE id = ? AND tenant_id = ?', [$contactId, $this->tenant()]);
        return ['contactId' => $contactId, 'email' => $c['email_norm'] ?? null, 'phone' => $c['phone_norm'] ?? null];
    }

    private function knownCustomer(string $contactId): bool
    {
        return (bool) Db::value("SELECT 1 FROM eng_activities v JOIN eng_accounts a ON a.id = v.account_id WHERE a.subject_type = 'contact' AND a.subject_id = ? AND a.tenant_id = ? LIMIT 1", [$contactId, $this->tenant()])
            || (bool) Db::value("SELECT 1 FROM eng_contact_links WHERE tenant_id = ? AND contact_id = ? AND source_type = 'order' LIMIT 1", [$this->tenant(), $contactId]);
    }

    /** ['ok' => true, 'referral', 'replayed'] or ['ok' => false, 'refusal' => unknown_code|referrals_off|not_enrolled] */
    public function join(string $code, string $refereeContactId, string $now): array
    {
        return $this->engine->tx(function () use ($code, $refereeContactId, $now) {
            $c = Db::one('SELECT * FROM eng_referral_codes WHERE tenant_id = ? AND code = ?', [$this->tenant(), Referrals::normCode($code)]);
            if (!$c) return ['ok' => false, 'refusal' => 'unknown_code'];
            $programId = (string) $c['program_id'];
            $policy = $this->policy($programId);
            if (!$policy) return ['ok' => false, 'refusal' => 'referrals_off'];
            $prior = Db::one('SELECT * FROM eng_referrals WHERE program_id = ? AND referee_contact_id = ?', [$programId, $refereeContactId]);
            if ($prior) return ['ok' => true, 'referral' => self::toRow($prior), 'replayed' => true];
            if (!Db::value("SELECT 1 FROM eng_accounts WHERE program_id = ? AND subject_type = 'contact' AND subject_id = ? AND status = 'active'", [$programId, $refereeContactId])) return ['ok' => false, 'refusal' => 'not_enrolled'];
            $flags = Referrals::fraudSignals($this->person((string) $c['contact_id']), $this->person($refereeContactId), false);
            if ($this->knownCustomer($refereeContactId)) $flags[] = 'existing_customer';
            $id = Units::uuid();
            $lapsesAt = !empty($policy['lapseDays']) ? Units::iso(Units::ms($now) + (int) $policy['lapseDays'] * 86_400_000) : null;
            Db::exec('INSERT INTO eng_referrals (id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                [$id, $this->tenant(), $programId, $c['code'], $c['account_id'], $c['contact_id'], $refereeContactId, $flags ? 'blocked' : 'joined', Units::json($flags), $now, $lapsesAt]);
            return ['ok' => true, 'referral' => $this->get($id), 'replayed' => false];
        });
    }

    public function get(string $id): ?array
    {
        $r = Db::one('SELECT * FROM eng_referrals WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
        return $r ? self::toRow($r) : null;
    }

    /** activity: id, source, kind, amountMinor?, eligibleAmountMinor? — returns the referrals paid now. */
    public function onActivity(string $contactId, array $activity, string $now): array
    {
        return $this->engine->tx(function () use ($contactId, $activity, $now) {
            $paid = [];
            foreach (Db::all("SELECT * FROM eng_referrals WHERE tenant_id = ? AND referee_contact_id = ? AND state = 'joined'", [$this->tenant(), $contactId]) as $row) {
                $r = self::toRow($row);
                if ($r['lapsesAt'] && Units::ms($now) >= Units::ms($r['lapsesAt'])) { $this->setState($r['id'], 'lapsed'); continue; }
                $policy = $this->policy($r['programId']);
                if (!$policy || $activity['kind'] !== $policy['qualifyingKind']) continue;
                if ((int) ($activity['eligibleAmountMinor'] ?? $activity['amountMinor'] ?? 0) < $policy['minAmountMinor']) continue;
                Db::exec("UPDATE eng_referrals SET state = 'qualified', qualified_by = ? WHERE id = ? AND state = 'joined'", [Units::json(['kind' => $activity['kind'], 'source' => $activity['source'], 'activityId' => $activity['id']]), $r['id']]);
                $keys = Referrals::payoutKeys($r);
                $refereeAccount = Db::value("SELECT id FROM eng_accounts WHERE program_id = ? AND subject_type = 'contact' AND subject_id = ?", [$r['programId'], $contactId]);
                foreach ([[$r['referrerAccountId'], (int) $policy['referrerAward'], $keys['referrer'], 'referrer'], [$refereeAccount ? (string) $refereeAccount : null, (int) $policy['refereeAward'], $keys['referee'], 'referee']] as [$accountId, $amount, $key, $side]) {
                    if ($amount <= 0) continue;
                    $d = $accountId ? $this->engine->runInside($accountId, ['type' => 'earn', 'key' => $key, 'amount' => $amount, 'sourceType' => 'referral', 'sourceId' => $r['id'], 'note' => $side === 'referrer' ? 'Referral: a friend joined' : 'Referral: welcome'], $now) : null;
                    if (!$d || $d['outcome'] === 'refused') $this->engine->attention('referral_payout_refused', "referral:{$r['id']}:$side", ['referral' => $r['id'], 'side' => $side, 'amount' => $amount, 'refusal' => $d ? (string) $d['refusal'] : 'no_account'], $now);
                }
                Db::exec("UPDATE eng_referrals SET state = 'rewarded', rewarded_at = ? WHERE id = ?", [$now, $r['id']]);
                $paid[] = $this->get($r['id']);
            }
            return $paid;
        });
    }

    public function onReversed(string $source, string $activityId, string $now, string $actor): int
    {
        return $this->engine->tx(function () use ($source, $activityId, $now, $actor) {
            $n = 0;
            foreach (Db::all("SELECT * FROM eng_referrals WHERE tenant_id = ? AND state IN ('qualified','rewarded') AND qualified_by IS NOT NULL", [$this->tenant()]) as $row) {
                $r = self::toRow($row);
                if (($r['qualifiedBy']['source'] ?? null) !== $source || ($r['qualifiedBy']['activityId'] ?? null) !== $activityId) continue;
                $this->engine->reverseSource('referral', $r['id'], $now, $actor);
                $this->setState($r['id'], 'reversed');
                $n++;
            }
            return $n;
        });
    }

    private function setState(string $id, string $state): void { Db::exec('UPDATE eng_referrals SET state = ? WHERE id = ?', [$state, $id]); }

    public function lapseDue(string $now): int
    {
        return Db::exec("UPDATE eng_referrals SET state = 'lapsed' WHERE tenant_id = ? AND state = 'joined' AND lapses_at IS NOT NULL AND lapses_at <= ?", [$this->tenant(), $now]);
    }

    public function madeBy(string $accountId): array
    {
        return array_map([self::class, 'toRow'], Db::all('SELECT * FROM eng_referrals WHERE referrer_account_id = ? ORDER BY issued_at DESC, rowid DESC', [$accountId]));
    }

    public function list(int $limit = 200): array
    {
        return array_map(fn($r) => [...self::toRow($r), 'referrerName' => (string) ($r['referrer_name'] ?? ''), 'refereeName' => (string) ($r['referee_name'] ?? '')],
            Db::all('SELECT r.*, a.name AS referrer_name, b.name AS referee_name FROM eng_referrals r LEFT JOIN eng_contacts a ON a.id = r.referrer_contact_id LEFT JOIN eng_contacts b ON b.id = r.referee_contact_id
                WHERE r.tenant_id = ? ORDER BY r.issued_at DESC, r.rowid DESC LIMIT ' . max(1, min(1000, $limit)), [$this->tenant()]));
    }
}
