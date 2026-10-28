// Tiers on the SQLite store (VALUE-TIERS-3). The tier is a pure function of recorded activity
// (engine: evaluateTier); this store only supplies the snapshot and remembers the outcome.

import { randomUUID } from 'node:crypto';
import { currentPeriodEnd, evaluateTier, type Ladder, type Snapshot, type Tier } from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => Number(v ?? 0);

export interface TierView {
  ladder: Ladder;
  tier: Tier | null;
  /** A downgrade waiting for the period end. */
  pending: { tier: Tier | null; at: string } | null;
  next: { tier: Tier; missing: number } | null;
  periodEndsAt: string;
  measure: number;
}

export class TierStore {
  engine: SqliteEngagement;
  constructor(engine: SqliteEngagement) { this.engine = engine; }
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
        this.change(accountId, current, r.tier, r.change === 'down' && rolled ? 'period_end' : reason, now);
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
      return { ladder, tier: byKey(tier), pending: pendingAt ? { tier: byKey(pendingTier), at: pendingAt } : null, next, periodEndsAt: endsAt, measure };
    });
  }

  private change(accountId: string, from: string | null, to: string | null, reason: string, now: string) {
    if (from === to) return;
    this.db.prepare('INSERT INTO eng_tier_changes (id, tenant_id, account_id, from_tier, to_tier, reason, at) VALUES (?,?,?,?,?,?,?)').run(randomUUID(), this.tenant, accountId, from, to, reason, now);
    const ev = { id: randomUUID(), type: 'engagement.tier_changed', tenant: this.tenant, accountId, from, to, reason, at: now };
    this.db.prepare('INSERT INTO eng_outbox (id, tenant_id, type, payload, created_at) VALUES (?,?,?,?,?)').run(ev.id, this.tenant, ev.type, JSON.stringify(ev), now);
  }

  /** Re-evaluate every active account of programs with a ladder (nightly job): applies downgrades whose period ended. */
  evaluateAll(now: string): { evaluated: number; changed: number } {
    const before = num((this.db.prepare('SELECT COUNT(*) AS c FROM eng_tier_changes WHERE tenant_id = ?').get(this.tenant) as Row).c);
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
