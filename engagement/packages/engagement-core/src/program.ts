// Program configuration: what a business switches on, expressed as validated
// data. Blueprints for each business type are just pre-filled configurations.

import { ACTIVITY_KINDS, type ActivityKind, type EarnRule } from './rules.ts';
import { DEFAULT_APPROVALS, type ApprovalSettings } from './approvals.ts';
import { validateLadder, type Ladder } from './tiers.ts';
import type { ReferralPolicy } from './referrals.ts';
import type { ExpiryPolicy, ProgramPolicy, ShortfallPolicy, ValueUnit } from './types.ts';
import { rateAward, rateFromDecimal } from './units.ts';

export interface RewardSeed {
  key: string; name: string; cost: number; stock: number | null; perMemberLimit: number | null;
  fulfilment: 'counter' | 'code' | 'shipping' | 'experience' | 'donation'; approvalAbove: number | null;
  /** Alcohol, tobacco and similar. Never allowed as a reward (H6). */
  restricted?: boolean;
  /** Anything redeemable for money. Never allowed (H3). */
  cashValue?: boolean;
  /** Random prizes, draws, spin-to-win. Never allowed (H6). */
  luckBased?: boolean;
}

/** Fixed member terms: points are not money. */
export interface ProgramTerms { cashValue: false; transferable: false; redeemableAt: 'issuer'; forfeitOnErasure: true }
export const FIXED_TERMS: ProgramTerms = { cashValue: false, transferable: false, redeemableAt: 'issuer', forfeitOnErasure: true };

/** Written confirmation from the client's own adviser, required before a health program can be active. */
export interface RegulatedConfirmation { confirmedBy: string; role: string; at: string; scope: string }

export interface Enrolment {
  consentRequired: boolean;
  termsVersion: string | null;
  /** Members are adults. Enrolment asks for a recorded confirmation. */
  adultConfirmationRequired: boolean;
  minimumAge: number;
  /** Child-facing businesses (classes, education): the parent or guardian is the member. */
  guardianIsMember: boolean;
}

export interface ProgramConfig {
  schema: 1;
  key: string;
  name: string;
  unit: ValueUnit;
  status: 'draft' | 'active';
  expiry: ExpiryPolicy;
  shortfall: ShortfallPolicy;
  holdMinutes: number;
  businessType: BusinessType;
  enrolment: Enrolment;
  approvals: ApprovalSettings;
  terms: ProgramTerms;
  /** Required for the health type before status can be active. */
  regulatedConfirmation: RegulatedConfirmation | null;
  rules: EarnRule[];
  ladder: Ladder | null;
  rewards: RewardSeed[];
  referral: ReferralPolicy | null;
}

/** Problems with one reward: price, and the things no reward may be (cash, alcohol and tobacco, a draw, a donation). */
export function validateRewardSeed(r: Pick<RewardSeed, 'key' | 'cost'> & Partial<RewardSeed>): { path: string; message: string }[] {
  const e: { path: string; message: string }[] = [];
  if (!KEY.test(r.key)) e.push({ path: 'key', message: 'invalid' });
  if (!Number.isSafeInteger(r.cost) || r.cost < 1) e.push({ path: 'cost', message: 'whole number ≥ 1' });
  if (r.fulfilment === 'donation') e.push({ path: 'fulfilment', message: 'donation is not allowed: points have no cash value' });
  if (r.cashValue) e.push({ path: 'cashValue', message: 'rewards cannot be redeemed for cash' });
  if (r.restricted) e.push({ path: 'restricted', message: 'alcohol, tobacco and other restricted products can never be rewards' });
  if (r.luckBased) e.push({ path: 'luckBased', message: 'random prizes and draws are not allowed' });
  return e;
}

