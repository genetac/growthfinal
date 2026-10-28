<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Recompute an account from its full history and list every rule it breaks (tests, nightly reconcile, migrations). */
final class Invariants
{
    /** input = account, entries, lots, holds, shortfall → list of ['rule' => …, 'detail' => …] */
    public static function checkAccount(array $in): array
    {
        $a = $in['account'];
        $entries = $in['entries'];
        $out = [];
        $v = function (string $rule, string $detail) use (&$out) { $out[] = ['rule' => $rule, 'detail' => $detail]; };

        $sum = array_sum(array_column($entries, 'delta'));
        if ($sum !== $a['balance']) $v('balance_is_sum_of_entries', "balance {$a['balance']} but entries sum to $sum");
        $remaining = array_sum(array_column($in['lots'], 'remaining'));
        if ($remaining - $a['debt'] !== $a['balance']) $v('balance_is_lots_minus_debt', "lots $remaining - debt {$a['debt']} != balance {$a['balance']}");
        $heldNow = 0; foreach ($in['holds'] as $h) if ($h['state'] === 'held') $heldNow += $h['amount'];
        if ($heldNow !== $a['held']) $v('held_is_sum_of_open_holds', "held {$a['held']} but open holds sum to $heldNow");
        if ($a['held'] < 0) $v('held_not_negative', "held {$a['held']}");
        if ($a['debt'] < 0) $v('debt_not_negative', "debt {$a['debt']}");
        if ($in['shortfall'] === 'block' && $a['debt'] !== 0) $v('no_debt_under_block', "debt {$a['debt']}");
        if ($in['shortfall'] === 'block' && $a['balance'] < 0) $v('no_negative_balance_under_block', "balance {$a['balance']}");

        $keys = [];
        foreach ($entries as $e) {
            if (isset($keys[$e['key']])) $v('key_unique', "duplicate key {$e['key']}");
            $keys[$e['key']] = true;
        }
        $running = 0;
        foreach ($entries as $e) {
            $running += $e['delta'];
            if ($running !== $e['balanceAfter']) { $v('balance_after_chain', "entry {$e['id']} records {$e['balanceAfter']}, running $running"); break; }
        }
        $moves = [];
        foreach ($entries as $e) foreach ($e['lotEffects'] as $fx) $moves[$fx['lotId']] = ($moves[$fx['lotId']] ?? 0) + $fx['delta'];
        foreach ($in['lots'] as $l) {
            if ($l['remaining'] < 0 || $l['remaining'] > $l['original']) $v('lot_within_bounds', "lot {$l['id']} remaining {$l['remaining']} of {$l['original']}");
            if (($l['state'] === 'open') !== ($l['remaining'] > 0)) $v('lot_state_matches_remaining', "lot {$l['id']} is {$l['state']} with {$l['remaining']}");
            $moved = $moves[$l['id']] ?? 0;
            if ($moved < $l['remaining'] || $moved > $l['original']) $v('lot_effects_match_remaining', "lot {$l['id']} effects $moved, remaining {$l['remaining']}, original {$l['original']}");
        }
        $by = fn(string $k) => array_sum(array_map(fn($e) => $e['kind'] === $k ? $e['delta'] : 0, $entries));
        if ($by('earn') + $by('opening') !== $a['totals']['earned']) $v('total_earned', $a['totals']['earned'] . ' vs ' . ($by('earn') + $by('opening')));
        if (-$by('spend') !== $a['totals']['spent']) $v('total_spent', $a['totals']['spent'] . ' vs ' . -$by('spend'));
        if (-$by('expire') !== $a['totals']['expired']) $v('total_expired', $a['totals']['expired'] . ' vs ' . -$by('expire'));
        if ($by('adjust') !== $a['totals']['adjusted']) $v('total_adjusted', $a['totals']['adjusted'] . ' vs ' . $by('adjust'));
        $rev = 0; foreach ($entries as $e) if ($e['kind'] === 'reverse') $rev += abs($e['delta']);
        if ($rev !== $a['totals']['reversed']) $v('total_reversed', $a['totals']['reversed'] . " vs $rev");

        $undone = [];
        foreach ($entries as $e) if ($e['undoes']) $undone[$e['undoes']] = ($undone[$e['undoes']] ?? 0) + abs($e['delta']);
        foreach ($undone as $target => $amount) {
            $t = null; foreach ($entries as $e) if ($e['id'] === $target) $t = $e;
            if (!$t) $v('reversal_has_target', "reversal points at missing entry $target");
            elseif ($amount > abs($t['delta'])) $v('reversal_within_target', "undid $amount of " . abs($t['delta']) . " on $target");
        }
        return $out;
    }
}
