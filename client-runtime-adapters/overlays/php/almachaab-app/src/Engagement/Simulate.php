<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Sample transaction simulator for owners (port of engagement-core simulate.ts): what one activity would earn under the
 * current rules, for a member at a given tier, without recording anything. Purchases earn only on the eligible part.
 */
final class Simulate
{
    /** @param array{points: ?array, stamps: ?array, activity: array, tier: ?string} $in */
    public static function activity(array $in): array
    {
        $notes = [];
        $a = $in['activity'];
        if ($a['kind'] === 'purchase' && (int) ($a['eligibleAmountMinor'] ?? 0) === 0) $notes[] = 'nothing_eligible';
        $kindRules = array_filter(array_merge($in['points']['rules'] ?? [], $in['stamps']['rules'] ?? []), fn($r) => $r['status'] === 'active' && $r['kind'] === $a['kind']);
        if (!$kindRules) $notes[] = 'no_rule_for_kind';
        $points = null;
        if ($in['points'] !== null) {
            $matches = Rules::evaluate($in['points']['rules'], $a);
            $base = array_sum(array_map(fn($m) => $m['amount'], $matches));
            $ladder = $in['points']['ladder'] ?? null;
            $tier = $in['tier'];
            if ($tier !== null && (!$ladder || !in_array($tier, array_map(fn($t) => $t['key'], $ladder['tiers']), true))) { $notes[] = 'tier_unknown'; $tier = null; }
            if ($tier !== null && $ladder && empty($ladder['benefits']['boost'])) $notes[] = 'boost_off';
            $boost = $ladder ? Tiers::boostFor($ladder, $tier, $base) : 0;
            $points = ['matches' => $matches, 'base' => $base, 'boost' => $boost, 'total' => $base + $boost];
        }
        $stamps = null;
        if ($in['stamps'] !== null) {
            $m = Rules::evaluate($in['stamps']['rules'], $a);
            $stamps = ['matches' => $m, 'total' => array_sum(array_map(fn($x) => $x['amount'], $m))];
        }
        return ['points' => $points, 'stamps' => $stamps, 'notes' => $notes];
    }
}
