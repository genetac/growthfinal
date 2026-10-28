// Referrals on the SQLite store (VALUE-REFER-4). A member shares one code. A new customer who uses it
// is checked for fraud signals; after their first qualifying activity each side is paid once, as an
// earn entry keyed by the referral (engine: payoutKeys). Refunding the qualifying activity takes both back.

import { randomUUID } from 'node:crypto';
import {
  fraudSignals, normCode, payoutKeys, referralCode,
  type ActivityKind, type Person, type ReferralPolicy, type ReferralState,
} from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export interface ReferralRow {
  id: string; programId: string; code: string; referrerAccountId: string; referrerContactId: string; refereeContactId: string;
  state: ReferralState; flags: string[]; issuedAt: string; lapsesAt: string | null; qualifiedBy: { kind: string; source: string; activityId: string } | null; rewardedAt: string | null;
}
const toRow = (r: Row): ReferralRow => ({
  id: String(r.id), programId: String(r.program_id), code: String(r.code), referrerAccountId: String(r.referrer_account_id), referrerContactId: String(r.referrer_contact_id),
  refereeContactId: String(r.referee_contact_id), state: String(r.state) as ReferralState, flags: JSON.parse(String(r.flags)), issuedAt: String(r.issued_at), lapsesAt: str(r.lapses_at),
  qualifiedBy: r.qualified_by ? JSON.parse(String(r.qualified_by)) : null, rewardedAt: str(r.rewarded_at),
});

export type JoinRefusal = 'unknown_code' | 'referrals_off' | 'not_enrolled';
export type JoinResult = { ok: true; referral: ReferralRow; replayed: boolean } | { ok: false; refusal: JoinRefusal };

export class ReferralStore {
  engine: SqliteEngagement;
  constructor(engine: SqliteEngagement) { this.engine = engine; }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  policy(programId: string): ReferralPolicy | null {
    const c = this.engine.config(programId);
    return c.status === 'active' ? c.referral ?? null : null;
  }

  /** The member's code to share, created on first request. Null when the program has no referral policy or the account is not active. */
  codeFor(accountId: string, now: string, seed = 'REF', random?: () => number): string | null {
    return this.engine.tx(() => {
      const a = this.db.prepare("SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ? AND subject_type = 'contact'").get(accountId, this.tenant) as Row | undefined;
      if (!a || String(a.status) !== 'active' || !this.policy(String(a.program_id))) return null;
      const known = this.db.prepare('SELECT code FROM eng_referral_codes WHERE account_id = ?').get(accountId) as Row | undefined;
      if (known) return String(known.code);
      let code = referralCode(seed, random);
      for (let i = 0; i < 20 && this.db.prepare('SELECT 1 FROM eng_referral_codes WHERE tenant_id = ? AND code = ?').get(this.tenant, code); i++) code = referralCode(seed, random);
      this.db.prepare('INSERT INTO eng_referral_codes (tenant_id, code, program_id, account_id, contact_id, created_at) VALUES (?,?,?,?,?,?)').run(this.tenant, code, String(a.program_id), accountId, String(a.subject_id), now);
      return code;
    });
  }

  private person(contactId: string): Person {
    const c = this.db.prepare('SELECT id, email_norm, phone_norm FROM eng_contacts WHERE id = ? AND tenant_id = ?').get(contactId, this.tenant) as Row | undefined;
    return { contactId, email: str(c?.email_norm), phone: str(c?.phone_norm) };
  }

  /** Has this person bought, booked or visited before? A referral is for new customers. */
  private knownCustomer(contactId: string): boolean {
    const act = this.db.prepare("SELECT 1 FROM eng_activities v JOIN eng_accounts a ON a.id = v.account_id WHERE a.subject_type = 'contact' AND a.subject_id = ? AND a.tenant_id = ? LIMIT 1").get(contactId, this.tenant);
    const order = this.db.prepare("SELECT 1 FROM eng_contact_links WHERE tenant_id = ? AND contact_id = ? AND source_type = 'order' LIMIT 1").get(this.tenant, contactId);
    return Boolean(act || order);
  }

