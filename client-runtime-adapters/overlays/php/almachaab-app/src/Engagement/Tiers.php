<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Tier ladders (VALUE-TIERS-3). Port of packages/engagement-core/src/tiers.ts; validateLadder lives in Program. */
final class Tiers
{
    public const KIT_MAX_TIERS = 4;

    private static function measure(string $basis, array $s): int
    {
        return (int) ($basis === 'value_earned' ? $s['valueEarned'] : ($basis === 'spend_minor' ? $s['spendMinor'] : $s['visits']));
    }

    private static function sorted(array $tiers, bool $desc = false): array
    {
        usort($tiers, fn($a, $b) => $desc ? $b['rank'] <=> $a['rank'] : $a['rank'] <=> $b['rank']);
        return $tiers;
    }

    public static function qualifyingTier(array $l, array $s): ?array
    {
        $m = self::measure($l['basis'], $s);
        foreach (self::sorted($l['tiers'], true) as $t) if ($m >= $t['threshold']) return $t;
        return null;
    }

    /** @return array{tier: ?string, change: string, effectiveAt: string, toNext: ?array} */
    public static function evaluate(array $l, array $s, ?string $current, ?string $periodEndsAt): array
    {
        $q = self::qualifyingTier($l, $s);
        $rank = function (?string $k) use ($l): int {
            if ($k === null) return -1;
            foreach ($l['tiers'] as $t) if ($t['key'] === $k) return (int) $t['rank'];
            return -1;
        };
        $m = self::measure($l['basis'], $s);
        $next = null;
        foreach (self::sorted($l['tiers']) as $t) if ($t['threshold'] > $m) { $next = $t; break; }
        $toNext = $next ? ['tier' => $next['key'], 'missing' => $next['threshold'] - $m] : null;
        $target = $q['key'] ?? null;
        if ($rank($target) > $rank($current)) return ['tier' => $target, 'change' => 'up', 'effectiveAt' => $s['at'], 'toNext' => $toNext];
        if ($rank($target) < $rank($current)) {
            $later = $l['downgrade'] === 'period_end' && $periodEndsAt && Units::ms($periodEndsAt) > Units::ms($s['at']);
            return ['tier' => $target, 'change' => 'down', 'effectiveAt' => $later ? $periodEndsAt : $s['at'], 'toNext' => $toNext];
        }
        return ['tier' => $current, 'change' => 'none', 'effectiveAt' => $s['at'], 'toNext' => $toNext];
    }

    /** End of the tier period that contains $now, counted from $start so month ends do not drift. */
    public static function currentPeriodEnd(string $start, int $months, string $now): string
    {
        $k = 1;
        while ($k < 1200 && Units::ms(Retention::addMonths($start, $k * $months)) <= Units::ms($now)) $k++;
        return Retention::addMonths($start, $k * $months);
    }

    private static function rankOf(array $l, ?string $k): int
    {
        if ($k === null) return -1;
        foreach ($l['tiers'] as $t) if ($t['key'] === $k) return (int) $t['rank'];
        return -1;
    }

    /** Earned tier raised (never lowered) by an override that has not ended. */
    public static function effectiveTier(array $l, ?string $earned, ?array $override, string $now): array
    {
        if ($override && Units::ms($override['until']) > Units::ms($now) && self::rankOf($l, $override['tier']) > self::rankOf($l, $earned)) return ['tier' => $override['tier'], 'byOverride' => true];
        return ['tier' => self::rankOf($l, $earned) >= 0 ? $earned : null, 'byOverride' => false];
    }

    public static function boostFor(array $l, ?string $tier, int $base): int
    {
        if (empty($l['benefits']['boost']) || $tier === null || $base <= 0) return 0;
        $pct = 0; foreach ($l['tiers'] as $t) if ($t['key'] === $tier) $pct = (int) ($t['boostPct'] ?? 0);
        return intdiv($base * $pct, 100);
    }

    public static function thankYousFor(array $l, ?string $from, ?string $to): array
    {
        if (empty($l['benefits']['thankYou']) || $to === null) return [];
        $out = [];
        foreach (self::sorted($l['tiers']) as $t) if ($t['rank'] > self::rankOf($l, $from) && $t['rank'] <= self::rankOf($l, $to) && ($t['thankYou'] ?? 0) > 0) $out[] = ['tier' => $t['key'], 'amount' => (int) $t['thankYou']];
        return $out;
    }
}
