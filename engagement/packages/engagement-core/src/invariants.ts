// Recompute an account from its full history and list every rule it breaks.
// Used by tests, by the nightly reconciliation job and by migrations.

import type { Account, Entry, Hold, Lot, ShortfallPolicy } from './types.ts';

export interface Violation { rule: string; detail: string }

export function checkAccount(input: { account: Account; entries: Entry[]; lots: Lot[]; holds: Hold[]; shortfall: ShortfallPolicy }): Violation[] {
  const { account: a, entries, lots, holds } = input;
  const out: Violation[] = [];
  const v = (rule: string, detail: string) => out.push({ rule, detail });

  const sum = entries.reduce((s, e) => s + e.delta, 0);
  if (sum !== a.balance) v('balance_is_sum_of_entries', `balance ${a.balance} but entries sum to ${sum}`);

  const remaining = lots.reduce((s, l) => s + l.remaining, 0);
  if (remaining - a.debt !== a.balance) v('balance_is_lots_minus_debt', `lots ${remaining} - debt ${a.debt} != balance ${a.balance}`);

  const heldNow = holds.filter((h) => h.state === 'held').reduce((s, h) => s + h.amount, 0);
  if (heldNow !== a.held) v('held_is_sum_of_open_holds', `held ${a.held} but open holds sum to ${heldNow}`);

  if (a.held < 0) v('held_not_negative', `held ${a.held}`);
  if (a.debt < 0) v('debt_not_negative', `debt ${a.debt}`);
  if (input.shortfall === 'block' && a.debt !== 0) v('no_debt_under_block', `debt ${a.debt}`);
  if (input.shortfall === 'block' && a.balance < 0) v('no_negative_balance_under_block', `balance ${a.balance}`);

  const keys = new Set<string>();
  for (const e of entries) {
    if (keys.has(e.key)) v('key_unique', `duplicate key ${e.key}`);
    keys.add(e.key);
  }

  // Running balance must match each entry's recorded balanceAfter, in order.
  let running = 0;
  for (const e of entries) {
    running += e.delta;
    if (running !== e.balanceAfter) { v('balance_after_chain', `entry ${e.id} records ${e.balanceAfter}, running ${running}`); break; }
  }

  // Each lot's movements must add up to what it still holds.
  const lotMoves = new Map<string, number>();
  for (const e of entries) for (const fx of e.lotEffects) lotMoves.set(fx.lotId, (lotMoves.get(fx.lotId) ?? 0) + fx.delta);
  for (const l of lots) {
    if (l.remaining < 0 || l.remaining > l.original) v('lot_within_bounds', `lot ${l.id} remaining ${l.remaining} of ${l.original}`);
    if ((l.state === 'open') !== (l.remaining > 0)) v('lot_state_matches_remaining', `lot ${l.id} is ${l.state} with ${l.remaining}`);
    // Effects = original minus everything drawn later. Debt repaid at creation lowers
    // `remaining` without an effect, so effects may exceed remaining but never fall below it.
    const moved = lotMoves.get(l.id) ?? 0;
    if (moved < l.remaining || moved > l.original) v('lot_effects_match_remaining', `lot ${l.id} effects ${moved}, remaining ${l.remaining}, original ${l.original}`);
  }

  const by = (k: Entry['kind']) => entries.filter((e) => e.kind === k).reduce((s, e) => s + e.delta, 0);
  if (by('earn') + by('opening') !== a.totals.earned) v('total_earned', `${a.totals.earned} vs ${by('earn') + by('opening')}`);
  if (-by('spend') !== a.totals.spent) v('total_spent', `${a.totals.spent} vs ${-by('spend')}`);
  if (-by('expire') !== a.totals.expired) v('total_expired', `${a.totals.expired} vs ${-by('expire')}`);
  if (by('adjust') !== a.totals.adjusted) v('total_adjusted', `${a.totals.adjusted} vs ${by('adjust')}`);
  const reversedAbs = entries.filter((e) => e.kind === 'reverse').reduce((s, e) => s + Math.abs(e.delta), 0);
  if (reversedAbs !== a.totals.reversed) v('total_reversed', `${a.totals.reversed} vs ${reversedAbs}`);

  // A reversal can never undo more than its target moved.
  const undone = new Map<string, number>();
  for (const e of entries) if (e.undoes) undone.set(e.undoes, (undone.get(e.undoes) ?? 0) + Math.abs(e.delta));
  for (const [target, amount] of undone) {
    const t = entries.find((e) => e.id === target);
    if (!t) v('reversal_has_target', `reversal points at missing entry ${target}`);
    else if (amount > Math.abs(t.delta)) v('reversal_within_target', `undid ${amount} of ${Math.abs(t.delta)} on ${target}`);
  }
  return out;
}
