// SQLite adapter (node:sqlite, Node 24). One BEGIN IMMEDIATE transaction per
// command: SQLite then allows a single writer, so two redemptions for the same
// member are decided one after the other, never on the same stale view.

import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { SCHEMA_SQL } from './schema-sql.ts';
import {
  EngagementError, accountEvent, awardToTakeBack, checkRedeem, effectiveTier, refundedEligible, move, voucherCode, adjustmentKey, decide as decideApproval, decideCommand, eventsFor, evaluate, liabilityReport, lookupsFor, openAccount,
  pseudonymToken, requestApproval, requirementFor, retentionPlan, validateProgram, validateRewardSeed,
  type Account, type Activity, type ApprovalRequest, type ApprovalRole, type ApprovalSettings, type ApprovalSubject, type Command, type Decision,
  type DecisionRefusal, type EarnRule, type Redemption, type RedeemRefusal, type Refusal, type Reward, type Entry, type Hold, type LiabilityReport, type Lot, type ProgramConfig, type ProgramPolicy,
} from '../../packages/engagement-core/src/index.ts';

export const schemaSql = () => SCHEMA_SQL;

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v);
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

const toAccount = (r: Row): Account => ({
  id: String(r.id), programId: String(r.program_id), status: r.status as Account['status'],
  balance: num(r.balance), held: num(r.held), debt: num(r.debt),
  totals: { earned: num(r.earned), spent: num(r.spent), expired: num(r.expired), reversed: num(r.reversed), adjusted: num(r.adjusted) },
  lastActivityAt: str(r.last_activity_at), revision: num(r.revision),
});
const toEntry = (r: Row): Entry => ({
  id: String(r.id), accountId: String(r.account_id), kind: r.kind as Entry['kind'], delta: num(r.delta),
  balanceAfter: num(r.balance_after), heldAfter: num(r.held_after), key: String(r.key),
  sourceType: str(r.source_type), sourceId: str(r.source_id), undoes: str(r.undoes), approvalId: str(r.approval_id),
  note: str(r.note), actor: str(r.actor), at: String(r.at), lotEffects: JSON.parse(String(r.lot_effects)),
});
const toLot = (r: Row): Lot => ({
  id: String(r.id), accountId: String(r.account_id), entryId: String(r.entry_id), original: num(r.original), remaining: num(r.remaining),
  earnedAt: String(r.earned_at), expiresAt: str(r.expires_at), state: r.state as Lot['state'],
});
const toHold = (r: Row): Hold => ({
  id: String(r.id), accountId: String(r.account_id), amount: num(r.amount), state: r.state as Hold['state'], key: String(r.key),
  createdAt: String(r.created_at), expiresAt: String(r.expires_at), settledAt: str(r.settled_at),
});

export class SqliteEngagement {
  db: DatabaseSync;
  tenant: string;
  constructor(db: DatabaseSync, tenant = 'local') {
    this.db = db;
    this.tenant = tenant;
  }

  migrate() {
    // Before 0.3 eng_referrals had one row per code and was never written by any kit. An empty table of that shape is replaced.
    const old = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'eng_referrals'").get() as Row | undefined;
    if (old && String(old.sql).includes("'issued'") && num((this.db.prepare('SELECT COUNT(*) AS c FROM eng_referrals').get() as Row).c) === 0) {
      this.db.exec('DROP INDEX IF EXISTS eng_referrals_one_referee; DROP TABLE eng_referrals;');
    }
    // 0.7: eng_referrals gains release and cancel columns and the 'cancelled' state (a CHECK cannot be altered: rebuild, keeping rows).
    const ref = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'eng_referrals'").get() as Row | undefined;
    if (ref && !String(ref.sql).includes("'cancelled'") && String(ref.sql).includes('referee_contact_id TEXT NOT NULL')) {
      this.db.exec(`ALTER TABLE eng_referrals RENAME TO eng_referrals_v06; DROP INDEX IF EXISTS eng_referrals_code; DROP INDEX IF EXISTS eng_referrals_open;`);
      this.db.exec(schemaSql());
      this.db.exec(`INSERT INTO eng_referrals (id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at, qualified_by, rewarded_at)
        SELECT id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at, qualified_by, rewarded_at FROM eng_referrals_v06; DROP TABLE eng_referrals_v06;`);
    }
    this.db.exec(schemaSql());
    // 0.4: refunded_minor on eng_activities (files created by 0.3 lack it).
    const cols = (this.db.prepare('PRAGMA table_info(eng_activities)').all() as Row[]).map((c) => String(c.name));
    if (!cols.includes('refunded_minor')) this.db.exec('ALTER TABLE eng_activities ADD COLUMN refunded_minor INTEGER NOT NULL DEFAULT 0');
    // 0.6: tier-only rewards.
    const rcols = (this.db.prepare('PRAGMA table_info(eng_rewards)').all() as Row[]).map((c) => String(c.name));
    if (!rcols.includes('min_tier')) this.db.exec('ALTER TABLE eng_rewards ADD COLUMN min_tier TEXT');
  }

  private depth = 0;
  /** Stores that own an approval subject (manual activities, referral releases…) settle their request here, in the same transaction. */
  approvalHandlers = new Map<string, (req: ApprovalRequest, now: string) => void>();

  /** One BEGIN IMMEDIATE transaction. Calls made inside another transaction join it, so a failure anywhere rolls back everything. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    this.depth = 1;
    try {
      const out = fn();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth = 0;
    }
  }

  policy(programId: string): ProgramPolicy {
    const c = this.config(programId);
    return { unit: c.unit, expiry: c.expiry, shortfall: c.shortfall, holdMinutes: c.holdMinutes };
  }

  rules(programId: string): EarnRule[] {
    const r = this.db.prepare('SELECT config FROM eng_programs WHERE id = ? AND tenant_id = ?').get(programId, this.tenant) as Row;
    return JSON.parse(String(r.config)).rules;
  }

  addProgram(id: string, config: { key: string; status: string } & Record<string, unknown>, now: string) {
    this.db.prepare('INSERT INTO eng_programs (id, tenant_id, key, config, status, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
      .run(id, this.tenant, config.key, JSON.stringify(config), config.status, now);
  }

  /** Replace a program's configuration. It is validated first; the change applies to future activity only. */
  updateProgram(id: string, config: ProgramConfig, now: string) {
    const bad = validateProgram(config);
    if (bad.length) throw new EngagementError('invalid_program', bad.join('; '));
    const res = this.db.prepare('UPDATE eng_programs SET config = ?, status = ? WHERE id = ? AND tenant_id = ? AND config <> ?').run(JSON.stringify(config), config.status, id, this.tenant, JSON.stringify(config));
    if (Number(res.changes) > 0) this.setMeta(`program-updated:${id}`, now, now);
  }

