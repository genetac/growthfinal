// Consent records (H4, E3). Append-only: a withdrawal is a new row, never an edit.
// The latest row for a purpose decides, and it is checked when something is sent.

import type { Iso } from './types.ts';

export const CONSENT_PURPOSES = ['loyalty', 'push', 'marketing_email'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
export type ConsentState = 'granted' | 'withdrawn';

export interface ConsentRecord {
  contactId: string;
  purpose: ConsentPurpose;
  state: ConsentState;
  /** Version of the notice or terms text the person saw. */
  version: string;
  /** Where it was given: "enrolment", "checkout", "member-page", "staff", "merge"… */
  source: string;
  at: Iso;
}

/** The record that decides, per purpose. Later `at` wins; for the same instant a withdrawal wins. */
export function currentConsent(records: ConsentRecord[]): Partial<Record<ConsentPurpose, ConsentRecord>> {
  const out: Partial<Record<ConsentPurpose, ConsentRecord>> = {};
  for (const r of records) {
    const cur = out[r.purpose];
    if (!cur || r.at > cur.at || (r.at === cur.at && r.state === 'withdrawn' && cur.state === 'granted')) out[r.purpose] = r;
  }
  return out;
}

export const isGranted = (records: ConsentRecord[], purpose: ConsentPurpose) => currentConsent(records)[purpose]?.state === 'granted';

/** On merging two people the most careful reading wins: any withdrawal withdraws; otherwise any grant grants. */
export function mergeConsent(a: ConsentRecord[], b: ConsentRecord[]): Partial<Record<ConsentPurpose, ConsentState>> {
  const ca = currentConsent(a), cb = currentConsent(b);
  const out: Partial<Record<ConsentPurpose, ConsentState>> = {};
  for (const p of CONSENT_PURPOSES) {
    const states = [ca[p]?.state, cb[p]?.state].filter(Boolean) as ConsentState[];
    if (states.length === 0) continue;
    out[p] = states.includes('withdrawn') ? 'withdrawn' : 'granted';
  }
  return out;
}