export function validateApprovals(a: ApprovalSettings | undefined): string[] {
  const e: string[] = [];
  if (!a) return ['missing'];
  if (a.mode !== 'team' && a.mode !== 'solo') e.push('mode must be team or solo');
  if (!Number.isSafeInteger(a.adjustFreeUpTo) || a.adjustFreeUpTo < 0) e.push('adjustFreeUpTo must be a whole number ≥ 0');
  if (a.redemptionApprovalAbove !== null && (!Number.isSafeInteger(a.redemptionApprovalAbove) || a.redemptionApprovalAbove < 1)) e.push('redemptionApprovalAbove must be null or a whole number ≥ 1');
  if (!Number.isInteger(a.coolOffHours) || a.coolOffHours < 0 || a.coolOffHours > 168) e.push('coolOffHours must be 0-168');
  if (a.mode === 'solo' && a.coolOffHours < 1) e.push('solo mode needs a cool-off of at least 1 hour');
  return e;
}

/**
 * What a euro amount of spend is worth in this program's unit, from its first rate
 * rule (or, for fixed-award programs, an assumed average ticket of €10).
 */
export function spendEquivalent(c: Pick<ProgramConfig, 'rules'>, euroMinor: number, averageTicketMinor = 1000): number {
  const active = c.rules.filter((r) => r.status === 'active');
  const rate = active.find((r) => r.award.type === 'rate');
  if (rate && rate.award.type === 'rate') return rateAward(euroMinor, rate.award.amount, rate.award.perMinor);
  const fixed = active.find((r) => r.award.type === 'fixed');
  if (fixed && fixed.award.type === 'fixed') return Math.floor((euroMinor * fixed.award.amount) / averageTicketMinor);
  return 0;
}

/** H2: thresholds expressed in euros of spend, converted to the program's own unit. */
export function approvalsFromEuro(c: Pick<ProgramConfig, 'rules'>, opts: { mode?: ApprovalSettings['mode']; adjustEuro?: number; redemptionEuro?: number; coolOffHours?: number; averageTicketMinor?: number } = {}): ApprovalSettings {
  const mode = opts.mode ?? 'solo';
  const adj = spendEquivalent(c, (opts.adjustEuro ?? 20) * 100, opts.averageTicketMinor);
  const red = spendEquivalent(c, (opts.redemptionEuro ?? 100) * 100, opts.averageTicketMinor);
  return { mode, adjustFreeUpTo: adj, redemptionApprovalAbove: red > 0 ? red : null, coolOffHours: mode === 'solo' ? (opts.coolOffHours ?? DEFAULT_APPROVALS.coolOffHours) : (opts.coolOffHours ?? 0) };
}

/** A reward needs a second look above its own limit, or else the program-wide limit. */
export const rewardApprovalAbove = (c: Pick<ProgramConfig, 'approvals'>, r: Pick<RewardSeed, 'approvalAbove'>): number | null => r.approvalAbove ?? c.approvals.redemptionApprovalAbove;

export const policyOf = (c: ProgramConfig): ProgramPolicy => ({ unit: c.unit, expiry: c.expiry, shortfall: c.shortfall, holdMinutes: c.holdMinutes });

const LIMITS = { rules: 20, conditions: 8, rewards: 50, holdMinutes: [5, 10_080], expiryDays: [1, 1825] } as const;
const KEY = /^[a-z][a-z0-9_-]{1,47}$/;

