// Marketing e-mail campaigns on the SQLite store (KIT-CRM-2). The kit supplies the mail transport and the activity stats.

import { createHash, randomUUID } from 'node:crypto';
import {
  EngagementError, approveCampaign, batchSize, campaignAudience, exclusionOf, segmentOf, unsubscribeToken, validateCampaign, verifyUnsubscribeToken,
  type AudienceRow, type Campaign, type CampaignAudience, type Exclusion, type SegmentThresholds,
} from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';
import type { ContactStore } from './contacts.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
/** Same value as the engine's async emailHash(). */
export const emailHashSync = (emailNorm: string) => createHash('sha256').update('marketing_email:' + emailNorm.trim().toLowerCase()).digest('hex');

const toCampaign = (r: Row): Campaign => ({
  id: String(r.id), subject: String(r.subject), body: String(r.body), audience: String(r.audience) as CampaignAudience, state: String(r.state) as Campaign['state'],
  createdBy: String(r.created_by), createdAt: String(r.created_at), dryRunAt: str(r.dry_run_at), dryRunCount: r.dry_run_count === null ? null : Number(r.dry_run_count),
  approvedBy: str(r.approved_by), approvedAt: str(r.approved_at),
});

export interface Recipient { contactId: string; name: string; email: string; unsubscribeToken: string }
/** permanent: the server refused this address for good (a hard bounce); it is suppressed so it is never tried again. */
export type SendResult = { ok: true; receipt?: string } | { ok: false; state: 'failed' | 'uncertain'; error?: string; permanent?: boolean };
export type Stats = Record<string, { count: number; lastAt: string | null }>;

export class CampaignStore {
  engine: SqliteEngagement; contacts: ContactStore;
  constructor(engine: SqliteEngagement, contacts: ContactStore) { this.engine = engine; this.contacts = contacts; }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  /** How many addresses are blocked from newsletters (for the owner's checklist; the addresses themselves are stored only as hashes). */
  suppressionCount(): number {
    return Number((this.db.prepare("SELECT COUNT(DISTINCT email_hash) AS n FROM eng_suppressions WHERE tenant_id = ? AND purpose = 'marketing_email'").get(this.tenant) as Row).n);
  }
  suppressedAt(emailNorm: string): string | null {
    const r = this.db.prepare("SELECT MAX(at) AS at FROM eng_suppressions WHERE tenant_id = ? AND purpose = 'marketing_email' AND email_hash = ?").get(this.tenant, emailHashSync(emailNorm)) as Row | undefined;
    return str(r?.at);
  }

  suppress(emailNorm: string, reason: string, source: string, at: string): void {
    this.db.prepare("INSERT INTO eng_suppressions (tenant_id, purpose, email_hash, reason, source, at) VALUES (?, 'marketing_email', ?, ?, ?, ?) ON CONFLICT DO NOTHING").run(this.tenant, emailHashSync(emailNorm), reason.slice(0, 40), source.slice(0, 120), at);
  }

