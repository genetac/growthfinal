<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Tiers on the kit's SQLite file (VALUE-TIERS-3). Port of adapters/sqlite/tiers.ts. */
final class TierStore
{
    public Store $engine;
    public function __construct(Store $engine) { $this->engine = $engine; }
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
                $this->change($accountId, $current, $r['tier'], $r['change'] === 'down' && $rolled ? 'period_end' : $reason, $now);
                $tier = $r['tier'];
            } elseif ($r['change'] === 'down') { $pendingTier = $r['tier']; $pendingAt = $r['effectiveAt']; }
            Db::exec('INSERT INTO eng_tier_states (account_id, tenant_id, tier, period_start, period_ends_at, pending_tier, pending_at, updated_at) VALUES (?,?,?,?,?,?,?,?)
                ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period_ends_at = excluded.period_ends_at, pending_tier = excluded.pending_tier, pending_at = excluded.pending_at, updated_at = excluded.updated_at',
                [$accountId, $this->tenant(), $tier, $start, $endsAt, $pendingTier, $pendingAt, $now]);
            $byKey = function (?string $k) use ($ladder): ?array { if ($k === null) return null; foreach ($ladder['tiers'] as $t) if ($t['key'] === $k) return $t; return null; };
            $measure = $ladder['basis'] === 'value_earned' ? $snap['valueEarned'] : ($ladder['basis'] === 'spend_minor' ? $snap['spendMinor'] : $snap['visits']);
            return ['ladder' => $ladder, 'tier' => $byKey($tier), 'pending' => $pendingAt ? ['tier' => $byKey($pendingTier), 'at' => $pendingAt] : null,
                'next' => $r['toNext'] ? ['tier' => $byKey($r['toNext']['tier']), 'missing' => $r['toNext']['missing']] : null, 'periodEndsAt' => $endsAt, 'measure' => $measure];
        });
    }

    private function change(string $accountId, ?string $from, ?string $to, string $reason, string $now): void
    {
        if ($from === $to) return;
        Db::exec('INSERT INTO eng_tier_changes (id, tenant_id, account_id, from_tier, to_tier, reason, at) VALUES (?,?,?,?,?,?,?)', [Units::uuid(), $this->tenant(), $accountId, $from, $to, $reason, $now]);
        $ev = ['id' => Units::uuid(), 'type' => 'engagement.tier_changed', 'tenant' => $this->tenant(), 'accountId' => $accountId, 'from' => $from, 'to' => $to, 'reason' => $reason, 'at' => $now];
        Db::exec('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?)', [$ev['id'], $this->tenant(), $ev['type'], Units::json($ev), $now]);
    }

    /** Nightly: re-evaluate every active account of programs with a ladder. */
    public function evaluateAll(string $now): array
    {
        $before = (int) Db::value('SELECT COUNT(*) FROM eng_tier_changes WHERE tenant_id = ?', [$this->tenant()]);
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
