<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Activities staff record by hand. Port of adapters/sqlite/manual.ts. */
final class ManualActivityStore
{
    public Store $engine;
    public int $maxAgeDays = 90;

    public function __construct(Store $engine)
    {
        $this->engine = $engine;
        $engine->approvalHandlers['manual_activity'] = fn(array $req, string $now) => $this->settle($req, $now);
    }
    private function tenant(): string { return $this->engine->tenant; }

    public static function source(string $kind): string { return "staff-$kind"; }
    public static function normReference(string $r): string { return mb_substr((string) preg_replace('/[^a-z0-9ąčęėįšųūž]/u', '', mb_strtolower($r)), 0, 80); }

    private static function toRow(array $r): array
    {
        return ['id' => (string) $r['id'], 'contactId' => (string) $r['contact_id'], 'kind' => (string) $r['kind'], 'reference' => (string) $r['reference'], 'occurredAt' => (string) $r['occurred_at'],
            'amountMinor' => $r['amount_minor'] === null ? null : (int) $r['amount_minor'], 'expected' => json_decode((string) $r['expected'], true), 'state' => (string) $r['state'], 'approvalId' => $r['approval_id'],
            'note' => $r['note'], 'by' => (string) $r['by'], 'at' => (string) $r['at'], 'correctedBy' => $r['corrected_by'], 'correctedAt' => $r['corrected_at'], 'correction' => $r['correction']];
    }

    private function activity(string $kind, string $reference, string $occurredAt, ?int $amount): array
    {
        $a = ['id' => self::normReference($reference), 'kind' => $kind, 'source' => self::source($kind), 'at' => $occurredAt];
        if ($amount !== null) { $a['amountMinor'] = $amount; $a['eligibleAmountMinor'] = $amount; }
        return $a;
    }

    private function check(array $i): ?string
    {
        if (!in_array($i['kind'], Coverage::INTAKE_KINDS, true)) return 'unknown_kind';
        if (mb_strlen(self::normReference((string) $i['reference'])) < 2) return 'reference_required';
        try { $t = Units::ms((string) $i['occurredAt']); } catch (\Throwable) { return 'bad_date'; }
        if ($t > Units::ms($i['now']) + 5 * 60_000) return 'future_date';
        if ($t < Units::ms($i['now']) - $this->maxAgeDays * 86_400_000) return 'too_old';
        $amt = $i['amountMinor'] ?? null;
        if ($amt !== null && (!is_int($amt) || $amt < 0 || $amt > 10_000_000)) return 'bad_amount';
        if ($i['kind'] === 'purchase' && $amt === null) return 'bad_amount';
        return null;
    }

    public function preview(array $i): array
    {
        if ($bad = $this->check($i)) return ['ok' => false, 'refusal' => $bad];
        $ref = self::normReference((string) $i['reference']);
        if (Db::value('SELECT 1 FROM eng_manual_activities WHERE tenant_id = ? AND kind = ? AND reference = ?', [$this->tenant(), $i['kind'], $ref])) return ['ok' => false, 'refusal' => 'duplicate_reference'];
        if ($i['kind'] === 'purchase' && Db::value("SELECT 1 FROM eng_activities WHERE tenant_id = ? AND source = 'orders' AND (lower(activity_id) = ? OR activity_id = ?)", [$this->tenant(), $ref, trim((string) $i['reference'])])) return ['ok' => false, 'refusal' => 'already_recorded_automatically'];
        $accounts = Db::all("SELECT a.id, a.program_id, p.key FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.subject_type = 'contact' AND a.subject_id = ? AND a.status = 'active'", [$this->tenant(), $i['contactId']]);
        if (!$accounts) return ['ok' => false, 'refusal' => 'not_member'];
        $act = $this->activity($i['kind'], (string) $i['reference'], (string) $i['occurredAt'], $i['amountMinor'] ?? null);
        $expected = [];
        foreach ($accounts as $a) {
            $m = Rules::evaluate($this->engine->rules((string) $a['program_id']), $act);
            $expected[] = ['programId' => (string) $a['program_id'], 'programKey' => (string) $a['key'], 'accountId' => (string) $a['id'], 'amount' => array_sum(array_column($m, 'amount')), 'rules' => array_column($m, 'ruleId')];
        }
        $total = array_sum(array_column($expected, 'amount'));
        if ($total === 0) return ['ok' => false, 'refusal' => 'nothing_to_earn'];
        $points = $expected[0]; foreach ($expected as $e) if ($e['programKey'] === 'points') { $points = $e; break; }
        $need = Approvals::requirementFor($this->engine->config($points['programId'])['approvals'], 'manual_activity', max(array_column($expected, 'amount')));
        return ['ok' => true, 'expected' => $expected, 'total' => $total, 'needsApproval' => $need['required']];
    }