  /**
   * A new member used a code. The person must already be enrolled in the code's program. Fraud signals
   * (self-referral, same e-mail or phone, an existing customer) block the referral for good; a person can
   * be referred only once per program, so a repeat returns the first outcome.
   */
  join(input: { code: string; refereeContactId: string; now: string }): JoinResult {
    return this.engine.tx(() => {
      const c = this.db.prepare('SELECT * FROM eng_referral_codes WHERE tenant_id = ? AND code = ?').get(this.tenant, normCode(input.code)) as Row | undefined;
      if (!c) return { ok: false as const, refusal: 'unknown_code' as const };
      const programId = String(c.program_id);
      const policy = this.policy(programId);
      if (!policy) return { ok: false as const, refusal: 'referrals_off' as const };
      const prior = this.db.prepare('SELECT * FROM eng_referrals WHERE program_id = ? AND referee_contact_id = ?').get(programId, input.refereeContactId) as Row | undefined;
      if (prior) return { ok: true as const, referral: toRow(prior), replayed: true };
      const enrolled = this.db.prepare("SELECT 1 FROM eng_accounts WHERE program_id = ? AND subject_type = 'contact' AND subject_id = ? AND status = 'active'").get(programId, input.refereeContactId);
      if (!enrolled) return { ok: false as const, refusal: 'not_enrolled' as const };
      const flags = fraudSignals(this.person(String(c.contact_id)), this.person(input.refereeContactId), false);
      if (this.knownCustomer(input.refereeContactId)) flags.push('existing_customer');
      const id = randomUUID();
      const lapsesAt = policy.lapseDays ? new Date(Date.parse(input.now) + policy.lapseDays * 86_400_000).toISOString() : null;
      this.db.prepare(`INSERT INTO eng_referrals (id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, this.tenant, programId, String(c.code), String(c.account_id), String(c.contact_id), input.refereeContactId, flags.length ? 'blocked' : 'joined', JSON.stringify(flags), input.now, lapsesAt);
      return { ok: true as const, referral: this.get(id)!, replayed: false };
    });
  }

  get(id: string): ReferralRow | undefined {
    const r = this.db.prepare('SELECT * FROM eng_referrals WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
    return r ? toRow(r) : undefined;
  }

  /**
   * The referred person did something. If it is the program's qualifying activity (kind, and at least the
   * minimum eligible amount) before the referral lapsed, both sides are paid once. Returns the referrals paid.
   */
  onActivity(contactId: string, activity: { id: string; source: string; kind: ActivityKind; amountMinor?: number; eligibleAmountMinor?: number }, now: string): ReferralRow[] {
    return this.engine.tx(() => {
      const paid: ReferralRow[] = [];
      for (const r of (this.db.prepare("SELECT * FROM eng_referrals WHERE tenant_id = ? AND referee_contact_id = ? AND state = 'joined'").all(this.tenant, contactId) as Row[]).map(toRow)) {
        if (r.lapsesAt && Date.parse(now) >= Date.parse(r.lapsesAt)) { this.setState(r.id, 'lapsed'); continue; }
        const policy = this.policy(r.programId);
        if (!policy || activity.kind !== policy.qualifyingKind) continue;
        if ((activity.eligibleAmountMinor ?? activity.amountMinor ?? 0) < policy.minAmountMinor) continue;
        this.db.prepare("UPDATE eng_referrals SET state = 'qualified', qualified_by = ? WHERE id = ? AND state = 'joined'").run(JSON.stringify({ kind: activity.kind, source: activity.source, activityId: activity.id }), r.id);
        const keys = payoutKeys({ id: r.id } as never);
        const refereeAccount = this.db.prepare("SELECT id FROM eng_accounts WHERE program_id = ? AND subject_type = 'contact' AND subject_id = ?").get(r.programId, contactId) as Row | undefined;
        for (const [accountId, amount, key, side] of [[r.referrerAccountId, policy.referrerAward, keys.referrer, 'referrer'], [str(refereeAccount?.id), policy.refereeAward, keys.referee, 'referee']] as const) {
          if (amount <= 0) continue;
          const d = accountId ? this.engine.runInside(accountId, { type: 'earn', key, amount, sourceType: 'referral', sourceId: r.id, note: side === 'referrer' ? 'Referral: a friend joined' : 'Referral: welcome' }, now) : null;
          if (!d || d.outcome === 'refused') this.engine.attention('referral_payout_refused', `referral:${r.id}:${side}`, { referral: r.id, side, amount, refusal: d ? String(d.refusal) : 'no_account' }, now);
        }
        this.db.prepare("UPDATE eng_referrals SET state = 'rewarded', rewarded_at = ? WHERE id = ?").run(now, r.id);
        paid.push(this.get(r.id)!);
      }
      return paid;
    });
  }

  /** The qualifying activity was refunded or cancelled: take back both payouts. */
  onReversed(source: string, activityId: string, now: string, actor: string): number {
    return this.engine.tx(() => {
      let n = 0;
      const rows = (this.db.prepare("SELECT * FROM eng_referrals WHERE tenant_id = ? AND state IN ('qualified','rewarded') AND qualified_by IS NOT NULL").all(this.tenant) as Row[]).map(toRow)
        .filter((r) => r.qualifiedBy?.source === source && r.qualifiedBy.activityId === activityId);
      for (const r of rows) {
        this.engine.reverseSource('referral', r.id, now, actor);
        this.setState(r.id, 'reversed');
        n++;
      }
      return n;
    });
  }

  private setState(id: string, state: ReferralState) { this.db.prepare('UPDATE eng_referrals SET state = ? WHERE id = ?').run(state, id); }

  /** Referrals that need nothing from anyone lapse here (nightly job). */
  lapseDue(now: string): number {
    return Number(this.db.prepare("UPDATE eng_referrals SET state = 'lapsed' WHERE tenant_id = ? AND state = 'joined' AND lapses_at IS NOT NULL AND lapses_at <= ?").run(this.tenant, now).changes);
  }

  /** Referrals this member made (member page), newest first. */
  madeBy(accountId: string): ReferralRow[] {
    return (this.db.prepare('SELECT * FROM eng_referrals WHERE referrer_account_id = ? ORDER BY issued_at DESC, rowid DESC').all(accountId) as Row[]).map(toRow);
  }

  /** Admin list with names, newest first. */
  list(limit = 200): (ReferralRow & { referrerName: string; refereeName: string })[] {
    return (this.db.prepare(`SELECT r.*, a.name AS referrer_name, b.name AS referee_name FROM eng_referrals r
      LEFT JOIN eng_contacts a ON a.id = r.referrer_contact_id LEFT JOIN eng_contacts b ON b.id = r.referee_contact_id
      WHERE r.tenant_id = ? ORDER BY r.issued_at DESC, r.rowid DESC LIMIT ?`).all(this.tenant, limit) as Row[])
      .map((r) => ({ ...toRow(r), referrerName: String(r.referrer_name ?? ''), refereeName: String(r.referee_name ?? '') }));
  }
}