/** Every problem with a configuration, as "path: message". Empty = valid. */
export function validateProgram(c: ProgramConfig): string[] {
  const e: string[] = [];
  const at = (p: string, m: string) => e.push(`${p}: ${m}`);
  if (c.schema !== 1) at('schema', 'must be 1');
  if (!KEY.test(c.key)) at('key', 'lowercase letters, digits, - or _');
  if (!c.name?.trim() || c.name.length > 80) at('name', '1-80 characters');
  if (!['points', 'stamps', 'credits'].includes(c.unit)) at('unit', 'points, stamps or credits');
  if (!['block', 'carry_debt'].includes(c.shortfall)) at('shortfall', 'block or carry_debt');
  if (!Number.isInteger(c.holdMinutes) || c.holdMinutes < LIMITS.holdMinutes[0] || c.holdMinutes > LIMITS.holdMinutes[1]) at('holdMinutes', `${LIMITS.holdMinutes[0]}-${LIMITS.holdMinutes[1]}`);
  if (c.expiry.mode !== 'never') {
    const d = (c.expiry as { days: number }).days;
    if (!Number.isInteger(d) || d < LIMITS.expiryDays[0] || d > LIMITS.expiryDays[1]) at('expiry.days', `${LIMITS.expiryDays[0]}-${LIMITS.expiryDays[1]}`);
  }
  if (!(BUSINESS_TYPES as readonly string[]).includes(c.businessType)) at('businessType', 'unknown business type');
  if (!c.enrolment || c.enrolment.adultConfirmationRequired !== true) at('enrolment.adultConfirmationRequired', 'must be true: members are adults');
  if (c.enrolment && (!Number.isInteger(c.enrolment.minimumAge) || c.enrolment.minimumAge < 18)) at('enrolment.minimumAge', 'at least 18');
  if (!c.terms || c.terms.cashValue !== false || c.terms.transferable !== false || c.terms.redeemableAt !== 'issuer' || c.terms.forfeitOnErasure !== true) at('terms', 'points have no cash value, cannot be transferred and are redeemed only with the issuing business');
  validateApprovals(c.approvals).forEach((m) => at('approvals', m));
  if (c.businessType === 'health' && c.status === 'active') {
    const r = c.regulatedConfirmation;
    if (!r || !r.confirmedBy?.trim() || !r.role?.trim() || !r.scope?.trim() || Number.isNaN(Date.parse(r.at))) at('regulatedConfirmation', 'a health program needs a recorded confirmation from the client\'s adviser (who, role, when, scope) before it can be active');
  }
  if (c.rules.length > LIMITS.rules) at('rules', `at most ${LIMITS.rules}`);
  const ids = new Set<string>();
  c.rules.forEach((r, i) => {
    const p = `rules[${i}]`;
    if (!KEY.test(r.id)) at(`${p}.id`, 'invalid');
    if (ids.has(r.id)) at(`${p}.id`, 'duplicate');
    ids.add(r.id);
    if (!(ACTIVITY_KINDS as readonly string[]).includes(r.kind)) at(`${p}.kind`, 'unknown activity kind');
    if (r.when.length > LIMITS.conditions) at(`${p}.when`, `at most ${LIMITS.conditions} conditions`);
    if (r.award.type === 'fixed' && (!Number.isSafeInteger(r.award.amount) || r.award.amount < 1 || r.award.amount > 1_000_000)) at(`${p}.award.amount`, '1-1000000');
    if (r.award.type === 'rate' && (!Number.isSafeInteger(r.award.amount) || r.award.amount < 1 || !Number.isSafeInteger(r.award.perMinor) || r.award.perMinor < 1)) at(`${p}.award`, 'rate needs whole amount and perMinor ≥ 1');
    if (r.kind === 'purchase' && r.award.type === 'fixed' && !r.when.some((w) => (w.field === 'eligibleAmountMinor' && w.is === 'at_least' && w.value >= 1) || (w.field === 'tags' && w.is === 'lacks' && w.value === 'restricted'))) at(`${p}.when`, 'a fixed purchase award needs an eligibleAmountMinor ≥ 1 (or tags lacks restricted) condition so alcohol-only orders earn nothing');
    if (r.maxPerActivity !== undefined && (!Number.isSafeInteger(r.maxPerActivity) || r.maxPerActivity < 1)) at(`${p}.maxPerActivity`, 'whole number ≥ 1');
  });
  if (c.ladder) for (const m of validateLadder(c.ladder)) at('ladder', m);
  if (c.rewards.length > LIMITS.rewards) at('rewards', `at most ${LIMITS.rewards}`);
  const rk = new Set<string>();
  c.rewards.forEach((r, i) => {
    if (rk.has(r.key)) at(`rewards[${i}].key`, 'duplicate');
    rk.add(r.key);
    for (const m of validateRewardSeed(r)) at(`rewards[${i}].${m.path}`, m.message);
  });
  if (c.referral) {
    if (c.referral.referrerAward < 0 || c.referral.refereeAward < 0) at('referral', 'awards cannot be negative');
    if (c.referral.referrerAward + c.referral.refereeAward === 0) at('referral', 'at least one side must receive something');
  }
  return e;
}

