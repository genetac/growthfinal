// Tiers on the SQLite store (VALUE-TIERS-3). The tier is a pure function of recorded activity
// (engine: evaluateTier); this store only supplies the snapshot and remembers the outcome.

import { randomUUID } from 'node:crypto';
import { EngagementError, boostFor, currentPeriodEnd, evaluateTier, requestApproval, thankYousFor, type ApprovalRequest, type Ladder, type Snapshot, type Tier } from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => Number(v ?? 0);

export interface TierView {
  ladder: Ladder;
  /** The tier that counts (earned, or raised by an approved override). */
  tier: Tier | null;
  /** The tier earned from activity. */
  earned: Tier | null;
  override: { tier: Tier; until: string } | null;
  /** A downgrade waiting for the period end. */
  pending: { tier: Tier | null; at: string } | null;
  next: { tier: Tier; missing: number } | null;
  periodEndsAt: string;
  measure: number;
}

export interface OverrideRow { id: string; accountId: string; tier: string; until: string; reason: string; approvalId: string | null; state: string; by: string; at: string; decidedBy: string | null; decidedAt: string | null }
const toOverride = (r: Row): OverrideRow => ({ id: String(r.id), accountId: String(r.account_id), tier: String(r.tier), until: String(r.until), reason: String(r.reason), approvalId: str(r.approval_id), state: String(r.state), by: String(r.by), at: String(r.at), decidedBy: str(r.decided_by), decidedAt: str(r.decided_at) });

export class TierStore {
  engine: SqliteEngagement;
  constructor(engine: SqliteEngagement) {
    this.engine = engine;
    engine.approvalHandlers.set('tier_override', (req, now) => this.settleOverride(req, now));
  }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  /** Activity in the ladder's window: value earned (net of refunds), eligible spend and visits. Refunded activity does not count. */
  snapshot(accountId: string, ladder: Ladder, now: string): Snapshot {
    const from = ladder.windowDays === null ? '0000' : new Date(Date.parse(now) - ladder.windowDays * 86_400_000).toISOString();
    const earned = this.db.prepare(`SELECT COALESCE(SUM(e.delta),0) AS v FROM eng_entries e WHERE e.account_id = ? AND e.at >= ? AND e.at <= ?
      AND (e.kind = 'earn' OR (e.kind = 'reverse' AND e.undoes IN (SELECT id FROM eng_entries WHERE account_id = ? AND kind = 'earn')))`).get(accountId, from, now, accountId) as Row;
    const act = this.db.prepare(`SELECT COALESCE(SUM(MAX(0, COALESCE(eligible_minor, amount_minor, 0) - refunded_minor)),0) AS spend, COUNT(*) AS visits FROM eng_activities
      WHERE account_id = ? AND at >= ? AND at <= ? AND reversed_at IS NULL`).get(accountId, from, now) as Row;
    return { valueEarned: Math.max(0, num(earned.v)), spendMinor: num(act.spend), visits: num(act.visits), at: now };
  }

  private ladderOf(accountId: string): { ladder: Ladder | null; openedAt: string | null } {
    const a = this.db.prepare('SELECT program_id, opened_at, status FROM eng_accounts WHERE id = ? AND tenant_id = ?').get(accountId, this.tenant) as Row | undefined;
    if (!a) throw new Error(`no account ${accountId}`);
    return { ladder: this.engine.config(String(a.program_id)).ladder ?? null, openedAt: str(a.opened_at) };
  }

  /** The stored result, without recomputing. */
  stored(accountId: string): { tier: string | null; periodEndsAt: string; pendingTier: string | null; pendingAt: string | null } | null {
    const r = this.db.prepare('SELECT * FROM eng_tier_states WHERE account_id = ?').get(accountId) as Row | undefined;
    return r ? { tier: str(r.tier), periodEndsAt: String(r.period_ends_at), pendingTier: str(r.pending_tier), pendingAt: str(r.pending_at) } : null;
  }

