// Tier ladders. Evaluation is a pure function of a dated snapshot, so the same
// inputs always give the same tier. Moving up takes effect at once; moving
// down follows the program's policy.

import type { Iso } from './types.ts';
import { addMonths } from './retention.ts';

export type TierBasis = 'value_earned' | 'spend_minor' | 'visits';

export interface Tier {
  key: string; name: string; rank: number; threshold: number;
  /** Extra points on what an activity earns while the member holds this tier, in percent (0-100). Used when benefits.boost is on. */
  boostPct?: number;
  /** One-time thank-you when the member first reaches this tier (points). Used when benefits.thankYou is on. */
  thankYou?: number;
}

/** The three tier benefits, each switched on separately (decision D3). */
export interface TierBenefits { boost: boolean; tierRewards: boolean; thankYou: boolean }
export const NO_BENEFITS: TierBenefits = { boost: false, tierRewards: false, thankYou: false };

export interface Ladder {
  basis: TierBasis;
  /** Count only activity in the last N days; null = since joining. */
  windowDays: number | null;
  /** immediate: drop as soon as the member falls below. period_end: keep until the current period closes. */
  downgrade: 'immediate' | 'period_end';
  periodMonths: number;
  tiers: Tier[];
  /** Absent = no benefits (tiers are a status only). */
  benefits?: TierBenefits;
}

export interface Snapshot { valueEarned: number; spendMinor: number; visits: number; at: Iso }

export interface TierResult {
  tier: string | null;
  change: 'up' | 'down' | 'none';
  /** When a downgrade takes effect; equal to snapshot time for upgrades and immediate downgrades. */
  effectiveAt: Iso;
  /** Points/spend/visits still needed for the next tier, if there is one. */
  toNext: { tier: string; missing: number } | null;
}

export function validateLadder(l: Ladder): string[] {
  const errs: string[] = [];
  const ranks = new Set<number>(), keys = new Set<string>();
  const sorted = [...l.tiers].sort((a, b) => a.rank - b.rank);
  sorted.forEach((t, i) => {
    if (ranks.has(t.rank)) errs.push(`duplicate rank ${t.rank}`);
    if (keys.has(t.key)) errs.push(`duplicate key ${t.key}`);
    ranks.add(t.rank); keys.add(t.key);
    if (!Number.isSafeInteger(t.threshold) || t.threshold < 0) errs.push(`tier ${t.key} threshold must be a whole number`);
    if (i > 0 && t.threshold <= sorted[i - 1].threshold) errs.push(`tier ${t.key} must need more than ${sorted[i - 1].key}`);
    if (t.boostPct !== undefined && (!Number.isInteger(t.boostPct) || t.boostPct < 0 || t.boostPct > 100)) errs.push(`tier ${t.key} boostPct must be 0-100`);
    if (t.thankYou !== undefined && (!Number.isInteger(t.thankYou) || t.thankYou < 0 || t.thankYou > 100_000)) errs.push(`tier ${t.key} thankYou must be 0-100000`);
  });
  if (l.tiers.length > 8) errs.push('at most 8 tiers');
  if (l.periodMonths < 1 || l.periodMonths > 24) errs.push('periodMonths must be 1-24');
  return errs;
}

const measure = (b: TierBasis, s: Snapshot) => (b === 'value_earned' ? s.valueEarned : b === 'spend_minor' ? s.spendMinor : s.visits);

export function qualifyingTier(l: Ladder, s: Snapshot): Tier | null {
  const m = measure(l.basis, s);
  return [...l.tiers].sort((a, b) => b.rank - a.rank).find((t) => m >= t.threshold) ?? null;
}

export function evaluateTier(l: Ladder, s: Snapshot, current: string | null, periodEndsAt: Iso | null): TierResult {
  const q = qualifyingTier(l, s);
  const rank = (k: string | null) => (k === null ? -1 : l.tiers.find((t) => t.key === k)?.rank ?? -1);
  const m = measure(l.basis, s);
  const next = [...l.tiers].sort((a, b) => a.rank - b.rank).find((t) => t.threshold > m) ?? null;
  const toNext = next ? { tier: next.key, missing: next.threshold - m } : null;
  const target = q?.key ?? null;
  if (rank(target) > rank(current)) return { tier: target, change: 'up', effectiveAt: s.at, toNext };
  if (rank(target) < rank(current)) {
    const later = l.downgrade === 'period_end' && periodEndsAt && Date.parse(periodEndsAt) > Date.parse(s.at);
    return { tier: target, change: 'down', effectiveAt: later ? periodEndsAt! : s.at, toNext };
  }
  return { tier: current, change: 'none', effectiveAt: s.at, toNext };
}

/**
 * The end of the tier period that contains `now`. Periods start when the member joined and last
 * `months` months each, always counted from the start so month ends do not drift.
 */
export function currentPeriodEnd(start: Iso, months: number, now: Iso): Iso {
  let k = 1;
  while (k < 1200 && Date.parse(addMonths(start, k * months)) <= Date.parse(now)) k++;
  return addMonths(start, k * months);
}

/** Clients sell up to 4 tiers (unit VALUE-TIERS-3); the engine itself allows 8. */
export const KIT_MAX_TIERS = 4;

/**
 * The tier that counts now: the earned tier, raised (never lowered) by an approved staff override that has not ended.
 * Override and earned keys are compared by rank in the ladder; an override for a tier no longer in the ladder is ignored.
 */
export function effectiveTier(l: Ladder, earned: string | null, override: { tier: string; until: Iso } | null, now: Iso): { tier: string | null; byOverride: boolean } {
  const rank = (k: string | null) => (k === null ? -1 : l.tiers.find((t) => t.key === k)?.rank ?? -1);
  if (override && Date.parse(override.until) > Date.parse(now) && rank(override.tier) > rank(earned)) return { tier: override.tier, byOverride: true };
  return { tier: rank(earned) >= 0 ? earned : null, byOverride: false };
}

/** Extra points for an activity: floor(base × boost% ÷ 100) for the tier held when it is recorded; 0 when the benefit is off. */
export function boostFor(l: Ladder, tier: string | null, base: number): number {
  if (!l.benefits?.boost || tier === null || base <= 0) return 0;
  const pct = l.tiers.find((t) => t.key === tier)?.boostPct ?? 0;
  return Math.floor((base * pct) / 100);
}

/** Thank-you points owed when a member reaches tiers (every tier passed on the way up, by rank), when the benefit is on. */
export function thankYousFor(l: Ladder, from: string | null, to: string | null): { tier: string; amount: number }[] {
  if (!l.benefits?.thankYou || to === null) return [];
  const rank = (k: string | null) => (k === null ? -1 : l.tiers.find((t) => t.key === k)?.rank ?? -1);
  return [...l.tiers].sort((a, b) => a.rank - b.rank).filter((t) => t.rank > rank(from) && t.rank <= rank(to) && (t.thankYou ?? 0) > 0).map((t) => ({ tier: t.key, amount: t.thankYou! }));
}
