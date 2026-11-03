// Contacts, consent, merging and segments on top of the SQLite engagement store.

import { randomUUID } from 'node:crypto';
import {
  CONSENT_PURPOSES, EngagementError, adjustmentKey, backfillContacts, currentConsent, duplicateCandidates, matchContact, mergeConsent, normalizeEmail, normalizePhone, planMerge, requestApproval,
  winbackAudience,
  type Account, type ApprovalRequest, type BackfillOrder, type BackfillResult, type BackfillUser, type ReviewItem, type ConsentPurpose, type ConsentRecord, type ConsentState, type MergeStep,
  type Segment, type SegmentThresholds,
} from '../../packages/engagement-core/src/index.ts';
import { segmentOf } from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** Given a verified survivor, include every contact that eventually merged into it.
 * UNION prevents a corrupt cycle from making the recursive query run forever. */
export const CONTACT_FAMILY_SQL = `WITH RECURSIVE contact_family(id) AS (
  SELECT ? UNION SELECT c.id FROM eng_contacts c JOIN contact_family f ON c.merged_into = f.id WHERE c.tenant_id = ?
)`;

export interface Contact {
  id: string; name: string; emailNorm: string | null; phoneNorm: string | null; userId: string | null;
  createdFrom: string; createdAt: string; mergedInto: string | null; pseudonymized: boolean;
}
const toContact = (r: Row): Contact => ({
  id: String(r.id), name: String(r.name), emailNorm: str(r.email_norm), phoneNorm: str(r.phone_norm), userId: str(r.user_id),
  createdFrom: String(r.created_from), createdAt: String(r.created_at), mergedInto: str(r.merged_into), pseudonymized: r.pseudonymized_at !== null,
});

export type MergeResult =
  | { ok: true; steps: MergeStep[]; moved: { repointed: number; transferred: number; closed: number } }
  | { ok: false; refusal: 'same_contact' | 'unknown_contact' | 'already_merged' | 'needs_approval' | 'approval_not_valid'; steps?: MergeStep[] };