  /**
   * Recompute the member's tier now. Moving up applies at once. Moving down applies at once with
   * `immediate`, or waits for the end of the current period with `period_end`. Returns null when the
   * program has no ladder.
   */
  evaluate(accountId: string, now: string, reason = 'activity'): TierView | null {
    return this.engine.tx(() => {
      const { ladder, openedAt } = this.ladderOf(accountId);
      if (!ladder || ladder.tiers.length === 0) return null;
      const st = this.db.prepare('SELECT * FROM eng_tier_states WHERE account_id = ?').get(accountId) as Row | undefined;
      const start = st ? String(st.period_start) : (openedAt ?? now);
      const endsAt = currentPeriodEnd(start, ladder.periodMonths, now);
      const rolled = st ? Date.parse(String(st.period_ends_at)) <= Date.parse(now) : false;
      let current = st ? str(st.tier) : null;
      if (current !== null && !ladder.tiers.some((t) => t.key === current)) { this.change(accountId, current, null, 'ladder_change', now); current = null; }
      const snap = this.snapshot(accountId, ladder, now);
      // A period that ended since the last look applies a waiting downgrade now.
      const r = evaluateTier(ladder, snap, current, rolled ? null : endsAt);
      let tier = current, pendingTier: string | null = null, pendingAt: string | null = null;
      if (r.change === 'up' || (r.change === 'down' && Date.parse(r.effectiveAt) <= Date.parse(now))) {
        const why = r.change === 'down' && rolled ? 'period_end' : reason;
        this.change(accountId, current, r.tier, why, now);
        if (r.change === 'up') this.thank(accountId, ladder, current, r.tier, now);
        // Lost straight away because activity was refunded (not because a period ended): thank-yous paid this period go back.
        if (r.change === 'down' && why !== 'period_end') this.unthank(accountId, ladder, r.tier, start, now);
        tier = r.tier;
      } else if (r.change === 'down') {
        pendingTier = r.tier; pendingAt = r.effectiveAt;
      }
      this.db.prepare(`INSERT INTO eng_tier_states (account_id, tenant_id, tier, period_start, period_ends_at, pending_tier, pending_at, updated_at) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(account_id) DO UPDATE SET tier = excluded.tier, period_ends_at = excluded.period_ends_at, pending_tier = excluded.pending_tier, pending_at = excluded.pending_at, updated_at = excluded.updated_at`)
        .run(accountId, this.tenant, tier, start, endsAt, pendingTier, pendingAt, now);
      const byKey = (k: string | null) => (k === null ? null : ladder.tiers.find((t) => t.key === k) ?? null);
      const next = r.toNext ? { tier: byKey(r.toNext.tier)!, missing: r.toNext.missing } : null;
      const measure = ladder.basis === 'value_earned' ? snap.valueEarned : ladder.basis === 'spend_minor' ? snap.spendMinor : snap.visits;
      const eff = this.engine.effectiveTierOf(accountId, now);
      return { ladder, tier: byKey(eff.tier), earned: byKey(tier), override: eff.override && byKey(eff.override.tier) ? { tier: byKey(eff.override.tier)!, until: eff.override.until } : null, pending: pendingAt ? { tier: byKey(pendingTier), at: pendingAt } : null, next, periodEndsAt: endsAt, measure };
    });
  }

  private change(accountId: string, from: string | null, to: string | null, reason: string, now: string, force = false) {
    if (from === to && !force) return;
    this.db.prepare('INSERT INTO eng_tier_changes (id, tenant_id, account_id, from_tier, to_tier, reason, at) VALUES (?,?,?,?,?,?,?)').run(randomUUID(), this.tenant, accountId, from, to, reason, now);
    const ev = { id: randomUUID(), type: 'engagement.tier_changed', tenant: this.tenant, accountId, from, to, reason, at: now };
    this.db.prepare('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?)').run(ev.id, this.tenant, ev.type, JSON.stringify(ev), now);
  }

  private thank(accountId: string, ladder: Ladder, from: string | null, to: string | null, now: string) {
    for (const t of thankYousFor(ladder, from, to)) {
      const d = this.engine.runInside(accountId, { type: 'earn', key: `thanks:${accountId}:${t.tier}`, amount: t.amount, sourceType: 'tier', sourceId: `${accountId}:${t.tier}`, note: `Thank you for reaching ${ladder.tiers.find((x) => x.key === t.tier)?.name ?? t.tier}` }, now);
      if (d.outcome === 'refused') this.engine.attention('tier_thank_you_refused', `${accountId}:${t.tier}`, { account: accountId, tier: t.tier, refusal: String(d.refusal) }, now);
    }
  }