// ---------------------------------------------------------------------------
// Blueprints per business type. Values carried over from Growth OS's own
// engagement presets (client-runtime-adapters/overlays/node/src/lib/engagement.ts).

export const BUSINESS_TYPES = ['restaurant', 'beauty', 'fitness', 'retail', 'services', 'trades', 'health', 'accommodation', 'education', 'events', 'nonprofit', 'general'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

type Seed = { per?: number; flat?: number; stamps?: number };
interface TypeSeed { earn: Partial<Record<ActivityKind, Seed>>; stampGoal: number; segments: { regularCount: number; atRiskDays: number; lapsedDays: number }; switchedOff?: boolean }

const S = (per = 0, flat = 0, stamps = 0): Seed => ({ per, flat, stamps });
const TYPES: Record<BusinessType, TypeSeed> = {
  restaurant: { earn: { purchase: S(1, 0, 1) }, stampGoal: 8, segments: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 } },
  beauty: { earn: { booking: S(0, 10, 1), purchase: S(1), referral: S(0, 50) }, stampGoal: 6, segments: { regularCount: 4, atRiskDays: 45, lapsedDays: 90 } },
  fitness: { earn: { visit: S(0, 2, 1), membership: S(0, 50), referral: S(0, 100) }, stampGoal: 10, segments: { regularCount: 12, atRiskDays: 10, lapsedDays: 30 } },
  retail: { earn: { purchase: S(1, 0, 1), referral: S(0, 50) }, stampGoal: 10, segments: { regularCount: 4, atRiskDays: 45, lapsedDays: 120 } },
  services: { earn: { job: S(1, 0, 1), booking: S(0, 5), referral: S(0, 100) }, stampGoal: 5, segments: { regularCount: 3, atRiskDays: 120, lapsedDays: 365 } },
  trades: { earn: { job: S(1), referral: S(0, 200) }, stampGoal: 5, segments: { regularCount: 2, atRiskDays: 180, lapsedDays: 540 } },
  health: { earn: {}, stampGoal: 5, segments: { regularCount: 3, atRiskDays: 180, lapsedDays: 365 }, switchedOff: true },
  accommodation: { earn: { booking: S(1, 0, 1), referral: S(0, 100) }, stampGoal: 5, segments: { regularCount: 3, atRiskDays: 180, lapsedDays: 365 } },
  education: { earn: { booking: S(0, 5, 1), membership: S(0, 50), referral: S(0, 100) }, stampGoal: 10, segments: { regularCount: 8, atRiskDays: 21, lapsedDays: 60 } },
  events: { earn: { purchase: S(1), booking: S(0, 10, 1), referral: S(0, 50) }, stampGoal: 5, segments: { regularCount: 3, atRiskDays: 90, lapsedDays: 365 } },
  nonprofit: { earn: { visit: S(0, 0, 1), membership: S(0, 0, 1) }, stampGoal: 10, segments: { regularCount: 4, atRiskDays: 90, lapsedDays: 365 } },
  general: { earn: { purchase: S(1, 0, 1), referral: S(0, 50) }, stampGoal: 8, segments: { regularCount: 4, atRiskDays: 60, lapsedDays: 180 } },
};

export interface Blueprint {
  schema: 1;
  businessType: BusinessType;
  programs: ProgramConfig[];
  segments: TypeSeed['segments'];
  notes: string[];
}

