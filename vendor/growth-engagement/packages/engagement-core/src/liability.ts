// Outstanding value for the client's accountant (H3). Read-only; the engine does
// not book anything. Points have no cash value, so the "estimated value" is the
// client's own estimate of what one unit costs them to honour, supplied by them.

import type { Account, Iso, Lot } from './types.ts';

export interface LiabilityReport {
  programId: string;
  at: Iso;
  accounts: number;
  /** Spendable plus held value on active and suspended accounts. */
  outstanding: number;
  held: number;
  debt: number;
  /** Outstanding value by when it lapses. */
  expiry: { within30Days: number; within90Days: number; later: number; never: number };
  /** outstanding × the client's cost estimate per unit, in minor units; null when no estimate was given. */
  estimatedCostMinor: number | null;
}

export function liabilityReport(input: { programId: string; now: Iso; accounts: Account[]; lots: Lot[]; costPerUnitMinor?: number }): LiabilityReport {
  const live = new Set(input.accounts.filter((a) => a.status !== 'closed').map((a) => a.id));
  const now = Date.parse(input.now);
  const day = 86_400_000;
  const expiry = { within30Days: 0, within90Days: 0, later: 0, never: 0 };
  let outstanding = 0;
  for (const l of input.lots) {
    if (!live.has(l.accountId) || l.state !== 'open' || l.remaining <= 0) continue;
    outstanding += l.remaining;
    if (l.expiresAt === null) expiry.never += l.remaining;
    else {
      const left = Date.parse(l.expiresAt) - now;
      if (left <= 30 * day) expiry.within30Days += l.remaining;
      else if (left <= 90 * day) expiry.within90Days += l.remaining;
      else expiry.later += l.remaining;
    }
  }
  const mine = input.accounts.filter((a) => live.has(a.id));
  return {
    programId: input.programId, at: input.now, accounts: mine.length, outstanding,
    held: mine.reduce((s, a) => s + a.held, 0), debt: mine.reduce((s, a) => s + a.debt, 0), expiry,
    estimatedCostMinor: input.costPerUnitMinor === undefined ? null : outstanding * input.costPerUnitMinor,
  };
}
