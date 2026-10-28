// Activities staff record by hand: completed visits, bookings, jobs, membership payments, till sales. They earn through the
// program's own rules, exactly like an order would. A preview shows what each program will award; above the program's
// free limit a second person (or the owner after the cool-off) approves first. Corrections are reversals, never edits.

import { randomUUID } from 'node:crypto';
import { EngagementError, evaluate, requestApproval, requirementFor, INTAKE_KINDS, type Activity, type ApprovalRequest, type IntakeKind } from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export const manualSource = (kind: IntakeKind) => `staff-${kind}`;
/** References compare without case, spaces or punctuation: "Nr. 12-a" and "nr12a" are the same receipt. */
export const normReference = (r: string) => r.toLowerCase().replace(/[^a-z0-9ąčęėįšųūž]/g, '').slice(0, 80);

export interface ManualInput { contactId: string; kind: IntakeKind; reference: string; occurredAt: string; amountMinor?: number | null; note?: string; by: string; now: string }
export interface Expected { programId: string; programKey: string; accountId: string; amount: number; rules: string[] }
export interface ManualRow {
  id: string; contactId: string; kind: IntakeKind; reference: string; occurredAt: string; amountMinor: number | null; expected: Expected[];
  state: 'awaiting_approval' | 'recorded' | 'declined' | 'corrected'; approvalId: string | null; note: string | null; by: string; at: string; correctedBy: string | null; correctedAt: string | null; correction: string | null;
}
const toRow = (r: Row): ManualRow => ({
  id: String(r.id), contactId: String(r.contact_id), kind: String(r.kind) as IntakeKind, reference: String(r.reference), occurredAt: String(r.occurred_at), amountMinor: r.amount_minor === null ? null : Number(r.amount_minor),
  expected: JSON.parse(String(r.expected)), state: String(r.state) as ManualRow['state'], approvalId: str(r.approval_id), note: str(r.note), by: String(r.by), at: String(r.at),
  correctedBy: str(r.corrected_by), correctedAt: str(r.corrected_at), correction: str(r.correction),
});

export type ManualRefusal = 'unknown_kind' | 'reference_required' | 'bad_date' | 'future_date' | 'too_old' | 'bad_amount' | 'not_member' | 'duplicate_reference' | 'already_recorded_automatically' | 'nothing_to_earn';

export class ManualActivityStore {
  engine: SqliteEngagement;
  /** How far back staff may record an activity. */
  maxAgeDays = 90;
  constructor(engine: SqliteEngagement) {
    this.engine = engine;
    engine.approvalHandlers.set('manual_activity', (req, now) => this.settle(req, now));
  }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  private activity(i: { kind: IntakeKind; reference: string; occurredAt: string; amountMinor: number | null }): Activity {
    const a: Activity = { id: normReference(i.reference), kind: i.kind, source: manualSource(i.kind), at: i.occurredAt };
    if (i.amountMinor !== null) { a.amountMinor = i.amountMinor; a.eligibleAmountMinor = i.amountMinor; }
    return a;
  }

  private check(i: ManualInput): ManualRefusal | null {
    if (!(INTAKE_KINDS as readonly string[]).includes(i.kind)) return 'unknown_kind';
    if (normReference(i.reference).length < 2) return 'reference_required';
    const t = Date.parse(i.occurredAt);
    if (Number.isNaN(t)) return 'bad_date';
    if (t > Date.parse(i.now) + 5 * 60_000) return 'future_date';
    if (t < Date.parse(i.now) - this.maxAgeDays * 86_400_000) return 'too_old';
    if (i.amountMinor !== undefined && i.amountMinor !== null && (!Number.isSafeInteger(i.amountMinor) || i.amountMinor < 0 || i.amountMinor > 10_000_000)) return 'bad_amount';
    if (i.kind === 'purchase' && (i.amountMinor === undefined || i.amountMinor === null)) return 'bad_amount';
    return null;
  }

  /** What each of the member's programs would award, without changing anything. */
  preview(i: ManualInput): { ok: true; expected: Expected[]; total: number; needsApproval: boolean } | { ok: false; refusal: ManualRefusal } {
    const bad = this.check(i);
    if (bad) return { ok: false, refusal: bad };
    const ref = normReference(i.reference);
    if (this.db.prepare('SELECT 1 FROM eng_manual_activities WHERE tenant_id = ? AND kind = ? AND reference = ?').get(this.tenant, i.kind, ref)) return { ok: false, refusal: 'duplicate_reference' };
    // A till or phone sale must not earn again if the kit already recorded the same order automatically.
    if (i.kind === 'purchase' && this.db.prepare("SELECT 1 FROM eng_activities WHERE tenant_id = ? AND source = 'orders' AND (lower(activity_id) = ? OR activity_id = ?)").get(this.tenant, ref, i.reference.trim())) return { ok: false, refusal: 'already_recorded_automatically' };
    const accounts = this.db.prepare("SELECT a.id, a.program_id, p.key FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.subject_type = 'contact' AND a.subject_id = ? AND a.status = 'active'").all(this.tenant, i.contactId) as Row[];
    if (!accounts.length) return { ok: false, refusal: 'not_member' };
    const act = this.activity({ ...i, amountMinor: i.amountMinor ?? null });
    const expected = accounts.map((a) => {
      const matches = evaluate(this.engine.rules(String(a.program_id)), act);
      return { programId: String(a.program_id), programKey: String(a.key), accountId: String(a.id), amount: matches.reduce((s, m) => s + m.amount, 0), rules: matches.map((m) => m.ruleId) };
    });
    const total = expected.reduce((s, e) => s + e.amount, 0);
    if (total === 0) return { ok: false, refusal: 'nothing_to_earn' };
    const points = expected.find((e) => e.programKey === 'points') ?? expected[0];
    const settings = this.engine.config(points.programId).approvals;
    return { ok: true, expected, total, needsApproval: requirementFor(settings, 'manual_activity', Math.max(...expected.map((e) => e.amount))).required };
  }