  private unthank(accountId: string, ladder: Ladder, to: string | null, periodStart: string, now: string) {
    const rank = (k: string | null) => (k === null ? -1 : ladder.tiers.find((t) => t.key === k)?.rank ?? -1);
    for (const t of ladder.tiers.filter((x) => x.rank > rank(to))) {
      const e = this.db.prepare("SELECT id FROM eng_entries WHERE account_id = ? AND key = ? AND kind = 'earn' AND at >= ?").get(accountId, `thanks:${accountId}:${t.key}`, periodStart) as Row | undefined;
      if (!e) continue;
      const d = this.engine.runInside(accountId, { type: 'undo', key: `unthanks:${String(e.id)}`, targetId: String(e.id), note: `Tier ${t.name} lost after a refund`, actor: 'system' }, now);
      if (d.unrecovered > 0) this.engine.attention('unrecovered_refund', `tier:${accountId}:${t.key}`, { account: accountId, tier: t.key, unrecovered: d.unrecovered }, now);
    }
  }

  /**
   * Extra points on what an activity earned, for the tier the member holds when it is recorded (call before evaluate).
   * Posted as its own entry with the activity as source, so a refund takes back the same share of it. Once per activity.
   */
  boost(accountId: string, activity: { source: string; id: string }, now: string): number {
    return this.engine.tx(() => {
      const a = this.db.prepare("SELECT program_id, status FROM eng_accounts WHERE id = ? AND tenant_id = ?").get(accountId, this.tenant) as Row | undefined;
      if (!a || String(a.status) !== 'active') return 0;
      const ladder = this.engine.config(String(a.program_id)).ladder;
      if (!ladder?.benefits?.boost) return 0;
      const tier = this.engine.effectiveTierOf(accountId, now).tier;
      const base = num((this.db.prepare("SELECT COALESCE(SUM(delta),0) AS s FROM eng_entries WHERE account_id = ? AND source_type = ? AND source_id = ? AND kind = 'earn' AND key NOT LIKE 'boost:%'").get(accountId, activity.source, activity.id) as Row).s);
      const amount = boostFor(ladder, tier, base);
      if (amount <= 0) return 0;
      const pct = ladder.tiers.find((t) => t.key === tier)?.boostPct ?? 0;
      const d = this.engine.runInside(accountId, { type: 'earn', key: `boost:${activity.source}:${activity.id}`, amount, sourceType: activity.source, sourceId: activity.id, note: `Tier ${ladder.tiers.find((t) => t.key === tier)?.name} +${pct}%` }, now);
      return d.outcome === 'applied' ? amount : 0;
    });
  }

  /** Staff ask for a member to hold at least a tier until a date, with a reason. Applied once approved (team or solo rules). */
  requestOverride(input: { accountId: string; tier: string; until: string; reason: string; by: string; now: string }): { override: OverrideRow; approval: ApprovalRequest } {
    return this.engine.tx(() => {
      const a = this.db.prepare("SELECT program_id FROM eng_accounts WHERE id = ? AND tenant_id = ? AND status = 'active'").get(input.accountId, this.tenant) as Row | undefined;
      if (!a) throw new EngagementError('unknown_account', 'no active account');
      const ladder = this.engine.config(String(a.program_id)).ladder;
      const t = ladder?.tiers.find((x) => x.key === input.tier);
      if (!t) throw new EngagementError('unknown_tier', 'unknown tier');
      const until = Date.parse(input.until);
      if (Number.isNaN(until) || until <= Date.parse(input.now) || until > Date.parse(input.now) + 366 * 86_400_000) throw new EngagementError('bad_until', 'the end date must be within the next 12 months');
      if (input.reason.trim().length < 3) throw new EngagementError('reason_required', 'say why');
      const approval = requestApproval({ id: randomUUID(), subject: 'tier_override', accountId: input.accountId, amount: t.rank, reason: `${t.name} until ${input.until.slice(0, 10)}: ${input.reason.trim()}`.slice(0, 300), requestedBy: input.by, now: input.now, settings: this.engine.config(String(a.program_id)).approvals });
      this.engine.saveApproval(approval);
      const id = randomUUID();
      this.db.prepare("INSERT INTO eng_tier_overrides (id, tenant_id, account_id, tier, until, reason, approval_id, state, by, at) VALUES (?,?,?,?,?,?,?,'pending',?,?)")
        .run(id, this.tenant, input.accountId, input.tier, new Date(until).toISOString(), input.reason.trim().slice(0, 300), approval.id, input.by, input.now);
      return { override: this.override(id)!, approval };
    });
  }

