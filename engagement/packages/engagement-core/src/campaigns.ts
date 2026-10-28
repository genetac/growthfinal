// Marketing e-mail campaigns (KIT-CRM-2). Pure decisions; the kits store campaigns, sends and suppressions and send the mail.
//
// Rules:
// - A person is mailed only if, at the moment of sending, their latest `marketing_email` consent is a grant and
//   no suppression of their address is newer than that grant. A list built earlier proves nothing.
// - Every message carries a signed one-click unsubscribe link; using it withdraws consent and suppresses the address.
// - Suppressions are kept by a hash of the normalised address, so they survive erasure and merges.
// - A campaign is checked in a dry run, then approved (another person in team mode; the owner in solo mode; the
//   owner for the first campaign a business ever sends), then sent in limited batches.

import { currentConsent, type ConsentRecord } from './consent.ts';
import type { Recency } from './segments.ts';
import { b64url, fromB64url, sha256Hex } from './config-envelope.ts';

export const CAMPAIGN_LIMITS = { subject: [3, 120], body: [10, 5000], perRun: [1, 500], perDay: [1, 5000] } as const;
export const CAMPAIGN_AUDIENCES = ['all', 'active', 'at_risk', 'lapsed'] as const;
export type CampaignAudience = (typeof CAMPAIGN_AUDIENCES)[number];
export type CampaignState = 'draft' | 'approved' | 'sending' | 'sent' | 'cancelled';

export interface Campaign {
  id: string; subject: string; body: string; audience: CampaignAudience; state: CampaignState;
  createdBy: string; createdAt: string; dryRunAt: string | null; dryRunCount: number | null;
  approvedBy: string | null; approvedAt: string | null;
}

export function validateCampaign(c: { subject: unknown; body: unknown; audience: unknown }): string[] {
  const out: string[] = [];
  const s = typeof c.subject === 'string' ? c.subject.trim() : '';
  const b = typeof c.body === 'string' ? c.body.trim() : '';
  if (s.length < CAMPAIGN_LIMITS.subject[0] || s.length > CAMPAIGN_LIMITS.subject[1]) out.push(`subject: ${CAMPAIGN_LIMITS.subject[0]}–${CAMPAIGN_LIMITS.subject[1]} characters`);
  if (/[\r\n]/.test(typeof c.subject === 'string' ? c.subject : '')) out.push('subject: one line only');
  if (b.length < CAMPAIGN_LIMITS.body[0] || b.length > CAMPAIGN_LIMITS.body[1]) out.push(`body: ${CAMPAIGN_LIMITS.body[0]}–${CAMPAIGN_LIMITS.body[1]} characters`);
  if (!(CAMPAIGN_AUDIENCES as readonly unknown[]).includes(c.audience)) out.push(`audience: one of ${CAMPAIGN_AUDIENCES.join(', ')}`);
  return out;
}

export interface Suppression { emailHash: string; at: string; reason: string }

/** Lower-case, trimmed address; the hash is what suppressions are kept by. */
export const emailHash = (emailNorm: string) => sha256Hex('marketing_email:' + emailNorm.trim().toLowerCase());

/** Suppressed unless a grant was given after the latest suppression (a person may sign up again later). */
export function isSuppressed(suppressionAt: string | null, grantAt: string | null): boolean {
  if (!suppressionAt) return false;
  return !grantAt || Date.parse(grantAt) <= Date.parse(suppressionAt);
}

export interface AudienceRow {
  contactId: string; emailNorm: string | null; emailHash: string | null; consents: ConsentRecord[];
  suppressedAt: string | null; recency: Recency | null; pseudonymized: boolean; merged: boolean;
}
export type Exclusion = 'no_email' | 'no_consent' | 'withdrawn' | 'suppressed' | 'erased' | 'merged' | 'outside_audience' | 'already_sent';

