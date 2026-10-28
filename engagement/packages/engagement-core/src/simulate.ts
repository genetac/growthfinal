// Sample transaction simulator for owners (plan Phase 10): what one activity would earn under the current rules, for a
// member at a given tier, without recording anything. The same rule evaluation and tier boost the store uses, so the
// answer matches what the kit would book. Purchases earn only on the eligible part (restricted items excluded).

import { evaluate, type Activity, type EarnRule, type Match } from './rules.ts';
import { boostFor, type Ladder } from './tiers.ts';

export interface SimulationInput {
  points: { rules: EarnRule[]; ladder: Ladder | null } | null;
  stamps: { rules: EarnRule[] } | null;
  activity: Activity;
  /** The member's tier key when the activity happens; null = no tier. */
  tier: string | null;
}

export interface Simulation {
  points: { matches: Match[]; base: number; boost: number; total: number } | null;
  stamps: { matches: Match[]; total: number } | null;
  /** Why something earns nothing or less than expected, as codes the kit words for the owner. */
  notes: ('nothing_eligible' | 'no_rule_for_kind' | 'tier_unknown' | 'boost_off')[];
}

export function simulateActivity(input: SimulationInput): Simulation {
  const notes: Simulation['notes'] = [];
  const a = input.activity;
  if (a.kind === 'purchase' && (a.eligibleAmountMinor ?? 0) === 0) notes.push('nothing_eligible');
  const kindRules = [...(input.points?.rules ?? []), ...(input.stamps?.rules ?? [])].filter((r) => r.status === 'active' && r.kind === a.kind);
  if (kindRules.length === 0) notes.push('no_rule_for_kind');
  let points: Simulation['points'] = null;
  if (input.points) {
    const matches = evaluate(input.points.rules, a);
    const base = matches.reduce((s, m) => s + m.amount, 0);
    const ladder = input.points.ladder;
    let tier = input.tier;
    if (tier !== null && (!ladder || !ladder.tiers.some((t) => t.key === tier))) { notes.push('tier_unknown'); tier = null; }
    if (tier !== null && ladder && !ladder.benefits?.boost) notes.push('boost_off');
    const boost = ladder ? boostFor(ladder, tier, base) : 0;
    points = { matches, base, boost, total: base + boost };
  }
  const stamps = input.stamps ? (() => { const matches = evaluate(input.stamps!.rules, a); return { matches, total: matches.reduce((s, m) => s + m.amount, 0) }; })() : null;
  return { points, stamps, notes };
}