  private settleOverride(req: ApprovalRequest, now: string) {
    const o = this.db.prepare("SELECT id, account_id FROM eng_tier_overrides WHERE approval_id = ? AND state = 'pending'").get(req.id) as Row | undefined;
    if (!o) return;
    this.db.prepare('UPDATE eng_tier_overrides SET state = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(req.state === 'approved' ? 'active' : 'declined', req.decidedBy, now, String(o.id));
    if (req.state === 'approved') this.change(String(o.account_id), null, null, 'override', now, true);
  }

  /** Cancel an active override early (the member then holds what they earned). */
  cancelOverride(id: string, by: string, now: string): boolean {
    return Number(this.db.prepare("UPDATE eng_tier_overrides SET state = 'cancelled', decided_by = ?, decided_at = ? WHERE id = ? AND tenant_id = ? AND state IN ('pending','active')").run(by, now, id, this.tenant).changes) === 1;
  }

  override(id: string): OverrideRow | undefined {
    const r = this.db.prepare('SELECT * FROM eng_tier_overrides WHERE id = ?').get(id) as Row | undefined;
    return r ? toOverride(r) : undefined;
  }
  overrides(limit = 100): OverrideRow[] {
    return (this.db.prepare('SELECT * FROM eng_tier_overrides WHERE tenant_id = ? ORDER BY at DESC, rowid DESC LIMIT ?').all(this.tenant, limit) as Row[]).map(toOverride);
  }

  /** Re-evaluate every active account of programs with a ladder (nightly job): applies downgrades whose period ended. */
  evaluateAll(now: string): { evaluated: number; changed: number } {
    const before = num((this.db.prepare('SELECT COUNT(*) AS c FROM eng_tier_changes WHERE tenant_id = ?').get(this.tenant) as Row).c);
    this.db.prepare("UPDATE eng_tier_overrides SET state = 'ended' WHERE tenant_id = ? AND state = 'active' AND until <= ?").run(this.tenant, now);
    let evaluated = 0;
    const accounts = this.db.prepare("SELECT a.id, p.config FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.status = 'active'").all(this.tenant) as Row[];
    for (const a of accounts) {
      const ladder = (JSON.parse(String(a.config)) as { ladder?: Ladder | null }).ladder;
      if (!ladder || !ladder.tiers.length) continue;
      this.evaluate(String(a.id), now, 'period_end');
      evaluated++;
    }
    const after = num((this.db.prepare('SELECT COUNT(*) AS c FROM eng_tier_changes WHERE tenant_id = ?').get(this.tenant) as Row).c);
    return { evaluated, changed: after - before };
  }

  history(accountId: string): { from: string | null; to: string | null; reason: string; at: string }[] {
    return (this.db.prepare('SELECT * FROM eng_tier_changes WHERE account_id = ? ORDER BY at, rowid').all(accountId) as Row[])
      .map((r) => ({ from: str(r.from_tier), to: str(r.to_tier), reason: String(r.reason), at: String(r.at) }));
  }

  /** How many members are in each tier now (admin). */
  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of this.db.prepare("SELECT COALESCE(tier, '') AS t, COUNT(*) AS c FROM eng_tier_states WHERE tenant_id = ? GROUP BY tier").all(this.tenant) as Row[]) out[String(r.t)] = num(r.c);
    return out;
  }
}