/** Who may be mailed now, and why everyone else is not. `sent` holds contacts this campaign already reached. */
export function campaignAudience(rows: AudienceRow[], audience: CampaignAudience, sent: ReadonlySet<string> = new Set()): { eligible: string[]; excluded: Record<Exclusion, number> } {
  const excluded: Record<Exclusion, number> = { no_email: 0, no_consent: 0, withdrawn: 0, suppressed: 0, erased: 0, merged: 0, outside_audience: 0, already_sent: 0 };
  const eligible: string[] = [];
  for (const r of rows) {
    const why = exclusionOf(r, audience, sent);
    if (why) excluded[why]++; else eligible.push(r.contactId);
  }
  return { eligible: eligible.sort(), excluded };
}

export function exclusionOf(r: AudienceRow, audience: CampaignAudience, sent: ReadonlySet<string> = new Set()): Exclusion | null {
  if (r.merged) return 'merged';
  if (r.pseudonymized) return 'erased';
  if (!r.emailNorm) return 'no_email';
  if (sent.has(r.contactId)) return 'already_sent';
  const c = currentConsent(r.consents).marketing_email;
  if (!c) return 'no_consent';
  if (c.state !== 'granted') return 'withdrawn';
  if (isSuppressed(r.suppressedAt, c.at)) return 'suppressed';
  if (audience !== 'all' && r.recency !== audience) return 'outside_audience';
  return null;
}

export type ApproveRefusal = 'not_draft' | 'no_dry_run' | 'self_approval' | 'owner_required' | 'empty_audience';
/**
 * Approving a campaign. Team mode: someone other than the author. Solo mode: the owner (who may be the author).
 * The first campaign a business ever sends always needs the owner.
 */
export function approveCampaign(c: Campaign, input: { by: string; role: 'owner' | 'staff'; mode: 'team' | 'solo'; firstEver: boolean; now: string }): { ok: true; campaign: Campaign } | { ok: false; refusal: ApproveRefusal } {
  if (c.state !== 'draft') return { ok: false, refusal: 'not_draft' };
  if (!c.dryRunAt) return { ok: false, refusal: 'no_dry_run' };
  if (!c.dryRunCount) return { ok: false, refusal: 'empty_audience' };
  if ((input.firstEver || input.mode === 'solo') && input.role !== 'owner') return { ok: false, refusal: 'owner_required' };
  if (input.mode === 'team' && input.by === c.createdBy) return { ok: false, refusal: 'self_approval' };
  return { ok: true, campaign: { ...c, state: 'approved', approvedBy: input.by, approvedAt: input.now } };
}

/** How many to send in this run: within the per-run limit and what is left of today's limit. */
export function batchSize(waiting: number, sentToday: number, limits: { perRun: number; perDay: number }): number {
  return Math.max(0, Math.min(waiting, limits.perRun, limits.perDay - sentToday));
}

// ---- one-click unsubscribe -----------------------------------------------------------------------------------------

const enc = new TextEncoder();
async function hmac(key: Uint8Array, text: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}

/** The token in an unsubscribe link: who and which campaign, signed with a key only the kit has. No expiry: an unsubscribe link must keep working. */
export async function unsubscribeToken(key: Uint8Array, contactId: string, campaignId: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ c: contactId, k: campaignId, p: 'marketing_email' })));
  return `${body}.${b64url(await hmac(key, body))}`;
}

export async function verifyUnsubscribeToken(key: Uint8Array, token: unknown): Promise<{ contactId: string; campaignId: string } | null> {
  if (typeof token !== 'string' || token.length > 600 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [body, mac] = token.split('.');
  const want = b64url(await hmac(key, body));
  if (want.length !== mac.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ mac.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(fromB64url(body))) as { c?: unknown; k?: unknown; p?: unknown };
    if (typeof v.c !== 'string' || typeof v.k !== 'string' || v.p !== 'marketing_email') return null;
    return { contactId: v.c, campaignId: v.k };
  } catch { return null; }
}

/** The kit's token key, from its own secret: HMAC-SHA256(SHA-256(secret), label). Node and PHP derive the same bytes. */
export async function unsubscribeKey(secret: string): Promise<Uint8Array> {
  const base = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(secret)));
  return hmac(base, 'growth-engagement/unsubscribe/v1');
}