export class ContactStore {
  engine: SqliteEngagement;
  constructor(engine: SqliteEngagement) { this.engine = engine; }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  get(id: string): Contact | undefined {
    const r = this.db.prepare('SELECT * FROM eng_contacts WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
    return r ? toContact(r) : undefined;
  }

  /** Follow merges to the contact that now stands for this person. */
  resolve(id: string): Contact | undefined {
    let c = this.get(id);
    const seen = new Set<string>();
    while (c?.mergedInto) {
      if (seen.has(c.id) || seen.size >= 10_000) return undefined;
      seen.add(c.id);
      c = this.get(c.mergedInto);
    }
    return c;
  }

  /** The survivor and all merged ancestors, within the current business. */
  family(contactId: string): { survivor: string; ids: string[] } {
    const root = this.resolve(contactId);
    if (!root) throw new EngagementError('unknown_contact', 'unknown contact or invalid merge chain');
    const ids = (this.db.prepare(`${CONTACT_FAMILY_SQL} SELECT id FROM contact_family ORDER BY id`).all(root.id, this.tenant) as Row[]).map((r) => String(r.id));
    return { survivor: root.id, ids };
  }

  forLink(sourceType: string, sourceId: string): Contact | undefined {
    const r = this.db.prepare('SELECT contact_id FROM eng_contact_links WHERE tenant_id = ? AND source_type = ? AND source_id = ?').get(this.tenant, sourceType, sourceId) as Row | undefined;
    return r ? this.resolve(String(r.contact_id)) : undefined;
  }

  forUser(userId: string): Contact | undefined {
    const r = this.db.prepare('SELECT * FROM eng_contacts WHERE tenant_id = ? AND user_id = ? AND merged_into IS NULL').get(this.tenant, userId) as Row | undefined;
    return r ? toContact(r) : undefined;
  }

  list(): Contact[] {
    return (this.db.prepare('SELECT * FROM eng_contacts WHERE tenant_id = ? AND merged_into IS NULL ORDER BY created_at, id').all(this.tenant) as Row[]).map(toContact);
  }

  /**
   * Find or create the contact for a person who just appeared (a staff-entered phone order,
   * a new sign-up). Unclear matches are queued for review instead of guessed.
   */
  ensure(input: { name: string; email?: string | null; phone?: string | null; userId?: string | null; createdFrom: Contact['createdFrom']; now: string }): { contact: Contact; created: boolean } | { review: ReviewItem } {
    return this.engine.tx(() => {
      const pool = this.list().map((c) => ({ id: c.id, emailNorm: c.emailNorm, phoneNorm: c.phoneNorm, userId: c.userId }));
      const m = matchContact(pool, { email: input.email, phone: input.phone, userId: input.userId });
      if (m.kind === 'ambiguous') {
        const item: ReviewItem = { source: `ensure:${randomUUID()}`, candidates: m.contactIds, reason: m.reason };
        this.db.prepare('INSERT INTO eng_contact_review (id, tenant_id, source, candidates, reason, state, created_at) VALUES (?,?,?,?,?,?,?)').run(randomUUID(), this.tenant, item.source, JSON.stringify(item.candidates), item.reason, 'open', input.now);
        return { review: item };
      }
      const email = normalizeEmail(input.email), phone = normalizePhone(input.phone);
      if (m.kind === 'match') {
        this.db.prepare('UPDATE eng_contacts SET email_norm = COALESCE(email_norm, ?), phone_norm = COALESCE(phone_norm, ?), user_id = COALESCE(user_id, ?) WHERE id = ?').run(email, phone, input.userId ?? null, m.contactId);
        return { contact: this.get(m.contactId)!, created: false };
      }
      const id = randomUUID();
      this.db.prepare('INSERT INTO eng_contacts (id, tenant_id, name, email_norm, phone_norm, user_id, created_from, created_at) VALUES (?,?,?,?,?,?,?,?)').run(id, this.tenant, input.name, email, phone, input.userId ?? null, input.createdFrom, input.now);
      return { contact: this.get(id)!, created: true };
    });
  }

  private refs = new Map<string, string>();

  /**
   * Build contacts from the kit's users and orders. Rerunning changes nothing that is already
   * linked. Returns what was created and what needs a person.
   */
  backfill(input: { users: BackfillUser[]; orders: BackfillOrder[] }, now: string): { created: number; linkedUsers: number; linkedOrders: number; review: number; skipped: number; duplicatePairs: number } {
    return this.engine.tx(() => {
      const r = this.backfillInside(input, now);
      const pairs = duplicateCandidates(this.list().map((c) => ({ id: c.id, emailNorm: c.emailNorm, phoneNorm: c.phoneNorm, userId: c.userId })));
      return { created: r.contacts.length, linkedUsers: Object.keys(r.userLinks).length, linkedOrders: Object.keys(r.orderLinks).length, review: r.review.length, skipped: r.skipped.length, duplicatePairs: pairs.length };
    });
  }

  private backfillInside(input: { users: BackfillUser[]; orders: BackfillOrder[] }, now: string): BackfillResult {
    const existing = this.list();
    const linked = new Set((this.db.prepare("SELECT source_id FROM eng_contact_links WHERE tenant_id = ? AND source_type = 'order'").all(this.tenant) as Row[]).map((r) => String(r.source_id)));
    const r = backfillContacts({ users: input.users, orders: input.orders, existing, linkedOrders: linked });
    this.refs = new Map();
    const ins = this.db.prepare('INSERT INTO eng_contacts (id, tenant_id, name, email_norm, phone_norm, user_id, created_from, created_at) VALUES (?,?,?,?,?,?,?,?)');
    for (const d of r.contacts) {
      const id = randomUUID();
      this.refs.set(d.ref, id);
      ins.run(id, this.tenant, d.name, d.emailNorm, d.phoneNorm, d.userId, d.createdFrom, d.createdAt || now);
    }
    const id = (ref: string) => this.refs.get(ref) ?? ref;
    for (const [contact, e] of Object.entries(r.enrich)) {
      if (e.emailNorm) this.db.prepare('UPDATE eng_contacts SET email_norm = ? WHERE id = ? AND email_norm IS NULL').run(e.emailNorm, id(contact));
      if (e.phoneNorm) this.db.prepare('UPDATE eng_contacts SET phone_norm = ? WHERE id = ? AND phone_norm IS NULL').run(e.phoneNorm, id(contact));
    }
    for (const [userId, ref] of Object.entries(r.userLinks)) this.db.prepare('UPDATE eng_contacts SET user_id = ? WHERE id = ? AND user_id IS NULL').run(userId, id(ref));
    const link = this.db.prepare("INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?, 'order', ?, ?) ON CONFLICT DO NOTHING");
    for (const [orderId, ref] of Object.entries(r.orderLinks)) link.run(this.tenant, orderId, id(ref));
    const rev = this.db.prepare('INSERT INTO eng_contact_review (id, tenant_id, source, candidates, reason, state, created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(tenant_id, source) DO NOTHING');
    for (const item of r.review) rev.run(randomUUID(), this.tenant, item.source, JSON.stringify(item.candidates.map(id)), item.reason, 'open', now);
    return r;
  }

  reviewList(): { id: string; source: string; candidates: string[]; reason: string; state: string }[] {
    return (this.db.prepare("SELECT * FROM eng_contact_review WHERE tenant_id = ? AND state = 'open' ORDER BY created_at, id").all(this.tenant) as Row[])
      .map((r) => ({ id: String(r.id), source: String(r.source), candidates: JSON.parse(String(r.candidates)), reason: String(r.reason), state: String(r.state) }));
  }

  /** A person decides an ambiguous record: link it to one of the candidates, or dismiss it. */
  resolveReview(id: string, input: { by: string; now: string; contactId?: string }): void {
    this.engine.tx(() => {
      const r = this.db.prepare('SELECT * FROM eng_contact_review WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
      if (!r || r.state !== 'open') throw new EngagementError('not_open', 'this review item is already resolved');
      if (input.contactId) {
        if (!JSON.parse(String(r.candidates)).includes(input.contactId)) throw new EngagementError('not_a_candidate', 'choose one of the suggested contacts');
        const [type, ...rest] = String(r.source).split(':');
        this.db.prepare('INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?,?,?,?) ON CONFLICT DO NOTHING').run(this.tenant, type, rest.join(':'), input.contactId);
      }
      this.db.prepare('UPDATE eng_contact_review SET state = ?, resolved_contact_id = ?, resolved_by = ?, resolved_at = ? WHERE id = ?').run(input.contactId ? 'linked' : 'dismissed', input.contactId ?? null, input.by, input.now, id);
    });
  }

  // -------------------------------------------------------------------------
  // Consent

  consents(contactId: string): ConsentRecord[] {
    return (this.db.prepare('SELECT * FROM eng_consents WHERE contact_id = ? AND tenant_id = ? ORDER BY at, rowid').all(contactId, this.tenant) as Row[])
      .map((r) => ({ contactId: String(r.contact_id), purpose: r.purpose as ConsentPurpose, state: r.state as ConsentState, version: String(r.version), source: String(r.source), at: String(r.at) }));
  }

  /**
   * Record a grant or withdrawal. Withdrawing `loyalty` suspends the person's accounts
   * (earning and redeeming stop, history stays); granting it again reactivates them.
   */
  recordConsent(contactId: string, purpose: ConsentPurpose, state: ConsentState, meta: { version: string; source: string; at: string }): void {
    if (!CONSENT_PURPOSES.includes(purpose)) throw new EngagementError('unknown_purpose', `unknown consent purpose ${purpose}`);
    this.engine.tx(() => {
      const c = this.get(contactId);
      if (!c || c.mergedInto) throw new EngagementError('unknown_contact', 'unknown or merged contact');
      this.db.prepare('INSERT INTO eng_consents (id, tenant_id, contact_id, purpose, state, version, source, at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(), this.tenant, contactId, purpose, state, meta.version, meta.source, meta.at);
      if (purpose === 'loyalty') {
        const accounts = this.db.prepare("SELECT id, status FROM eng_accounts WHERE subject_type = 'contact' AND subject_id = ?").all(contactId) as Row[];
        for (const a of accounts) {
          if (state === 'withdrawn' && a.status === 'active') this.engine.runInside(String(a.id), { type: 'status', status: 'suspended' }, meta.at);
          if (state === 'granted' && a.status === 'suspended') this.engine.runInside(String(a.id), { type: 'status', status: 'active' }, meta.at);
        }
      }
    });
  }

  /** Checked at send time, not at the time a list was built. */
  canContact(contactId: string, purpose: ConsentPurpose): boolean {
    return currentConsent(this.consents(contactId))[purpose]?.state === 'granted';
  }

  /**
   * Open a loyalty account for a contact: records the loyalty consent and the adult
   * confirmation, then enrols. Refused without either.
   */
  enrol(programId: string, contactId: string, input: { consentVersion: string; adultConfirmedAt: string | null; now: string; source?: string }): Account {
    return this.engine.tx(() => {
      const c = this.get(contactId);
      if (!c || c.mergedInto) throw new EngagementError('unknown_contact', 'unknown or merged contact');
      if (!input.adultConfirmedAt) throw new EngagementError('adult_confirmation_required', 'members must confirm they are 18 or older (the parent or guardian enrols for a child)');
      if (!this.canContact(contactId, 'loyalty')) this.recordConsent(contactId, 'loyalty', 'granted', { version: input.consentVersion, source: input.source ?? 'enrolment', at: input.now });
      return this.engine.enrol(programId, { type: 'contact', id: contactId }, { at: input.now, version: input.consentVersion }, { adultConfirmedAt: input.adultConfirmedAt, now: input.now });
    });
  }

  // -------------------------------------------------------------------------
  // Erasure (H4)

  /**
   * Write off accounts, withdraw consent, and remove direct identifiers from the contact family.
   * Consent history and contact IDs remain pseudonymous; legacy links, free-text notes, orders,
   * provider data, and backups require their own privacy and retention handling.
   */
  erase(contactId: string, input: { now: string; actor: string }): { forfeited: number; accounts: number } {
    return this.engine.tx(() => {
      const { ids } = this.family(contactId);
      let forfeited = 0;
      const accounts = ids.flatMap((id) => this.accountsOf(id));
      for (const a of accounts) forfeited += this.engine.erase(a.id, input.now, input.actor).forfeited;
      for (const id of ids) {
        const current = currentConsent(this.consents(id));
        for (const purpose of CONSENT_PURPOSES) {
          if (current[purpose]?.state === 'granted') {
            this.db.prepare('INSERT INTO eng_consents (id, tenant_id, contact_id, purpose, state, version, source, at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(), this.tenant, id, purpose, 'withdrawn', 'erasure', 'erasure', input.now);
          }
        }
        this.db.prepare("UPDATE eng_contacts SET name = '', email_norm = NULL, phone_norm = NULL, user_id = NULL, pseudonymized_at = ? WHERE id = ? AND tenant_id = ? AND pseudonymized_at IS NULL").run(input.now, id, this.tenant);
      }
      return { forfeited, accounts: accounts.length };
    });
  }

  // -------------------------------------------------------------------------
  // Merge

  private accountsOf(contactId: string): Account[] {
    return (this.db.prepare("SELECT id FROM eng_accounts WHERE tenant_id = ? AND subject_type = 'contact' AND subject_id = ?").all(this.tenant, contactId) as Row[]).map((r) => this.engine.history(String(r.id)).account);
  }

  /** What merging would do, without doing it. */
  planMerge(survivorId: string, mergedId: string): MergeStep[] {
    return planMerge(this.accountsOf(survivorId), this.accountsOf(mergedId));
  }

  /** Ask for the approval a funded merge needs. The operator or a second person grants it with `engine.decideRequest`. */
  requestMergeApproval(survivorId: string, mergedId: string, input: { by: string; now: string; reason: string }): ApprovalRequest {
    const steps = this.planMerge(survivorId, mergedId);
    const moved = steps.filter((s) => s.action === 'decide' && s.reason === 'both_have_value').reduce((sum, s) => sum + (s.action === 'decide' ? this.engine.history(s.merged).account.balance : 0), 0);
    if (moved <= 0) throw new EngagementError('nothing_to_approve', 'this merge moves no value, so it needs no approval');
    const funded = steps.find((x): x is Extract<MergeStep, { action: 'decide' }> => x.action === 'decide' && x.reason === 'both_have_value')!;
    const settings = this.engine.config(this.engine.history(funded.survivor).account.programId).approvals;
    const req = requestApproval({ id: randomUUID(), subject: 'balance_transfer', accountId: null, amount: moved, reason: input.reason, requestedBy: input.by, now: input.now, settings });
    // The approval names the exact pair, so it cannot be reused for another merge.
    const tagged = { ...req, reason: `${req.reason} [merge ${mergedId} -> ${survivorId}]` };
    this.engine.saveApproval(tagged);
    return tagged;
  }

  merge(survivorId: string, mergedId: string, input: { by: string; now: string; approvalId?: string }): MergeResult {
    return this.engine.tx(() => {
      if (survivorId === mergedId) return { ok: false as const, refusal: 'same_contact' as const };
      const s = this.get(survivorId), m = this.get(mergedId);
      if (!s || !m) return { ok: false as const, refusal: 'unknown_contact' as const };
      if (s.mergedInto || m.mergedInto) return { ok: false as const, refusal: 'already_merged' as const };
      const steps = this.planMerge(survivorId, mergedId);
      const funded = steps.filter((x): x is Extract<MergeStep, { action: 'decide' }> => x.action === 'decide' && x.reason === 'both_have_value');
      let approval: ApprovalRequest | undefined;
      if (funded.length > 0) {
        if (!input.approvalId) return { ok: false as const, refusal: 'needs_approval' as const, steps };
        approval = this.engine.approval(input.approvalId);
        const total = funded.reduce((sum, x) => sum + this.engine.history(x.merged).account.balance, 0);
        if (!approval || approval.subject !== 'balance_transfer' || approval.state !== 'approved' || approval.amount !== total || !approval.reason.endsWith(`[merge ${mergedId} -> ${survivorId}]`)
          || this.db.prepare('SELECT 1 FROM eng_merges WHERE approval_id = ?').get(approval.id)) return { ok: false as const, refusal: 'approval_not_valid' as const, steps };
      }
      const moved = { repointed: 0, transferred: 0, closed: 0 };
      for (const step of steps) {
        if (step.action === 'repoint') {
          this.db.prepare('UPDATE eng_accounts SET subject_id = ? WHERE id = ?').run(survivorId, step.account);
          moved.repointed++;
        } else if (step.action === 'decide') {
          const from = this.engine.history(step.merged).account;
          if (step.reason === 'both_have_value' && from.balance > 0) {
            if (from.held > 0) for (const h of this.engine.history(step.merged).holds.filter((x) => x.state === 'held')) this.engine.runInside(step.merged, { type: 'release', holdId: h.id }, input.now);
            const amount = this.engine.history(step.merged).account.balance;
            this.engine.runInside(step.merged, { type: 'adjust', key: `${adjustmentKey(approval!)}:out:${step.merged}`, amount: -amount, approvalId: approval!.id, note: `merged into ${survivorId}`, actor: input.by }, input.now);
            this.engine.runInside(step.survivor, { type: 'adjust', key: `${adjustmentKey(approval!)}:in:${step.survivor}`, amount, approvalId: approval!.id, note: `merged from ${mergedId}`, actor: input.by }, input.now);
            moved.transferred += amount;
          }
          this.engine.runInside(step.merged, { type: 'status', status: 'closed' }, input.now);
          moved.closed++;
        }
      }
      // Consent: the most careful reading wins and is recorded on the survivor.
      const merged = mergeConsent(this.consents(survivorId), this.consents(mergedId));
      const ownNow = currentConsent(this.consents(survivorId));
      for (const [purpose, state] of Object.entries(merged) as [ConsentPurpose, ConsentState][]) {
        if (ownNow[purpose]?.state === state) continue;
        const from = currentConsent(this.consents(mergedId))[purpose] ?? ownNow[purpose]!;
        this.recordConsent(survivorId, purpose, state, { version: from.version, source: 'merge', at: input.now });
      }
      this.db.prepare('UPDATE eng_contacts SET merged_into = ? WHERE id = ?').run(survivorId, mergedId);
      this.db.prepare('UPDATE eng_contact_links SET contact_id = ? WHERE contact_id = ?').run(survivorId, mergedId);
      // The survivor learns identifiers it lacked.
      this.db.prepare('UPDATE eng_contacts SET email_norm = COALESCE(email_norm, ?), phone_norm = COALESCE(phone_norm, ?), user_id = COALESCE(user_id, ?) WHERE id = ?').run(m.emailNorm, m.phoneNorm, m.userId, survivorId);
      this.db.prepare('INSERT INTO eng_merges (id, tenant_id, survivor_id, merged_id, plan, approval_id, by, at) VALUES (?,?,?,?,?,?,?,?)')
        .run(randomUUID(), this.tenant, survivorId, mergedId, JSON.stringify({ steps, moved }), approval?.id ?? null, input.by, input.now);
      return { ok: true as const, steps, moved };
    });
  }

  // -------------------------------------------------------------------------
  // Segments

  /** Segment every contact from activity stats the kit supplies (it owns orders and bookings). */
  segments(stats: Record<string, { count: number; lastAt: string | null }>, thresholds: SegmentThresholds, now: string): Record<string, Segment> {
    const out: Record<string, Segment> = {};
    for (const c of this.list()) out[c.id] = segmentOf(stats[c.id] ?? { count: 0, lastAt: null }, thresholds, now);
    return out;
  }

  /** Who may be sent a win-back push today: slipping or lapsed, and push consent still granted. */
  winbackTargets(stats: Record<string, { count: number; lastAt: string | null }>, thresholds: SegmentThresholds, now: string): string[] {
    const seg = this.segments(stats, thresholds, now);
    const hasAccount = new Set((this.db.prepare("SELECT DISTINCT subject_id FROM eng_accounts WHERE subject_type = 'contact' AND status <> 'closed'").all() as Row[]).map((r) => String(r.subject_id)));
    return winbackAudience(this.list().map((c) => ({ id: c.id, segment: seg[c.id], pushGranted: this.canContact(c.id, 'push'), hasLoyaltyAccount: hasAccount.has(c.id) }))).map((r) => r.id);
  }
}

export { normalizeEmail, normalizePhone };
