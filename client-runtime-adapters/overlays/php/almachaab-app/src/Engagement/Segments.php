<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Customer segments computed from the thresholds in a program blueprint, never from numbers hidden in code. */
final class Segments
{
    public static function validateThresholds(array $t): array
    {
        $e = [];
        if (!is_int($t['regularCount'] ?? null) || $t['regularCount'] < 2) $e[] = 'regularCount must be a whole number ≥ 2';
        if (!is_int($t['atRiskDays'] ?? null) || $t['atRiskDays'] < 1) $e[] = 'atRiskDays must be a whole number ≥ 1';
        if (!is_int($t['lapsedDays'] ?? null) || !is_int($t['atRiskDays'] ?? null) || $t['lapsedDays'] <= $t['atRiskDays']) $e[] = 'lapsedDays must be greater than atRiskDays';
        return $e;
    }

    /** stats = ['count' => int, 'lastAt' => ?ISO] */
    public static function of(array $stats, array $t, string $now): array
    {
        $frequency = $stats['count'] >= $t['regularCount'] ? 'regular' : ($stats['count'] >= 2 ? 'returning' : 'new');
        if (empty($stats['lastAt'])) return ['frequency' => $frequency, 'recency' => 'lapsed', 'daysSince' => null];
        $days = max(0, intdiv(Units::ms($now) - Units::ms($stats['lastAt']), 86_400_000));
        $recency = $days >= $t['lapsedDays'] ? 'lapsed' : ($days >= $t['atRiskDays'] ? 'at_risk' : 'active');
        return ['frequency' => $frequency, 'recency' => $recency, 'daysSince' => $days];
    }

    /** Contacts to win back: slipping or gone, and only those who still agree to push (checked at send time). */
    public static function winbackAudience(array $rows): array
    {
        return array_values(array_filter($rows, fn($r) => $r['pushGranted'] && $r['segment']['recency'] !== 'active'));
    }
}