  /**
   * Record it. Within the free limit it earns now; above it an approval request is created and it earns when approved.
   * Returns the stored row and, when it earned, the accounts that changed (the kit then updates tiers and referrals).
   */
  record(i: ManualInput): { ok: true; row: ManualRow; approval: ApprovalRequest | null; earned: Expected[] } | { ok: false; refusal: ManualRefusal } {
    return this.engine.tx(() => {
      const p = this.preview(i);
      if (!p.ok) return p;
      const id = randomUUID();
      let approval: ApprovalRequest | null = null;
      if (p.needsApproval) {
        const points = p.expected.find((e) => e.programKey === 'points') ?? p.expected[0];
        approval = requestApproval({ id: randomUUID(), subject: 'manual_activity', accountId: points.accountId, amount: Math.max(...p.expected.map((e) => e.amount)), reason: `${i.kind} ${i.reference.trim()}${i.note ? ': ' + i.note : ''}`.slice(0, 300), requestedBy: i.by, now: i.now, settings: this.engine.config(points.programId).approvals });
        this.engine.saveApproval(approval);
      }
      this.db.prepare(`INSERT INTO eng_manual_activities (id, tenant_id, contact_id, kind, reference, occurred_at, amount_minor, expected, state, approval_id, note, by, at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, this.tenant, i.contactId, i.kind, normReference(i.reference), i.occurredAt, i.amountMinor ?? null, JSON.stringify(p.expected), approval ? 'awaiting_approval' : 'recorded', approval?.id ?? null, i.note?.slice(0, 300) ?? null, i.by, i.now);
      const earned = approval ? [] : this.apply(id, i.now);
      return { ok: true as const, row: this.get(id)!, approval, earned };
    });
  }

  private apply(id: string, now: string): Expected[] {
    const r = this.get(id)!;
    const act = this.activity({ kind: r.kind, reference: r.reference, occurredAt: r.occurredAt, amountMinor: r.amountMinor });
    const earned: Expected[] = [];
    for (const e of r.expected) {
      const decisions = this.engine.record(e.accountId, act, now);
      const amount = decisions.filter((d) => d.outcome === 'applied').flatMap((d) => d.entries).filter((x) => x.kind === 'earn').reduce((s, x) => s + x.delta, 0);
      earned.push({ ...e, amount });
    }
    this.db.prepare("UPDATE eng_manual_activities SET state = 'recorded' WHERE id = ?").run(id);
    return earned;
  }

  private settle(req: ApprovalRequest, now: string) {
    const row = this.db.prepare("SELECT id FROM eng_manual_activities WHERE approval_id = ? AND state = 'awaiting_approval'").get(req.id) as Row | undefined;
    if (!row) return;
    if (req.state === 'approved') this.apply(String(row.id), now);
    else this.db.prepare("UPDATE eng_manual_activities SET state = 'declined' WHERE id = ?").run(String(row.id));
  }

  /** A mistake: everything it earned is taken back (a reversal, not an edit) and the row is marked corrected. */
  correct(id: string, input: { by: string; reason: string; now: string }): { reversed: number; unrecovered: number } {
    return this.engine.tx(() => {
      const r = this.get(id);
      if (!r) throw new EngagementError('unknown_activity', 'unknown manual activity');
      if (input.reason.trim().length < 3) throw new EngagementError('reason_required', 'say why it is corrected');
      if (r.state !== 'recorded') throw new EngagementError('not_recorded', `this activity is ${r.state}`);
      const res = this.engine.reverseSource(manualSource(r.kind), r.reference, input.now, input.by);
      this.db.prepare("UPDATE eng_manual_activities SET state = 'corrected', corrected_by = ?, corrected_at = ?, correction = ? WHERE id = ?").run(input.by, input.now, input.reason.trim().slice(0, 300), id);
      return { reversed: res.reversed, unrecovered: res.unrecovered };
    });
  }

  get(id: string): ManualRow | undefined {
    const r = this.db.prepare('SELECT * FROM eng_manual_activities WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
    return r ? toRow(r) : undefined;
  }
  byApproval(approvalId: string): ManualRow | undefined {
    const r = this.db.prepare('SELECT * FROM eng_manual_activities WHERE approval_id = ? AND tenant_id = ?').get(approvalId, this.tenant) as Row | undefined;
    return r ? toRow(r) : undefined;
  }
  list(limit = 100): (ManualRow & { contactName: string })[] {
    return (this.db.prepare('SELECT m.*, c.name AS contact_name FROM eng_manual_activities m LEFT JOIN eng_contacts c ON c.id = m.contact_id WHERE m.tenant_id = ? ORDER BY m.at DESC, m.rowid DESC LIMIT ?').all(this.tenant, limit) as Row[])
      .map((r) => ({ ...toRow(r), contactName: String(r.contact_name ?? '') }));
  }
}
