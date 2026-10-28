<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Earning rules: a small, closed condition language. Rules are data, never code. One activity can match several rules;
 * each match awards once, keyed by the activity and the rule id (not the rule version).
 */
final class Rules
{
    public const ACTIVITY_KINDS = ['purchase', 'booking', 'visit', 'job', 'membership', 'referral', 'review', 'custom'];

    private static function read(array $a, string $f): mixed
    {
        if ($f === 'weekday') return (int) gmdate('w', intdiv(Units::ms($a['at']), 1000));
        if ($f === 'hour') return (int) gmdate('G', intdiv(Units::ms($a['at']), 1000));
        return $a[$f] ?? null;
    }

    public static function conditionHolds(array $a, array $c): bool
    {
        $x = self::read($a, $c['field']);
        switch ($c['is']) {
            case 'equal': return $x === $c['value'];
            case 'not_equal': return $x !== $c['value'];
            case 'one_of': return in_array($x, $c['value'], true);
            case 'at_least': return is_int($x) && $x >= $c['value'];
            case 'at_most': return is_int($x) && $x <= $c['value'];
            case 'has': return is_array($x) && in_array($c['value'], $x, true);
            case 'lacks': return !is_array($x) || !in_array($c['value'], $x, true);
        }
        return false;
    }

    public static function awardKey(array $a, string $ruleId): string { return "earn:{$a['source']}:{$a['id']}:$ruleId"; }

    /** Problems that make an activity unusable for earning. Empty = fine. */
    public static function validateActivity(array $a): array
    {
        $e = [];
        $whole = fn($v) => is_int($v) && $v >= 0 && $v <= Units::MAX_SAFE;
        if (array_key_exists('amountMinor', $a) && !$whole($a['amountMinor'])) $e[] = 'amountMinor: whole number ≥ 0';
        if (array_key_exists('eligibleAmountMinor', $a) && !$whole($a['eligibleAmountMinor'])) $e[] = 'eligibleAmountMinor: whole number ≥ 0';
        if ($a['kind'] === 'purchase' && !array_key_exists('eligibleAmountMinor', $a)) $e[] = 'eligibleAmountMinor: required for purchases';
        if (isset($a['amountMinor'], $a['eligibleAmountMinor']) && is_int($a['amountMinor']) && is_int($a['eligibleAmountMinor']) && $a['eligibleAmountMinor'] > $a['amountMinor']) $e[] = 'eligibleAmountMinor: cannot exceed amountMinor';
        return $e;
    }

    /** The amount a rate rule works on. Purchases use only the eligible part. */
    public static function earningBase(array $a): int
    {
        if ($a['kind'] === 'purchase') return (int) ($a['eligibleAmountMinor'] ?? 0);
        return (int) ($a['eligibleAmountMinor'] ?? $a['amountMinor'] ?? 0);
    }

    /** Every active rule this activity satisfies, with the value it earns. Zero-value matches are dropped. */
    public static function evaluate(array $rules, array $a): array
    {
        $at = Units::ms($a['at']);
        $out = [];
        if (self::validateActivity($a)) return $out;
        foreach ($rules as $r) {
            if ($r['status'] !== 'active' || $r['kind'] !== $a['kind']) continue;
            if (!empty($r['activeFrom']) && $at < Units::ms($r['activeFrom'])) continue;
            if (!empty($r['activeUntil']) && $at >= Units::ms($r['activeUntil'])) continue;
            $ok = true;
            foreach ($r['when'] as $c) if (!self::conditionHolds($a, $c)) { $ok = false; break; }
            if (!$ok) continue;
            $amount = $r['award']['type'] === 'fixed' ? $r['award']['amount'] : Units::rateAward(self::earningBase($a), $r['award']['amount'], $r['award']['perMinor']);
            if (isset($r['maxPerActivity'])) $amount = min($amount, $r['maxPerActivity']);
            if ($amount > 0) $out[] = ['ruleId' => $r['id'], 'ruleVersion' => $r['version'], 'amount' => $amount, 'key' => self::awardKey($a, $r['id'])];
        }
        return $out;
    }
}
