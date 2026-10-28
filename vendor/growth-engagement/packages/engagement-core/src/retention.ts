// Retention (H4). Ledger amounts are kept for the life of the program; the link
// between an account and a person is not. This file decides who is due; adapters
// do the writing (forfeit, then replace the subject id with a random token).

import type { AccountStatus, Iso } from './types.ts';

export const RETENTION = { reminderMonths: 18, closeMonths: 24 } as const;

export interface RetentionCandidate {
  accountId: string;
  status: AccountStatus;
  /** Last activity, or the enrolment date for an account that never earned. */
  referenceAt: Iso | null;
  /** Consent to be contacted about the program (needed for the 18-month reminder). */
  consented: boolean;
  pseudonymized: boolean;
  remindedAt: Iso | null;
}

export type RetentionAction = { accountId: string; action: 'remind' } | { accountId: string; action: 'close_and_pseudonymize' };

export function addMonths(iso: Iso, months: number): Iso {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

/** Who is due at `now`. Pure: calling it twice returns the same plan. */
export function retentionPlan(candidates: RetentionCandidate[], now: Iso): RetentionAction[] {
  const out: RetentionAction[] = [];
  for (const c of candidates) {
    if (c.pseudonymized || c.referenceAt === null) continue;
    const closeAt = addMonths(c.referenceAt, RETENTION.closeMonths);
    if (Date.parse(now) >= Date.parse(closeAt)) { out.push({ accountId: c.accountId, action: 'close_and_pseudonymize' }); continue; }
    if (c.status !== 'active' || !c.consented || c.remindedAt) continue;
    if (Date.parse(now) >= Date.parse(addMonths(c.referenceAt, RETENTION.reminderMonths))) out.push({ accountId: c.accountId, action: 'remind' });
  }
  return out;
}

/** Random replacement for a subject id. It must not be derivable from the original. */
export function pseudonymToken(random: () => string): string {
  return `erased:${random()}`;
}