/** Business types where the parent or guardian is the member. */
const CHILD_FACING: readonly BusinessType[] = ['education'];

const base = (type: BusinessType, key: string, name: string, unit: ValueUnit, status: ProgramConfig['status']): ProgramConfig => ({
  schema: 1, key, name, unit, status, businessType: type, expiry: { mode: 'never' }, shortfall: 'block', holdMinutes: 30,
  enrolment: { consentRequired: true, termsVersion: null, adultConfirmationRequired: true, minimumAge: 18, guardianIsMember: CHILD_FACING.includes(type) },
  approvals: { ...DEFAULT_APPROVALS }, terms: { ...FIXED_TERMS }, regulatedConfirmation: null,
  rules: [], ladder: null, rewards: [], referral: null,
});

/** Financial services, gambling and weapons have no blueprint: general type, programs off, an operator must review. */
export const NO_BLUEPRINT_SECTORS = ['financial', 'gambling', 'weapons'] as const;
export function blueprintForSector(sector: string): Blueprint {
  if (!(NO_BLUEPRINT_SECTORS as readonly string[]).includes(sector)) throw new Error(`unknown sector ${sector}`);
  return { schema: 1, businessType: 'general', programs: [], segments: TYPES.general.segments, notes: [`Sector "${sector}" has no blueprint: programs stay off until a Growth OS operator reviews the business.`] };
}

export function blueprintFor(type: BusinessType, opts: { mode?: ApprovalSettings['mode'] } = {}): Blueprint {
  const t = TYPES[type];
  const points = base(type, 'points', 'Points', 'points', t.switchedOff ? 'draft' : 'active');
  const stamps = base(type, 'stamps', 'Stamp card', 'stamps', t.switchedOff ? 'draft' : 'active');
  let primary: ActivityKind | null = null;
  for (const kind of ACTIVITY_KINDS) {
    const s = t.earn[kind];
    if (!s) continue;
    if (kind === 'referral') {
      points.referral = { qualifyingKind: (primary ?? 'purchase'), minAmountMinor: 0, referrerAward: s.flat ?? 0, refereeAward: 0, lapseDays: 90 };
      continue;
    }
    primary ??= kind;
    if (s.per) {
      const r = rateFromDecimal(s.per);
      points.rules.push({ id: `${kind}-spend`, version: 1, status: 'active', kind, when: [], award: { type: 'rate', amount: r.points, perMinor: r.perMinor }, maxPerActivity: 100_000 });
    }
    const when: EarnRule['when'] = kind === 'purchase' ? [{ field: 'eligibleAmountMinor', is: 'at_least', value: 1 }] : [];
    if (s.flat) points.rules.push({ id: `${kind}-flat`, version: 1, status: 'active', kind, when: structuredClone(when), award: { type: 'fixed', amount: s.flat } });
    if (s.stamps) stamps.rules.push({ id: `${kind}-stamp`, version: 1, status: 'active', kind, when: structuredClone(when), award: { type: 'fixed', amount: s.stamps } });
  }
  if (stamps.rules.length) stamps.rewards.push({ key: 'full-card', name: 'Full stamp card', cost: t.stampGoal, stock: null, perMemberLimit: null, fulfilment: 'counter', approvalAbove: null });
  const programs = [points, stamps].filter((p) => p.rules.length > 0 || p.referral !== null);
  for (const p of programs) p.approvals = approvalsFromEuro(p, { mode: opts.mode });
  const notes = t.switchedOff ? ['Incentives can be regulated in this sector; programs start as drafts and need a recorded adviser confirmation before they can be switched on.'] : [];
  if (type === 'restaurant' || type === 'events') notes.push('Alcohol and tobacco never earn and are never rewards: the kit must send eligibleAmountMinor.');
  return { schema: 1, businessType: type, programs, segments: t.segments, notes };
}
