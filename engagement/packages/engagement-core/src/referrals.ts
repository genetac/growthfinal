// Referrals. A referral pays out only after the referred person does the
// qualifying thing (by default a first paid activity), once per side.

import type { Id, Iso } from './types.ts';
import type { ActivityKind } from './rules.ts';

/** reversed: the qualifying activity was refunded and both payouts were taken back. cancelled: staff stopped an unpaid referral. */
export type ReferralState = 'issued' | 'joined' | 'qualified' | 'rewarded' | 'blocked' | 'lapsed' | 'reversed' | 'cancelled';

export interface Referral {
  id: Id;
  programId: Id;
  code: string;
  referrerAccountId: Id;
  referrerContactId: Id;
  refereeContactId: Id | null;
  state: ReferralState;
  flags: string[];
  issuedAt: Iso;
  qualifiedBy: { kind: ActivityKind; activityId: string } | null;
  lapsesAt: Iso | null;
}

export interface ReferralPolicy {
  qualifyingKind: ActivityKind;
  minAmountMinor: number;
  referrerAward: number;
  refereeAward: number;
  lapseDays: number | null;
  /** Fraud flags a blocked referral may be released from, after approval. Self-referral can never be released. Absent = none. */
  releasable?: string[];
}

/** Flags staff may ever release; self-referral and a person referred twice never qualify. */
export const RELEASABLE_FLAGS = ['same_email', 'same_phone', 'same_household', 'existing_customer'] as const;

/** Can this blocked referral be released under the policy? */
export function releaseCheck(flags: string[], policy: Pick<ReferralPolicy, 'releasable'>): 'ok' | 'never_releasable' | 'not_allowed_by_policy' {
  if (flags.includes('self_referral') || flags.includes('already_referred')) return 'never_releasable';
  const allowed = new Set((policy.releasable ?? []).filter((f) => (RELEASABLE_FLAGS as readonly string[]).includes(f)));
  return flags.every((f) => allowed.has(f)) ? 'ok' : 'not_allowed_by_policy';
}

export interface Person { contactId: Id; email?: string | null; phone?: string | null; householdKey?: string | null }

export const normEmail = (e?: string | null) => {
  if (!e) return null;
  const [local, domain] = e.trim().toLowerCase().split('@');
  if (!domain) return null;
  const base = local.split('+')[0];
  return `${domain === 'gmail.com' || domain === 'googlemail.com' ? base.replaceAll('.', '') : base}@${domain}`;
};
export const normPhone = (p?: string | null) => (p ? p.replace(/\D/g, '').replace(/^00/, '') || null : null);

/** Reasons to stop a referral before it can pay. Empty list = clean. */
export function fraudSignals(referrer: Person, referee: Person, alreadyReferred: boolean): string[] {
  const flags: string[] = [];
  if (referrer.contactId === referee.contactId) flags.push('self_referral');
  const e1 = normEmail(referrer.email), e2 = normEmail(referee.email);
  if (e1 && e2 && e1 === e2) flags.push('same_email');
  const p1 = normPhone(referrer.phone), p2 = normPhone(referee.phone);
  if (p1 && p2 && p1 === p2) flags.push('same_phone');
  if (referrer.householdKey && referrer.householdKey === referee.householdKey) flags.push('same_household');
  if (alreadyReferred) flags.push('already_referred');
  return flags;
}

export function join(r: Referral, referee: Person, referrer: Person, alreadyReferred: boolean, now: Iso): Referral {
  if (r.state !== 'issued') throw new Error(`referral ${r.id} is ${r.state}`);
  if (r.lapsesAt && Date.parse(now) >= Date.parse(r.lapsesAt)) return { ...r, state: 'lapsed' };
  const flags = fraudSignals(referrer, referee, alreadyReferred);
  return { ...r, refereeContactId: referee.contactId, flags, state: flags.length ? 'blocked' : 'joined' };
}

export function qualify(r: Referral, activity: { id: string; kind: ActivityKind; contactId: Id; amountMinor?: number }, p: ReferralPolicy): Referral {
  if (r.state !== 'joined') return r;
  if (activity.contactId !== r.refereeContactId || activity.kind !== p.qualifyingKind) return r;
  if ((activity.amountMinor ?? 0) < p.minAmountMinor) return r;
  return { ...r, state: 'qualified', qualifiedBy: { kind: activity.kind, activityId: activity.id } };
}

/** Ledger keys for the two payouts. Using them guarantees one payout per side. */
export const payoutKeys = (r: Referral) => ({ referrer: `referral:${r.id}:referrer`, referee: `referral:${r.id}:referee` });

export function referralCode(seed: string, random: () => number = Math.random): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const head = seed.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3).padEnd(3, 'X');
  let tail = '';
  for (let i = 0; i < 5; i++) tail += alphabet[Math.floor(random() * alphabet.length)];
  return `${head}${tail}`;
}

/** Codes members type or share: letters and digits only, case does not matter. */
export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