  getMeta(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM eng_meta WHERE key = ?').get(`${this.tenant}:${key}`) as Row | undefined;
    return r ? String(r.value) : null;
  }

  setMeta(key: string, value: string, now: string) {
    this.db.prepare('INSERT INTO eng_meta (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(`${this.tenant}:${key}`, value, now);
  }

  /** Raise something a person must look at. The same kind and ref is raised once. */
  attention(kind: string, ref: string, detail: Record<string, string | number | null>, now: string) {
    this.db.prepare("INSERT INTO eng_attention (id, tenant_id, kind, ref, detail, state, created_at) VALUES (?,?,?,?,?,'open',?) ON CONFLICT(tenant_id, kind, ref) DO NOTHING")
      .run(randomUUID(), this.tenant, kind, ref, JSON.stringify(detail), now);
  }

  openAttention(): { id: string; kind: string; ref: string; detail: Record<string, unknown>; createdAt: string }[] {
    return (this.db.prepare("SELECT * FROM eng_attention WHERE tenant_id = ? AND state = 'open' ORDER BY created_at, id").all(this.tenant) as Row[])
      .map((r) => ({ id: String(r.id), kind: String(r.kind), ref: String(r.ref), detail: JSON.parse(String(r.detail)), createdAt: String(r.created_at) }));
  }

  resolveAttention(id: string, by: string, resolution: string, now: string): boolean {
    return Number(this.db.prepare("UPDATE eng_attention SET state = 'resolved', resolved_at = ?, resolved_by = ?, resolution = ? WHERE id = ? AND tenant_id = ? AND state = 'open'").run(now, by, resolution.slice(0, 300), id, this.tenant).changes) === 1;
  }

  /** Accounts a subject (contact) holds, one per program. */
  accountsOfSubject(subjectId: string): (Account & { programKey: string })[] {
    return (this.db.prepare("SELECT a.*, p.key AS program_key FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.subject_type = 'contact' AND a.subject_id = ? AND a.tenant_id = ?").all(subjectId, this.tenant) as Row[])
      .map((r) => ({ ...toAccount(r), programKey: String(r.program_key) }));
  }

  /**
   * Take back what an activity earned (a cancelled or refunded order). Each earn entry for
   * the source is undone once. Whatever could not be recovered is raised for a person.
   */
  reverseSource(sourceType: string, sourceId: string, now: string, actor: string): { reversed: number; unrecovered: number; accounts: number } {
    return this.tx(() => {
      this.db.prepare('UPDATE eng_activities SET reversed_at = ? WHERE tenant_id = ? AND source = ? AND activity_id = ? AND reversed_at IS NULL').run(now, this.tenant, sourceType, sourceId);
      const earns = this.db.prepare("SELECT id, account_id, key FROM eng_entries WHERE source_type = ? AND source_id = ? AND kind = 'earn' AND tenant_id = ?").all(sourceType, sourceId, this.tenant) as Row[];
      let reversed = 0, unrecovered = 0;
      const accounts = new Set<string>();
      for (const e of earns) {
        const d = this.runInside(String(e.account_id), { type: 'undo', key: `refund:${String(e.key)}`, targetId: String(e.id), note: `reversed: ${sourceType} ${sourceId}`, actor }, now);
        if (d.outcome === 'applied') { reversed += Math.abs(d.entries[0]?.delta ?? 0); accounts.add(String(e.account_id)); }
        if (d.unrecovered > 0) {
          unrecovered += d.unrecovered;
          this.attention('unrecovered_refund', `${sourceType}:${sourceId}:${String(e.account_id)}`, { account: String(e.account_id), order: sourceId, unrecovered: d.unrecovered }, now);
        }
      }
      return { reversed, unrecovered, accounts: accounts.size };
    });
  }

  /**
   * Record a refund of part or all of an activity and take back the matching share of what it earned (engine: refunds.ts).
   * The same refund key twice changes nothing. When the refunds reach the total, everything it earned is taken back and the
   * activity no longer counts for tiers. Whatever could not be recovered is raised for a person.
   */
  refundSource(input: { sourceType: string; sourceId: string; refundKey: string; amountMinor: number; by: string; now: string; totalMinor?: number }):
    { refundedMinor: number; totalMinor: number; refundedEligibleMinor: number; full: boolean; tookBack: number; unrecovered: number; replay: boolean } {
    return this.tx(() => {
      if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new EngagementError('invalid_amount', 'refund amount must be a whole number of cents above 0');
      const key = input.refundKey.trim().slice(0, 120);
      if (!key) throw new EngagementError('invalid_refund', 'a refund reference is required');
      const res = this.db.prepare('INSERT INTO eng_refunds (tenant_id, source, source_id, refund_key, amount_minor, by, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(this.tenant, input.sourceType, input.sourceId, key, input.amountMinor, input.by, input.now);
      const replay = Number(res.changes) === 0;
      const act = this.db.prepare('SELECT MAX(amount_minor) AS amount, MAX(eligible_minor) AS eligible FROM eng_activities WHERE tenant_id = ? AND source = ? AND activity_id = ?').get(this.tenant, input.sourceType, input.sourceId) as Row;
      const totalMinor = act.amount === null ? (input.totalMinor ?? 0) : num(act.amount);
      const eligibleMinor = act.eligible === null ? totalMinor : num(act.eligible);
      const refundedMinor = Math.min(totalMinor || Infinity, num((this.db.prepare('SELECT COALESCE(SUM(amount_minor),0) AS s FROM eng_refunds WHERE tenant_id = ? AND source = ? AND source_id = ?').get(this.tenant, input.sourceType, input.sourceId) as Row).s));
      const share = { totalMinor, eligibleMinor, refundedMinor };
      const refEligible = refundedEligible(share);
      const full = totalMinor > 0 && refundedMinor >= totalMinor;
      this.db.prepare('UPDATE eng_activities SET refunded_minor = ?, reversed_at = CASE WHEN ? THEN COALESCE(reversed_at, ?) ELSE reversed_at END WHERE tenant_id = ? AND source = ? AND activity_id = ?')
        .run(refEligible, full ? 1 : 0, input.now, this.tenant, input.sourceType, input.sourceId);
      let tookBack = 0, unrecovered = 0;
      for (const e of this.db.prepare("SELECT id, account_id, key, delta FROM eng_entries WHERE source_type = ? AND source_id = ? AND kind = 'earn' AND tenant_id = ?").all(input.sourceType, input.sourceId, this.tenant) as Row[]) {
        const undone = num((this.db.prepare('SELECT COALESCE(SUM(ABS(delta)),0) AS s FROM eng_entries WHERE undoes = ?').get(String(e.id)) as Row).s);
        const unrec = num((this.db.prepare("SELECT COALESCE(SUM(json_extract(detail, '$.unrecovered')),0) AS s FROM eng_attention WHERE tenant_id = ? AND kind = 'unrecovered_refund' AND ref LIKE ?").get(this.tenant, `${input.sourceType}:${input.sourceId}:${String(e.account_id)}%`) as Row).s);
        const amount = awardToTakeBack(num(e.delta), undone + unrec, share);
        if (amount <= 0) continue;
        const d = this.runInside(String(e.account_id), { type: 'undo', key: `refund:${String(e.key)}:${key}`, targetId: String(e.id), amount, note: `refund ${key}: ${input.sourceType} ${input.sourceId}`, actor: input.by }, input.now);
        if (d.outcome === 'applied') tookBack += amount - d.unrecovered;
        if (d.unrecovered > 0) {
          unrecovered += d.unrecovered;
          this.attention('unrecovered_refund', `${input.sourceType}:${input.sourceId}:${String(e.account_id)}:${key}`, { account: String(e.account_id), order: input.sourceId, unrecovered: d.unrecovered }, input.now);
        }
      }
      return { refundedMinor, totalMinor, refundedEligibleMinor: refEligible, full, tookBack, unrecovered, replay };
    });
  }

  /** Why an activity earned what it earned: the recorded activity, every entry it caused and any refund, for staff. */
  explainSource(sourceType: string, sourceId: string) {
    const activities = (this.db.prepare('SELECT v.*, p.key AS program_key FROM eng_activities v JOIN eng_accounts a ON a.id = v.account_id JOIN eng_programs p ON p.id = a.program_id WHERE v.tenant_id = ? AND v.source = ? AND v.activity_id = ?').all(this.tenant, sourceType, sourceId) as Row[])
      .map((r) => ({ program: String(r.program_key), accountId: String(r.account_id), kind: String(r.kind), amountMinor: r.amount_minor === null ? null : num(r.amount_minor), eligibleMinor: r.eligible_minor === null ? null : num(r.eligible_minor), refundedMinor: num(r.refunded_minor), at: String(r.at), reversedAt: str(r.reversed_at) }));
    const entries = (this.db.prepare('SELECT * FROM eng_entries WHERE tenant_id = ? AND source_type = ? AND source_id = ? ORDER BY at, seq').all(this.tenant, sourceType, sourceId) as Row[]).map(toEntry)
      .map((e) => ({ accountId: e.accountId, kind: e.kind, delta: e.delta, note: e.note, actor: e.actor, at: e.at }));
    const refunds = (this.db.prepare('SELECT refund_key, amount_minor, by, at FROM eng_refunds WHERE tenant_id = ? AND source = ? AND source_id = ? ORDER BY at').all(this.tenant, sourceType, sourceId) as Row[])
      .map((r) => ({ reference: String(r.refund_key), amountMinor: num(r.amount_minor), by: String(r.by), at: String(r.at) }));
    const attention = this.openAttention().filter((a) => a.ref.startsWith(`${sourceType}:${sourceId}:`));
    return { activities, entries, refunds, attention };
  }

  /** The member's tier now: the earned tier (eng_tier_states), raised by an active approved override. */
  effectiveTierOf(accountId: string, now: string): { tier: string | null; earned: string | null; override: { tier: string; until: string } | null } {
    const a = this.db.prepare('SELECT program_id FROM eng_accounts WHERE id = ?').get(accountId) as Row | undefined;
    const ladder = a ? this.config(String(a.program_id)).ladder : null;
    const st = this.db.prepare('SELECT tier FROM eng_tier_states WHERE account_id = ?').get(accountId) as Row | undefined;
    const earned = st ? str(st.tier) : null;
    const o = this.db.prepare("SELECT tier, until FROM eng_tier_overrides WHERE account_id = ? AND state = 'active' AND until > ? ORDER BY at DESC LIMIT 1").get(accountId, now) as Row | undefined;
    const override = o ? { tier: String(o.tier), until: String(o.until) } : null;
    if (!ladder) return { tier: null, earned: null, override: null };
    return { ...effectiveTier(ladder, earned, override, now), earned, override };
  }

  config(programId: string): ProgramConfig {
    const r = this.db.prepare('SELECT config FROM eng_programs WHERE id = ? AND tenant_id = ?').get(programId, this.tenant) as Row | undefined;
    if (!r) throw new Error(`unknown program ${programId}`);
    return JSON.parse(String(r.config)) as ProgramConfig;
  }

  /**
   * Find or create the member's account. A new account needs the consent the program asks for
   * and the member's confirmation that they are an adult (H6). Existing members carried over
   * from the old tables are enrolled with `migrated: true`, which skips both and leaves the
   * fields empty so the kit can ask them again.
   */
  enrol(programId: string, subject: { type: 'contact' | 'organization'; id: string }, consent?: { at: string; version: string }, opts: { adultConfirmedAt?: string; migrated?: boolean; now?: string } = {}): Account {
    return this.tx(() => {
      const found = this.db.prepare('SELECT * FROM eng_accounts WHERE program_id = ? AND subject_type = ? AND subject_id = ?').get(programId, subject.type, subject.id) as Row | undefined;
      if (found) return toAccount(found);
      if (!opts.migrated) {
        const c = this.config(programId);
        if (c.enrolment.consentRequired && !consent) throw new EngagementError('consent_required', 'this program needs the member\'s consent before an account is opened');
        if (c.enrolment.adultConfirmationRequired && !opts.adultConfirmedAt) throw new EngagementError('adult_confirmation_required', 'members must confirm they are 18 or older (the parent or guardian enrols for a child)');
      }
      const a = openAccount(randomUUID(), programId);
      this.db.prepare(`INSERT INTO eng_accounts (id, tenant_id, program_id, subject_type, subject_id, status, balance, held, debt, earned, spent, expired, reversed, adjusted, last_activity_at, consent_at, consent_version, opened_at, adult_confirmed_at, revision)
        VALUES (?,?,?,?,?,?,0,0,0,0,0,0,0,0,NULL,?,?,?,?,0)`).run(a.id, this.tenant, programId, subject.type, subject.id, a.status, consent?.at ?? null, consent?.version ?? null, opts.now ?? consent?.at ?? new Date().toISOString(), opts.adultConfirmedAt ?? null);
      return a;
    });
  }

  run(accountId: string, command: Command, now = new Date().toISOString()): Decision {
    return this.tx(() => this.runInside(accountId, command, now));
  }

  /** Evaluate an activity against the program's rules and post every match, atomically. */
  record(accountId: string, activity: Activity, now = activity.at): Decision[] {
    return this.tx(() => {
      const a = this.db.prepare('SELECT program_id FROM eng_accounts WHERE id = ?').get(accountId) as Row;
      this.db.prepare('INSERT INTO eng_activities (tenant_id, account_id, source, activity_id, kind, amount_minor, eligible_minor, at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(this.tenant, accountId, activity.source, activity.id, activity.kind, activity.amountMinor ?? null, activity.eligibleAmountMinor ?? null, activity.at);
      return evaluate(this.rules(String(a.program_id)), activity).map((m) =>
        this.runInside(accountId, { type: 'earn', key: m.key, amount: m.amount, sourceType: activity.source, sourceId: activity.id, note: `rule ${m.ruleId}@${m.ruleVersion}` }, now));
    });
  }

  runInside(accountId: string, command: Command, now: string): Decision {
    const row = this.db.prepare('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?').get(accountId, this.tenant) as Row | undefined;
    if (!row) throw new Error(`no account ${accountId}`);
    const account = toAccount(row);
    const lots = (this.db.prepare("SELECT * FROM eng_lots WHERE account_id = ? AND state = 'open'").all(accountId) as Row[]).map(toLot);
    const holds = (this.db.prepare("SELECT * FROM eng_holds WHERE account_id = ? AND state = 'held'").all(accountId) as Row[]).map(toHold);
    const need = lookupsFor(command);
    const one = (sql: string, ...args: (string | number)[]) => this.db.prepare(sql).get(...args) as Row | undefined;
    const prior = need.entryKey ? one('SELECT * FROM eng_entries WHERE account_id = ? AND key = ?', accountId, need.entryKey) : undefined;
    const priorHold = need.holdKey ? one('SELECT * FROM eng_holds WHERE account_id = ? AND key = ?', accountId, need.holdKey) : undefined;
    const target = need.targetEntryId ? one('SELECT * FROM eng_entries WHERE id = ? AND account_id = ?', need.targetEntryId, accountId) : undefined;
    const targetLots = target ? (this.db.prepare('SELECT * FROM eng_lots WHERE entry_id = ?').all(String(target.id)) as Row[]).map(toLot) : undefined;
    const undone = target ? num((one('SELECT COALESCE(SUM(ABS(delta)),0) AS s FROM eng_entries WHERE undoes = ?', String(target.id)) as Row).s) : undefined;

    const policy = this.policy(account.programId);
    const decision = decideCommand(
      { view: { account, lots, holds }, prior: prior && toEntry(prior), priorHold: priorHold && toHold(priorHold), target: target && toEntry(target), targetLots, alreadyUndone: undone },
      command, { now, policy, newId: () => randomUUID() },
    );
    if (decision.outcome !== 'applied') return decision;
    this.persist(decision, account, now);
    return decision;
  }

  private persist(d: Decision, before: Account, now: string) {
    const a = d.account;
    const res = this.db.prepare(`UPDATE eng_accounts SET status=?, balance=?, held=?, debt=?, earned=?, spent=?, expired=?, reversed=?, adjusted=?, last_activity_at=?, revision=?
      WHERE id=? AND revision=?`).run(a.status, a.balance, a.held, a.debt, a.totals.earned, a.totals.spent, a.totals.expired, a.totals.reversed, a.totals.adjusted, a.lastActivityAt, a.revision, a.id, before.revision);
    if (Number(res.changes) !== 1) throw new Error('stale_revision');
    let seq = num((this.db.prepare('SELECT COALESCE(MAX(seq),0) AS s FROM eng_entries WHERE account_id = ?').get(a.id) as Row).s);
    const insEntry = this.db.prepare(`INSERT INTO eng_entries (id, tenant_id, account_id, seq, kind, delta, balance_after, held_after, key, source_type, source_id, undoes, approval_id, note, actor, lot_effects, at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const e of d.entries) insEntry.run(e.id, this.tenant, a.id, ++seq, e.kind, e.delta, e.balanceAfter, e.heldAfter, e.key, e.sourceType, e.sourceId, e.undoes, e.approvalId, e.note, e.actor, JSON.stringify(e.lotEffects), e.at);
    const upLot = this.db.prepare(`INSERT INTO eng_lots (id, tenant_id, account_id, entry_id, original, remaining, earned_at, expires_at, state) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET remaining = excluded.remaining, state = excluded.state`);
    for (const l of d.lots) upLot.run(l.id, this.tenant, l.accountId, l.entryId, l.original, l.remaining, l.earnedAt, l.expiresAt, l.state);
    const upHold = this.db.prepare(`INSERT INTO eng_holds (id, tenant_id, account_id, amount, state, key, created_at, expires_at, settled_at) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET state = excluded.state, settled_at = excluded.settled_at`);
    for (const h of d.holds) upHold.run(h.id, this.tenant, h.accountId, h.amount, h.state, h.key, h.createdAt, h.expiresAt, h.settledAt);
    const out = this.db.prepare('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING');
    for (const ev of eventsFor(d, { tenant: this.tenant, program: a.programId, now, previousStatus: before.status })) out.run(ev.id, this.tenant, ev.type, JSON.stringify(ev), now);
  }

  // -------------------------------------------------------------------------
  // Approvals (H2). Small adjustments are applied by one person; larger ones wait
  // for a second person (team mode) or for the owner after a cool-off (solo mode).

  private toApproval(r: Row): ApprovalRequest {
    return {
      id: String(r.id), subject: String(r.subject) as ApprovalSubject, accountId: str(r.account_id), amount: num(r.amount), reason: String(r.reason),
      requestedBy: String(r.requested_by), requestedAt: String(r.requested_at), state: String(r.state) as ApprovalRequest['state'],
      decidedBy: str(r.decided_by), decidedAt: str(r.decided_at), lapsesAt: String(r.lapses_at), mode: String(r.mode) as ApprovalRequest['mode'],
      coolOffUntil: str(r.cool_off_until), needs: JSON.parse(String(r.needs)), grants: JSON.parse(String(r.grants)),
    };
  }

  approval(id: string): ApprovalRequest | undefined {
    const r = this.db.prepare('SELECT * FROM eng_approvals WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row | undefined;
    return r ? this.toApproval(r) : undefined;
  }

  saveApproval(a: ApprovalRequest, direct = false) {
    this.db.prepare(`INSERT INTO eng_approvals (id, tenant_id, subject, account_id, amount, reason, requested_by, requested_at, state, decided_by, decided_at, lapses_at, mode, cool_off_until, needs, grants, direct)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET state = excluded.state, decided_by = excluded.decided_by, decided_at = excluded.decided_at, grants = excluded.grants`)
      .run(a.id, this.tenant, a.subject, a.accountId, a.amount, a.reason, a.requestedBy, a.requestedAt, a.state, a.decidedBy, a.decidedAt, a.lapsesAt, a.mode, a.coolOffUntil, JSON.stringify(a.needs), JSON.stringify(a.grants), direct ? 1 : 0);
  }

  private settingsOf(accountId: string): ApprovalSettings {
    const a = this.db.prepare('SELECT program_id FROM eng_accounts WHERE id = ?').get(accountId) as Row;
    return this.config(String(a.program_id)).approvals;
  }

  /**
   * Ask for a manual adjustment. At or below the program's free limit it is applied
   * straight away (reason and actor are still recorded). Above it, a request is created
   * and nothing changes until `decideRequest` approves it.
   */
  requestAdjustment(input: { accountId: string; amount: number; reason: string; by: string; now: string }): { approval: ApprovalRequest; decision: Decision | null } {
    return this.tx(() => {
      const settings = this.settingsOf(input.accountId);
      const req = requestApproval({ id: randomUUID(), subject: 'adjustment', accountId: input.accountId, amount: input.amount, reason: input.reason, requestedBy: input.by, now: input.now, settings });
      if (!requirementFor(settings, 'adjustment', input.amount).required) {
        const done: ApprovalRequest = { ...req, state: 'approved', decidedAt: input.now, needs: [], coolOffUntil: null };
        this.saveApproval(done, true);
        const decision = this.runInside(input.accountId, { type: 'adjust', key: adjustmentKey(done), amount: input.amount, approvalId: done.id, note: done.reason, actor: input.by }, input.now);
        return { approval: done, decision };
      }
      this.saveApproval(req);
      return { approval: req, decision: null };
    });
  }

  /** Approve or decline. An approved adjustment is posted in the same transaction. */
  decideRequest(id: string, input: { by: string; approve: boolean; now: string; role?: ApprovalRole }): { ok: true; approval: ApprovalRequest; decision: Decision | null } | { ok: false; refusal: DecisionRefusal | 'unknown_request' } {
    return this.tx(() => {
      const req = this.approval(id);
      if (!req) return { ok: false as const, refusal: 'unknown_request' as const };
      const r = decideApproval(req, input);
      if (!r.ok) return r;
      this.saveApproval(r.request);
      let decision: Decision | null = null;
      if (r.request.subject === 'redemption' && r.request.state !== 'pending') this.settleRedemptionApproval(r.request, input.now);
      if (r.request.state !== 'pending') this.approvalHandlers.get(r.request.subject)?.(r.request, input.now);
      if (r.request.state === 'approved' && r.request.subject === 'adjustment' && r.request.accountId) {
        decision = this.runInside(r.request.accountId, { type: 'adjust', key: adjustmentKey(r.request), amount: r.request.amount, approvalId: r.request.id, note: r.request.reason, actor: r.request.requestedBy }, input.now);
      }
      return { ok: true as const, approval: r.request, decision };
    });
  }

  pendingApprovals(): ApprovalRequest[] {
    return (this.db.prepare("SELECT * FROM eng_approvals WHERE tenant_id = ? AND state = 'pending' ORDER BY requested_at, id").all(this.tenant) as Row[]).map((r) => this.toApproval(r));
  }

  /** Vouchers still open (set aside or waiting for approval), newest first, with the reward's name. */
  openRedemptions(): (Redemption & { rewardName: string; approvalId: string | null })[] {
    return (this.db.prepare(`SELECT r.*, w.name AS reward_name FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id
      WHERE r.tenant_id = ? AND r.state IN ('held','awaiting_approval') ORDER BY r.at DESC, r.rowid DESC`).all(this.tenant) as Row[])
      .map((r) => ({ ...this.toRedemption(r), rewardName: String(r.reward_name) }));
  }

  /** Solo-mode approvals decided by the requester in the period: the operator's weekly digest. */
  soloDigest(from: string, to: string): ApprovalRequest[] {
    return (this.db.prepare("SELECT * FROM eng_approvals WHERE tenant_id = ? AND mode = 'solo' AND state = 'approved' AND decided_by = requested_by AND decided_at >= ? AND decided_at < ?").all(this.tenant, from, to) as Row[]).map((r) => this.toApproval(r));
  }

  // -------------------------------------------------------------------------
  // Rewards and redemptions. The price always comes from the reward row; a voucher is a
  // hold on the member's value that turns into a spend when staff use the code, and returns
  // to the member by itself if the code is never used.

  /** Mirror a catalogue entry (the kit keeps its own reward list) so redemptions can refer to it. */
  upsertReward(programId: string, r: { key: string; name: string; cost: number; status: 'draft' | 'active' | 'paused' | 'retired'; stock?: number | null; perMemberLimit?: number | null; availableFrom?: string | null; availableUntil?: string | null; approvalAbove?: number | null; fulfilment?: Reward['fulfilment']; restricted?: boolean; cashValue?: boolean; luckBased?: boolean; minTier?: string | null }): Reward {
    return this.tx(() => {
      this.config(programId); // unknown program fails here
      const bad = validateRewardSeed(r).map((m) => `${m.path}: ${m.message}`);
      if (bad.length) throw new EngagementError('invalid_reward', bad.join('; '));
      const id = `rw:${programId}:${r.key}`;
      this.db.prepare(`INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, stock, per_member_limit, available_from, available_until, status, fulfilment, approval_above, min_tier)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(program_id, key) DO UPDATE SET name = excluded.name, cost = excluded.cost, stock = excluded.stock, per_member_limit = excluded.per_member_limit,
          available_from = excluded.available_from, available_until = excluded.available_until, status = excluded.status, fulfilment = excluded.fulfilment, approval_above = excluded.approval_above, min_tier = excluded.min_tier`)
        .run(id, this.tenant, programId, r.key, r.name, r.cost, r.stock ?? null, r.perMemberLimit ?? null, r.availableFrom ?? null, r.availableUntil ?? null, r.status, r.fulfilment ?? 'code', r.approvalAbove ?? null, r.minTier ?? null);
      return this.rewardByKey(programId, r.key)!;
    });
  }

  private toReward(r: Row): Reward {
    return {
      id: String(r.id), programId: String(r.program_id), name: String(r.name), cost: num(r.cost), stock: r.stock === null ? null : num(r.stock),
      perMemberLimit: r.per_member_limit === null ? null : num(r.per_member_limit), availableFrom: str(r.available_from), availableUntil: str(r.available_until),
      status: r.status as Reward['status'], fulfilment: r.fulfilment as Reward['fulfilment'], approvalAbove: r.approval_above === null ? null : num(r.approval_above),
      restricted: num(r.restricted) === 1, cashValue: num(r.cash_value) === 1, luckBased: num(r.luck_based) === 1, minTier: str(r.min_tier),
    };
  }

  rewardByKey(programId: string, key: string): Reward | undefined {
    const r = this.db.prepare('SELECT * FROM eng_rewards WHERE program_id = ? AND key = ? AND tenant_id = ?').get(programId, key, this.tenant) as Row | undefined;
    return r ? this.toReward(r) : undefined;
  }

  private toRedemption(r: Row): Redemption & { approvalId: string | null; note: string | null } {
    return {
      id: String(r.id), accountId: String(r.account_id), rewardId: String(r.reward_id), cost: num(r.cost), state: r.state as Redemption['state'], key: String(r.key),
      holdId: str(r.hold_id), reference: str(r.reference), requestedBy: String(r.requested_by), approvedBy: str(r.approved_by), at: String(r.at), settledAt: str(r.settled_at),
      approvalId: str(r.approval_id), note: str(r.note),
    };
  }

  redemptionsOf(accountId: string) {
    return (this.db.prepare('SELECT * FROM eng_redemptions WHERE account_id = ? ORDER BY at DESC, rowid DESC').all(accountId) as Row[]).map((r) => this.toRedemption(r));
  }

  redemptionByCode(code: string) {
    const r = this.db.prepare('SELECT * FROM eng_redemptions WHERE reference = ?').get(code) as Row | undefined;
    return r ? this.toRedemption(r) : undefined;
  }

  /**
   * Redeem a reward. Returns a voucher in state `held` (value set aside for `voucherMinutes`),
   * or `awaiting_approval` when the cost is above the program's limit. A repeated key returns
   * the same redemption.
   */
  redeem(input: { accountId: string; rewardKey: string; key: string; by: string; now: string; clientPrice?: number; voucherMinutes?: number; codePrefix?: string; random?: () => number }):
    { ok: true; redemption: Redemption & { approvalId: string | null }; approval?: ApprovalRequest; replayed: boolean; clientPriceIgnored: boolean } | { ok: false; refusal: RedeemRefusal | Refusal | 'unknown_reward' | 'key_conflict' } {
    return this.tx(() => {
      const acct = this.db.prepare('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?').get(input.accountId, this.tenant) as Row | undefined;
      if (!acct) throw new Error(`no account ${input.accountId}`);
      const programId = String(acct.program_id);
      const reward = this.rewardByKey(programId, input.rewardKey);
      if (!reward) return { ok: false as const, refusal: 'unknown_reward' as const };
      const prior = this.db.prepare('SELECT * FROM eng_redemptions WHERE account_id = ? AND key = ?').get(input.accountId, input.key) as Row | undefined;
      if (prior) {
        const p = this.toRedemption(prior);
        return p.rewardId === reward.id ? { ok: true as const, redemption: p, replayed: true, clientPriceIgnored: false } : { ok: false as const, refusal: 'key_conflict' as const };
      }
      const config = this.config(programId);
      const live = "('requested','awaiting_approval','held','fulfilled')";
      const memberCount = num((this.db.prepare(`SELECT COUNT(*) AS c FROM eng_redemptions WHERE account_id = ? AND reward_id = ? AND state IN ${live}`).get(input.accountId, reward.id) as Row).c);
      const committed = num((this.db.prepare(`SELECT COUNT(*) AS c FROM eng_redemptions WHERE reward_id = ? AND state IN ${live}`).get(reward.id) as Row).c);
      // Tier-only reward: the member's effective tier (earned, or an approved override) decides, here on the server.
      let tierRanks: { required: number; member: number } | undefined;
      if (reward.minTier && config.ladder) {
        const rank = (k: string | null) => (k === null ? -1 : config.ladder!.tiers.find((t) => t.key === k)?.rank ?? -1);
        tierRanks = { required: rank(reward.minTier) < 0 ? Number.MAX_SAFE_INTEGER : rank(reward.minTier), member: rank(this.effectiveTierOf(input.accountId, input.now).tier) };
      }
      const check = checkRedeem({ reward, programId, now: input.now, memberCount, committed, clientPrice: input.clientPrice, programApprovalAbove: config.approvals.redemptionApprovalAbove, tierRanks });
      if (!check.ok) return { ok: false as const, refusal: check.refusal! };
      const id = randomUUID();
      const base = { id, accountId: input.accountId, rewardId: reward.id, cost: check.cost, key: input.key, requestedBy: input.by, at: input.now };
      if (check.needsApproval) {
        // The reward must be affordable now; the hold is placed once someone approves.
        const a = toAccount(acct);
        if (a.balance - a.held < check.cost) return { ok: false as const, refusal: 'insufficient_value' as const };
        const approval = requestApproval({ id: randomUUID(), subject: 'redemption', accountId: input.accountId, amount: check.cost, reason: `Redeem ${reward.name}`, requestedBy: input.by, now: input.now, settings: config.approvals });
        this.saveApproval(approval);
        this.db.prepare(`INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, approval_id, note, at, settled_at)
          VALUES (?,?,?,?,?,'awaiting_approval',?,NULL,NULL,?,NULL,?,NULL,?,NULL)`).run(id, this.tenant, input.accountId, reward.id, check.cost, input.key, input.by, approval.id, input.now);
        return { ok: true as const, redemption: { ...this.toRedemption(this.db.prepare('SELECT * FROM eng_redemptions WHERE id = ?').get(id) as Row) }, approval, replayed: false, clientPriceIgnored: check.clientPriceIgnored };
      }
      const placed = this.placeHold(base, input);
      if (!placed.ok) return { ok: false as const, refusal: placed.refusal };
      return { ok: true as const, redemption: placed.redemption, replayed: false, clientPriceIgnored: check.clientPriceIgnored };
    });
  }

  private placeHold(base: { id: string; accountId: string; rewardId: string; cost: number; key: string; requestedBy: string; at: string }, o: { now: string; voucherMinutes?: number; codePrefix?: string; random?: () => number }, approval?: { id: string; by: string }) {
    const d = this.runInside(base.accountId, { type: 'hold', key: `redeem:${base.key}`, amount: base.cost, minutes: o.voucherMinutes }, o.now);
    if (d.outcome === 'refused') return { ok: false as const, refusal: d.refusal! };
    const hold = d.holds[0];
    let code = voucherCode(o.codePrefix ?? 'RWD', o.random);
    for (let i = 0; i < 20 && this.db.prepare('SELECT 1 FROM eng_redemptions WHERE reference = ?').get(code); i++) code = voucherCode(o.codePrefix ?? 'RWD', o.random);
    this.db.prepare(`INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, approval_id, note, at, settled_at)
      VALUES (?,?,?,?,?,'held',?,?,?,?,?,?,NULL,?,NULL) ON CONFLICT(id) DO UPDATE SET state = 'held', hold_id = excluded.hold_id, reference = excluded.reference, approved_by = excluded.approved_by`)
      .run(base.id, this.tenant, base.accountId, base.rewardId, base.cost, base.key, hold.id, code, base.requestedBy, approval?.by ?? null, approval?.id ?? null, base.at);
    return { ok: true as const, redemption: this.toRedemption(this.db.prepare('SELECT * FROM eng_redemptions WHERE id = ?').get(base.id) as Row) };
  }

  /** An approval for a redemption was decided: place the hold, or cancel the request. */
  private settleRedemptionApproval(req: ApprovalRequest, now: string) {
    const row = this.db.prepare('SELECT * FROM eng_redemptions WHERE approval_id = ?').get(req.id) as Row | undefined;
    if (!row || row.state !== 'awaiting_approval') return;
    const red = this.toRedemption(row);
    if (req.state !== 'approved') { this.setRedemption(red, 'cancelled', now, 'approval declined'); return; }
    const placed = this.placeHold({ ...red }, { now }, { id: req.id, by: req.decidedBy ?? 'unknown' });
    if (!placed.ok) this.setRedemption(red, 'cancelled', now, `could not place hold: ${placed.refusal}`);
  }

  private setRedemption(r: Redemption, to: Redemption['state'], now: string, note?: string) {
    const next = move(r, to, now);
    this.db.prepare('UPDATE eng_redemptions SET state = ?, settled_at = ?, note = COALESCE(?, note) WHERE id = ?').run(next.state, next.settledAt, note ?? null, r.id);
  }

  /** Staff use a voucher code: the held value becomes a spend. Vouchers issued before the migration have no hold and are only marked used. */
  useVoucher(code: string, input: { by: string; now: string }): { ok: true; redemption: Redemption } | { ok: false; refusal: 'unknown_code' | 'already_used' | 'expired' | 'not_usable' } {
    return this.tx(() => {
      const r = this.redemptionByCode(code.trim().toUpperCase());
      if (!r) return { ok: false as const, refusal: 'unknown_code' as const };
      if (r.state === 'fulfilled') return { ok: false as const, refusal: 'already_used' as const };
      if (r.state !== 'held') return { ok: false as const, refusal: r.state === 'lapsed' ? 'expired' as const : 'not_usable' as const };
      if (r.holdId) {
        const d = this.runInside(r.accountId, { type: 'capture', holdId: r.holdId, key: `spend:${r.id}`, sourceType: 'redemption', sourceId: r.id, actor: input.by }, input.now);
        if (d.outcome === 'refused') {
          if (d.refusal === 'hold_expired' || d.refusal === 'hold_not_open') { this.runInside(r.accountId, { type: 'lapse' }, input.now); this.setRedemption(r, 'lapsed', input.now, 'voucher expired'); return { ok: false as const, refusal: 'expired' as const }; }
          return { ok: false as const, refusal: 'not_usable' as const };
        }
      }
      this.setRedemption(r, 'fulfilled', input.now);
      return { ok: true as const, redemption: this.redemptionByCode(r.reference!)! };
    });
  }

  /** Give the value back before the voucher is used. */
  cancelRedemption(id: string, input: { by: string; now: string }): boolean {
    return this.tx(() => {
      const row = this.db.prepare('SELECT * FROM eng_redemptions WHERE id = ?').get(id) as Row | undefined;
      if (!row) return false;
      const r = this.toRedemption(row);
      if (r.state !== 'held' && r.state !== 'awaiting_approval' && r.state !== 'requested') return false;
      if (r.holdId) this.runInside(r.accountId, { type: 'release', holdId: r.holdId }, input.now);
      this.setRedemption(r, 'cancelled', input.now, `cancelled by ${input.by}`);
      return true;
    });
  }

  /** A used voucher turns out to be wrong: put the value back as a new lot. */
  reverseRedemption(id: string, input: { by: string; now: string }): boolean {
    return this.tx(() => {
      const row = this.db.prepare('SELECT * FROM eng_redemptions WHERE id = ?').get(id) as Row | undefined;
      if (!row) return false;
      const r = this.toRedemption(row);
      const spend = this.db.prepare('SELECT id FROM eng_entries WHERE account_id = ? AND key = ?').get(r.accountId, `spend:${r.id}`) as Row | undefined;
      if (r.state !== 'fulfilled' || !spend) return false;
      const d = this.runInside(r.accountId, { type: 'undo', key: `undo:${r.id}`, targetId: String(spend.id), note: `voucher reversed by ${input.by}`, actor: input.by }, input.now);
      if (d.outcome === 'refused') return false;
      this.setRedemption(r, 'reversed', input.now);
      return true;
    });
  }

  /** Vouchers nobody used: release the value (the ledger lapses the hold) and mark the redemption. Run from the reconcile job. */
  lapseRedemptions(now: string): number {
    const due = this.db.prepare("SELECT DISTINCT account_id FROM eng_holds WHERE state = 'held' AND expires_at <= ? AND tenant_id = ?").all(now, this.tenant) as Row[];
    let n = 0;
    for (const a of due) {
      this.tx(() => {
        this.runInside(String(a.account_id), { type: 'lapse' }, now);
        const rows = this.db.prepare("SELECT r.* FROM eng_redemptions r JOIN eng_holds h ON h.id = r.hold_id WHERE r.account_id = ? AND r.state = 'held' AND h.state = 'lapsed'").all(String(a.account_id)) as Row[];
        for (const row of rows) { this.setRedemption(this.toRedemption(row), 'lapsed', now, 'voucher expired'); n++; }
      });
    }
    return n;
  }

  // -------------------------------------------------------------------------
  // Liability, erasure and retention (H3, H4).

  /** Outstanding value for the client's accountant. Read-only. */
  liabilityReport(programId: string, now: string, costPerUnitMinor?: number): LiabilityReport {
    const accounts = (this.db.prepare('SELECT * FROM eng_accounts WHERE program_id = ? AND tenant_id = ?').all(programId, this.tenant) as Row[]).map(toAccount);
    const lots = (this.db.prepare("SELECT l.* FROM eng_lots l JOIN eng_accounts a ON a.id = l.account_id WHERE a.program_id = ? AND l.state = 'open'").all(programId) as Row[]).map(toLot);
    return liabilityReport({ programId, now, accounts, lots, costPerUnitMinor });
  }

  /**
   * Replace the person's link with a random token and drop consent records. Only
   * closed accounts qualify, and only subject_id and the consent fields change:
   * entries, lots and holds are never touched, so checkAccount() still passes.
   */
  pseudonymize(accountId: string, now: string): boolean {
    return this.tx(() => this.pseudonymizeInside(accountId, now));
  }

  private pseudonymizeInside(accountId: string, now: string): boolean {
    const r = this.db.prepare('SELECT * FROM eng_accounts WHERE id = ? AND tenant_id = ?').get(accountId, this.tenant) as Row | undefined;
    if (!r) throw new Error(`no account ${accountId}`);
    if (r.status !== 'closed') throw new EngagementError('not_closed', 'only a closed account can be pseudonymized');
    if (r.pseudonymized_at) return false;
    this.db.prepare(`UPDATE eng_accounts SET subject_id = ?, consent_at = NULL, consent_version = NULL, adult_confirmed_at = NULL, pseudonymized_at = ? WHERE id = ?`)
      .run(pseudonymToken(() => randomUUID()), now, accountId);
    const ev = accountEvent('engagement.account.pseudonymized.v1', { tenant: this.tenant, program: String(r.program_id), account: accountId, at: now });
    this.db.prepare('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(ev.id, this.tenant, ev.type, JSON.stringify(ev), now);
    return true;
  }

  /** The person asked to be erased: write off what is left, close, and unlink. Safe to repeat. */
  erase(accountId: string, now: string, actor: string): { forfeited: number } {
    return this.tx(() => {
      const before = num((this.db.prepare('SELECT balance FROM eng_accounts WHERE id = ?').get(accountId) as Row).balance);
      this.runInside(accountId, { type: 'forfeit', key: `forfeit:erasure:${accountId}`, reason: 'erasure', actor }, now);
      this.pseudonymizeInside(accountId, now);
      const after = num((this.db.prepare('SELECT balance FROM eng_accounts WHERE id = ?').get(accountId) as Row).balance);
      return { forfeited: before - after };
    });
  }

  /**
   * Monthly job. 18 months without activity: remind (consented members only, once).
   * 24 months: expire what the policy expires, write off the rest, close and unlink.
   * Returns who was reminded and who was closed so the kit can send the reminders.
   */
  retentionSweep(now: string): { reminded: string[]; closed: string[] } {
    const rows = this.db.prepare('SELECT * FROM eng_accounts WHERE tenant_id = ? AND pseudonymized_at IS NULL').all(this.tenant) as Row[];
    const plan = retentionPlan(rows.map((r) => ({
      accountId: String(r.id), status: r.status as Account['status'], referenceAt: str(r.last_activity_at) ?? str(r.opened_at),
      consented: r.consent_at !== null, pseudonymized: false, remindedAt: str(r.reminded_at),
    })), now);
    const reminded: string[] = [], closed: string[] = [];
    for (const step of plan) {
      this.tx(() => {
        const r = this.db.prepare('SELECT * FROM eng_accounts WHERE id = ?').get(step.accountId) as Row;
        if (step.action === 'remind') {
          this.db.prepare('UPDATE eng_accounts SET reminded_at = ? WHERE id = ?').run(now, step.accountId);
          const ev = accountEvent('engagement.account.retention_reminder.v1', { tenant: this.tenant, program: String(r.program_id), account: step.accountId, at: now });
          this.db.prepare('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(ev.id, this.tenant, ev.type, JSON.stringify(ev), now);
          reminded.push(step.accountId);
        } else {
          this.runInside(step.accountId, { type: 'expire' }, now);
          this.runInside(step.accountId, { type: 'forfeit', key: `forfeit:inactivity:${step.accountId}`, reason: 'inactivity', actor: 'retention-sweep' }, now);
          this.pseudonymizeInside(step.accountId, now);
          closed.push(step.accountId);
        }
      });
    }
    return { reminded, closed };
  }

  history(accountId: string) {
    const account = toAccount(this.db.prepare('SELECT * FROM eng_accounts WHERE id = ?').get(accountId) as Row);
    return {
      account,
      entries: (this.db.prepare('SELECT * FROM eng_entries WHERE account_id = ? ORDER BY seq').all(accountId) as Row[]).map(toEntry),
      lots: (this.db.prepare('SELECT * FROM eng_lots WHERE account_id = ?').all(accountId) as Row[]).map(toLot),
      holds: (this.db.prepare('SELECT * FROM eng_holds WHERE account_id = ?').all(accountId) as Row[]).map(toHold),
    };
  }
}
