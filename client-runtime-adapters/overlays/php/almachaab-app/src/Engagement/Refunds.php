<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Partial and full refunds: cumulative share rules. Port of packages/engagement-core/src/refunds.ts. */
final class Refunds
{
    public static function refundedEligible(array $i): int
    {
        if ($i['totalMinor'] <= 0 || $i['eligibleMinor'] <= 0 || $i['refundedMinor'] <= 0) return 0;
        if ($i['refundedMinor'] >= $i['totalMinor']) return (int) $i['eligibleMinor'];
        return min((int) $i['eligibleMinor'], intdiv($i['refundedMinor'] * $i['eligibleMinor'], $i['totalMinor']));
    }

    public static function awardToTakeBack(int $award, int $already, array $i): int
    {
        if ($award <= 0) return 0;
        $full = $i['totalMinor'] > 0 && $i['refundedMinor'] >= $i['totalMinor'];
        $target = $full ? $award : ($i['eligibleMinor'] > 0 ? intdiv($award * self::refundedEligible($i), $i['eligibleMinor']) : 0);
        return max(0, min($award, $target) - $already);
    }
}
