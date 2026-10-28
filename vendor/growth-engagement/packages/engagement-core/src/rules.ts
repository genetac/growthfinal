// Earning rules: a small, closed condition language. Rules are data, never code.
// One activity can match several rules; each match awards once, keyed by the
// activity and the rule id (not the rule version, so editing a rule and
// replaying an old activity can never award twice).

import { rateAward } from './units.ts';
import type { Iso } from './types.ts';

/** Activity kinds every business type can map onto. */
export const ACTIVITY_KINDS = ['purchase', 'booking', 'visit', 'job', 'membership', 'referral', 'review', 'custom'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export interface Activity {
  /** Stable id from the source system (order id, booking id, check-in id...). */
  id: string;
  kind: ActivityKind;
  /** Where it came from, e.g. "orders", "bookings", "checkins". Part of the award key. */
  source: string;
  at: Iso;
  /** Server-side amount in minor units, when the activity has one. Never taken from a browser. */
  amountMinor?: number;
  /**
   * Amount that may earn, in minor units: the order total minus alcohol, tobacco,
   * tips, delivery fees, deposits and gift-card sales. The kit computes it on the
   * server. Required for purchases; a purchase without it earns nothing.
   */
  eligibleAmountMinor?: number;
  currency?: string;
  channel?: string;
  locationId?: string;
  tags?: string[];
  itemCount?: number;
}

export type Field = 'amountMinor' | 'eligibleAmountMinor' | 'currency' | 'channel' | 'locationId' | 'tags' | 'itemCount' | 'weekday' | 'hour';
export type Condition =
  | { field: Field; is: 'equal'; value: string | number }
  | { field: Field; is: 'not_equal'; value: string | number }
  | { field: Field; is: 'one_of'; value: (string | number)[] }
  | { field: Field; is: 'at_least'; value: number }
  | { field: Field; is: 'at_most'; value: number }
  | { field: 'tags'; is: 'has'; value: string }
  /** True when the activity carries none of the listed tags (for example "restricted"). */
  | { field: 'tags'; is: 'lacks'; value: string };

export type Award =
  | { type: 'fixed'; amount: number }
  /** amount per `perMinor` of spend, rounded down. 1 per 100 = one point per euro. */
  | { type: 'rate'; amount: number; perMinor: number };

export interface EarnRule {
  id: string;
  version: number;
  status: 'draft' | 'active' | 'paused' | 'retired';
  kind: ActivityKind;
  when: Condition[];
  award: Award;
  /** Upper bound for one activity. */
  maxPerActivity?: number;
  activeFrom?: Iso;
  activeUntil?: Iso;
}

export interface Match { ruleId: string; ruleVersion: number; amount: number; key: string }

function read(a: Activity, f: Field): unknown {
  if (f === 'weekday') return new Date(a.at).getUTCDay();
  if (f === 'hour') return new Date(a.at).getUTCHours();
  return a[f as keyof Activity];
}

export function conditionHolds(a: Activity, c: Condition): boolean {
  const x = read(a, c.field);
  switch (c.is) {
    case 'equal': return x === c.value;
    case 'not_equal': return x !== c.value;
    case 'one_of': return c.value.includes(x as string | number);
    case 'at_least': return typeof x === 'number' && x >= c.value;
    case 'at_most': return typeof x === 'number' && x <= c.value;
    case 'has': return Array.isArray(x) && x.includes(c.value);
    case 'lacks': return !Array.isArray(x) || !x.includes(c.value);
  }
}

export const awardKey = (a: Activity, ruleId: string) => `earn:${a.source}:${a.id}:${ruleId}`;

/** Problems that make an activity unusable for earning. Empty = fine. */
export function validateActivity(a: Activity): string[] {
  const e: string[] = [];
  const whole = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
  if (a.amountMinor !== undefined && !whole(a.amountMinor)) e.push('amountMinor: whole number ≥ 0');
  if (a.eligibleAmountMinor !== undefined && !whole(a.eligibleAmountMinor)) e.push('eligibleAmountMinor: whole number ≥ 0');
  if (a.kind === 'purchase' && a.eligibleAmountMinor === undefined) e.push('eligibleAmountMinor: required for purchases');
  if (a.amountMinor !== undefined && a.eligibleAmountMinor !== undefined && a.eligibleAmountMinor > a.amountMinor) e.push('eligibleAmountMinor: cannot exceed amountMinor');
  return e;
}

/** The amount a rate rule works on. Purchases use only the eligible part. */
export const earningBase = (a: Activity): number => (a.kind === 'purchase' ? (a.eligibleAmountMinor ?? 0) : (a.eligibleAmountMinor ?? a.amountMinor ?? 0));

/** Every active rule this activity satisfies, with the value it earns. Zero-value matches are dropped. */
export function evaluate(rules: EarnRule[], a: Activity): Match[] {
  const at = Date.parse(a.at);
  const out: Match[] = [];
  if (validateActivity(a).length > 0) return out;
  for (const r of rules) {
    if (r.status !== 'active' || r.kind !== a.kind) continue;
    if (r.activeFrom && at < Date.parse(r.activeFrom)) continue;
    if (r.activeUntil && at >= Date.parse(r.activeUntil)) continue;
    if (!r.when.every((c) => conditionHolds(a, c))) continue;
    let amount = r.award.type === 'fixed' ? r.award.amount : rateAward(earningBase(a), r.award.amount, r.award.perMinor);
    if (r.maxPerActivity !== undefined) amount = Math.min(amount, r.maxPerActivity);
    if (amount > 0) out.push({ ruleId: r.id, ruleVersion: r.version, amount, key: awardKey(a, r.id) });
  }
  return out;
}