    public function record(array $i): array
    {
        return $this->engine->tx(function () use ($i) {
            $p = $this->preview($i);
            if (!$p['ok']) return $p;
            $id = Units::uuid();
            $approval = null;
            if ($p['needsApproval']) {
                $points = $p['expected'][0]; foreach ($p['expected'] as $e) if ($e['programKey'] === 'points') { $points = $e; break; }
                $approval = Approvals::request(['id' => Units::uuid(), 'subject' => 'manual_activity', 'accountId' => $points['accountId'], 'amount' => max(array_column($p['expected'], 'amount')),
                    'reason' => mb_substr($i['kind'] . ' ' . trim((string) $i['reference']) . (!empty($i['note']) ? ': ' . $i['note'] : ''), 0, 300), 'requestedBy' => $i['by'], 'now' => $i['now'], 'settings' => $this->engine->config($points['programId'])['approvals']]);
                $this->engine->saveApproval($approval);
            }
            Db::exec('INSERT INTO eng_manual_activities (id, tenant_id, contact_id, kind, reference, occurred_at, amount_minor, expected, state, approval_id, note, by, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
                [$id, $this->tenant(), $i['contactId'], $i['kind'], self::normReference((string) $i['reference']), $i['occurredAt'], $i['amountMinor'] ?? null, Units::json($p['expected']), $approval ? 'awaiting_approval' : 'recorded', $approval['id'] ?? null, isset($i['note']) ? mb_substr((string) $i['note'], 0, 300) : null, $i['by'], $i['now']]);
            $earned = $approval ? [] : $this->apply($id, $i['now']);
            return ['ok' => true, 'row' => $this->get($id), 'approval' => $approval, 'earned' => $earned];
        });
    }

    private function apply(string $id, string $now): array
    {
        $r = $this->get($id);
        $act = $this->activity($r['kind'], $r['reference'], $r['occurredAt'], $r['amountMinor']);
        $earned = [];
        foreach ($r['expected'] as $e) {
            $amount = 0;
            foreach ($this->engine->record($e['accountId'], $act, $now) as $d) if ($d['outcome'] === 'applied') foreach ($d['entries'] as $x) if ($x['kind'] === 'earn') $amount += $x['delta'];
            $earned[] = ['amount' => $amount] + $e;
        }
        Db::exec("UPDATE eng_manual_activities SET state = 'recorded' WHERE id = ?", [$id]);
        return $earned;
    }

    private function settle(array $req, string $now): void
    {
        $id = Db::value("SELECT id FROM eng_manual_activities WHERE approval_id = ? AND state = 'awaiting_approval'", [$req['id']]);
        if (!$id) return;
        if ($req['state'] === 'approved') $this->apply((string) $id, $now);
        else Db::exec("UPDATE eng_manual_activities SET state = 'declined' WHERE id = ?", [$id]);
    }

    public function correct(string $id, string $by, string $reason, string $now): array
    {
        return $this->engine->tx(function () use ($id, $by, $reason, $now) {
            $r = $this->get($id);
            if (!$r) throw new EngagementError('unknown_activity', 'unknown manual activity');
            if (mb_strlen(trim($reason)) < 3) throw new EngagementError('reason_required', 'say why it is corrected');
            if ($r['state'] !== 'recorded') throw new EngagementError('not_recorded', "this activity is {$r['state']}");
            $res = $this->engine->reverseSource(self::source($r['kind']), $r['reference'], $now, $by);
            Db::exec("UPDATE eng_manual_activities SET state = 'corrected', corrected_by = ?, corrected_at = ?, correction = ? WHERE id = ?", [$by, $now, mb_substr(trim($reason), 0, 300), $id]);
            return ['reversed' => $res['reversed'], 'unrecovered' => $res['unrecovered']];
        });
    }

    public function get(string $id): ?array
    {
        $r = Db::one('SELECT * FROM eng_manual_activities WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
        return $r ? self::toRow($r) : null;
    }
    public function byApproval(string $approvalId): ?array
    {
        $r = Db::one('SELECT * FROM eng_manual_activities WHERE approval_id = ? AND tenant_id = ?', [$approvalId, $this->tenant()]);
        return $r ? self::toRow($r) : null;
    }
    public function list(int $limit = 100): array
    {
        return array_map(fn($r) => self::toRow($r) + ['contactName' => (string) ($r['contact_name'] ?? '')],
            Db::all('SELECT m.*, c.name AS contact_name FROM eng_manual_activities m LEFT JOIN eng_contacts c ON c.id = m.contact_id WHERE m.tenant_id = ? ORDER BY m.at DESC, m.rowid DESC LIMIT ' . max(1, min(500, $limit)), [$this->tenant()]));
    }
}