  get(id: string): Campaign | undefined {
    const r = this.db.prepare('SELECT * FROM eng_campaigns WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
    return r ? toCampaign(r) : undefined;
  }

  list(): (Campaign & { sent: number; failed: number })[] {
    return (this.db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM eng_campaign_sends s WHERE s.campaign_id = c.id AND s.state = 'sent') AS sent,
      (SELECT COUNT(*) FROM eng_campaign_sends s WHERE s.campaign_id = c.id AND s.state <> 'sent') AS failed FROM eng_campaigns c WHERE c.tenant_id = ? ORDER BY c.created_at DESC`).all(this.tenant) as Row[])
      .map((r) => ({ ...toCampaign(r), sent: Number(r.sent), failed: Number(r.failed) }));
  }

  create(input: { subject: string; body: string; audience: CampaignAudience; by: string; now: string }): Campaign {
    const bad = validateCampaign(input);
    if (bad.length) throw new EngagementError('invalid_campaign', bad.join('; '));
    const id = randomUUID();
    this.db.prepare("INSERT INTO eng_campaigns (id, tenant_id, subject, body, audience, state, created_by, created_at) VALUES (?,?,?,?,?,'draft',?,?)").run(id, this.tenant, input.subject.trim(), input.body.trim(), input.audience, input.by, input.now);
    return this.get(id)!;
  }

  /** Everyone the business knows, as the audience rules see them right now. */
  audienceRows(stats: Stats, thresholds: SegmentThresholds, now: string): AudienceRow[] {
    const rows = this.db.prepare('SELECT * FROM eng_contacts WHERE tenant_id = ?').all(this.tenant) as Row[];
    return rows.map((c) => {
      const email = str(c.email_norm);
      return {
        contactId: String(c.id), emailNorm: email, emailHash: email ? emailHashSync(email) : null, consents: this.contacts.consents(String(c.id)),
        suppressedAt: email ? this.suppressedAt(email) : null, recency: segmentOf(stats[String(c.id)] ?? { count: 0, lastAt: null }, thresholds, now).recency,
        pseudonymized: c.pseudonymized_at !== null, merged: c.merged_into !== null,
      };
    });
  }

  private sentTo(id: string): Set<string> {
    return new Set((this.db.prepare('SELECT contact_id FROM eng_campaign_sends WHERE campaign_id = ?').all(id) as Row[]).map((r) => String(r.contact_id)));
  }

  /** Count who would get it now, without sending. Required before approval; repeating it refreshes the count. */
  dryRun(id: string, input: { stats: Stats; thresholds: SegmentThresholds; now: string }): { count: number; excluded: Record<Exclusion, number>; sample: { name: string; email: string }[] } {
    const c = this.get(id);
    if (!c) throw new EngagementError('unknown_campaign', 'no such campaign');
    const a = campaignAudience(this.audienceRows(input.stats, input.thresholds, input.now), c.audience, this.sentTo(id));
    if (c.state === 'draft') this.db.prepare('UPDATE eng_campaigns SET dry_run_at = ?, dry_run_count = ? WHERE id = ?').run(input.now, a.eligible.length, id);
    const sample = a.eligible.slice(0, 20).map((cid) => { const p = this.contacts.get(cid)!; return { name: p.name, email: maskEmail(p.emailNorm ?? '') }; });
    return { count: a.eligible.length, excluded: a.excluded, sample };
  }

  approve(id: string, input: { by: string; role: 'owner' | 'staff'; mode: 'team' | 'solo'; now: string }) {
    return this.engine.tx(() => {
      const c = this.get(id);
      if (!c) return { ok: false as const, refusal: 'unknown_campaign' as const };
      const firstEver = !(this.db.prepare("SELECT 1 FROM eng_campaigns WHERE tenant_id = ? AND id <> ? AND state IN ('approved','sending','sent')").get(this.tenant, id));
      const r = approveCampaign(c, { ...input, firstEver });
      if (!r.ok) return r;
      this.db.prepare("UPDATE eng_campaigns SET state = 'approved', approved_by = ?, approved_at = ? WHERE id = ? AND state = 'draft'").run(input.by, input.now, id);
      return { ok: true as const, campaign: this.get(id)! };
    });
  }

  cancel(id: string): boolean {
    return Number(this.db.prepare("UPDATE eng_campaigns SET state = 'cancelled', finished_at = datetime('now') WHERE id = ? AND tenant_id = ? AND state IN ('draft','approved','sending')").run(id, this.tenant).changes) === 1;
  }

  /**
   * Send the next batch. Each person is checked again immediately before their message goes out, so a withdrawal or an
   * unsubscribe since the dry run is honoured. A person is attempted once per campaign: uncertain sends are not retried.
   */
  async sendBatch(id: string, input: { stats: Stats; thresholds: SegmentThresholds; now: string; limits: { perRun: number; perDay: number }; key: Uint8Array; send: (r: Recipient, c: Campaign) => Promise<SendResult> }) {
    const c = this.get(id);
    if (!c) throw new EngagementError('unknown_campaign', 'no such campaign');
    if (c.state !== 'approved' && c.state !== 'sending') throw new EngagementError('not_approved', 'only an approved campaign can be sent');
    this.db.prepare("UPDATE eng_campaigns SET state = 'sending' WHERE id = ? AND state = 'approved'").run(id);
    const day = input.now.slice(0, 10);
    const sentToday = Number((this.db.prepare("SELECT COUNT(*) AS n FROM eng_campaign_sends WHERE tenant_id = ? AND substr(at, 1, 10) = ?").get(this.tenant, day) as Row).n);
    const waiting = campaignAudience(this.audienceRows(input.stats, input.thresholds, input.now), c.audience, this.sentTo(id)).eligible;
    const n = batchSize(waiting.length, sentToday, input.limits);
    let sent = 0, failed = 0, skipped = 0;
    for (const contactId of waiting.slice(0, n)) {
      // fresh look at this one person
      const row = this.audienceRows(input.stats, input.thresholds, input.now).find((r) => r.contactId === contactId);
      if (!row || exclusionOf(row, c.audience, this.sentTo(id))) { skipped++; continue; }
      const p = this.contacts.get(contactId)!;
      const token = await unsubscribeToken(input.key, contactId, id);
      let result: SendResult;
      try { result = await input.send({ contactId, name: p.name, email: p.emailNorm!, unsubscribeToken: token }, c); }
      catch (e) { result = { ok: false, state: 'uncertain', error: e instanceof Error ? e.message : 'send failed' }; }
      this.db.prepare('INSERT INTO eng_campaign_sends (campaign_id, contact_id, tenant_id, email_hash, state, detail, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(id, contactId, this.tenant, emailHashSync(p.emailNorm!), result.ok ? 'sent' : result.state, result.ok ? (result.receipt ?? null) : String(result.error ?? '').slice(0, 200), input.now);
      if (result.ok) sent++; else failed++;
      if (!result.ok && result.permanent) this.suppress(p.emailNorm!, 'bounce', `campaign:${id}`, input.now);
    }
    const remaining = campaignAudience(this.audienceRows(input.stats, input.thresholds, input.now), c.audience, this.sentTo(id)).eligible.length;
    if (remaining === 0) this.db.prepare("UPDATE eng_campaigns SET state = 'sent', finished_at = ? WHERE id = ? AND state = 'sending'").run(input.now, id);
    return { sent, failed, skipped, remaining, limitedBy: n < waiting.length ? (n === input.limits.perRun ? 'per-run limit' : 'daily limit') : null };
  }

  /** The person used the link in a message: withdraw consent and suppress the address. Safe to repeat. */
  async unsubscribe(token: string, key: Uint8Array, now: string): Promise<{ ok: boolean; already?: boolean }> {
    const v = await verifyUnsubscribeToken(key, token);
    if (!v) return { ok: false };
    const c = this.contacts.resolve(v.contactId);
    if (!c) return { ok: false };
    return this.engine.tx(() => {
      const already = !this.contacts.canContact(c.id, 'marketing_email') && (!c.emailNorm || this.suppressedAt(c.emailNorm) !== null);
      if (this.contacts.canContact(c.id, 'marketing_email')) this.contacts.recordConsent(c.id, 'marketing_email', 'withdrawn', { version: `campaign:${v.campaignId}`, source: 'unsubscribe-link', at: now });
      if (c.emailNorm) this.suppress(c.emailNorm, 'unsubscribe-link', `campaign:${v.campaignId}`, now);
      return { ok: true, already };
    });
  }
}

export function maskEmail(e: string): string {
  const [user, domain] = e.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}
