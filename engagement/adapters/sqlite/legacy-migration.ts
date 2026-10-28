// Move a client kit's current loyalty tables (LoyaltyProfile, LoyaltyTransaction,
// Reward, RewardRedemption) onto the ledger without losing or inventing value.
//
// Rules:
// - The legacy spendable balance (LoyaltyProfile.points / .stamps) becomes one
//   opening entry per member, keyed by the legacy profile id, so a rerun is a no-op.
// - Legacy transactions are copied unchanged into an archive table for audit.
// - Where the transaction log does not add up to the stored balance, the member
//   is listed in the report. The stored balance wins; nobody's points are
//   "corrected" silently.

import type { DatabaseSync } from 'node:sqlite';
import type { SqliteEngagement } from './store.ts';

type Row = Record<string, unknown>;

export interface MigrationReport {
  members: number;
  openedPoints: number;
  openedStamps: number;
  pointsCarried: number;
  stampsCarried: number;
  rewardsCopied: number;
  rewardsSkipped: { id: string; reason: string }[];
  redemptionsCopied: number;
  vouchersOutstanding: number;
  mismatches: { profileId: string; storedPoints: number; logSum: number }[];
  archivedTransactions: number;
}

const iso = (v: unknown, fallback: string) => {
  if (v === null || v === undefined || v === '') return fallback;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) return new Date(Number(v)).toISOString();
  const t = Date.parse(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z'));
  return Number.isNaN(t) ? fallback : new Date(t).toISOString();
};
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'reward';

export function migrateLegacyLoyalty(engine: SqliteEngagement, legacy: DatabaseSync, opts: { pointsProgramId: string; stampsProgramId?: string; now: string; /** Map a kit user id to the id accounts are keyed by (the canonical contact). Default: the user id itself. */ subjectOf?: (userId: string) => string }): MigrationReport {
  const db = engine.db;
  db.exec(`CREATE TABLE IF NOT EXISTS eng_legacy_history (
    legacy_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, legacy_table TEXT NOT NULL, account_id TEXT, row_json TEXT NOT NULL, copied_at TEXT NOT NULL)`);
  const report: MigrationReport = { members: 0, openedPoints: 0, openedStamps: 0, pointsCarried: 0, stampsCarried: 0, rewardsCopied: 0, rewardsSkipped: [], redemptionsCopied: 0, vouchersOutstanding: 0, mismatches: [], archivedTransactions: 0 };

  const profiles = legacy.prepare('SELECT * FROM "LoyaltyProfile"').all() as Row[];
  const txByProfile = new Map<string, Row[]>();
  for (const t of legacy.prepare('SELECT * FROM "LoyaltyTransaction" ORDER BY "createdAt"').all() as Row[]) {
    const k = String(t.profileId);
    txByProfile.set(k, [...(txByProfile.get(k) ?? []), t]);
  }
  const archive = db.prepare('INSERT INTO eng_legacy_history (legacy_id, tenant_id, legacy_table, account_id, row_json, copied_at) VALUES (?,?,?,?,?,?) ON CONFLICT(legacy_id) DO NOTHING');
  const accountOfProfile = new Map<string, string>();

  for (const p of profiles) {
    report.members++;
    const pid = String(p.id), userId = String(p.userId);
    const points = Number(p.points), stamps = Number(p.stamps);
    const subject = opts.subjectOf ? opts.subjectOf(userId) : userId;
    const acct = engine.enrol(opts.pointsProgramId, { type: 'contact', id: subject }, undefined, { migrated: true, now: opts.now });
    accountOfProfile.set(pid, acct.id);
    if (points > 0) {
      const d = engine.run(acct.id, { type: 'opening', key: `legacy:points:${pid}`, amount: points, expiresAt: null, note: 'Balance carried over from the previous loyalty table' }, opts.now);
      if (d.outcome === 'applied') { report.openedPoints++; report.pointsCarried += points; }
    }
    if (opts.stampsProgramId && stamps > 0) {
      const s = engine.enrol(opts.stampsProgramId, { type: 'contact', id: subject }, undefined, { migrated: true, now: opts.now });
      const d = engine.run(s.id, { type: 'opening', key: `legacy:stamps:${pid}`, amount: stamps, expiresAt: null, note: 'Stamp card carried over' }, opts.now);
      if (d.outcome === 'applied') { report.openedStamps++; report.stampsCarried += stamps; }
    }
    const txs = txByProfile.get(pid) ?? [];
    const logSum = txs.filter((t) => t.type !== 'stamp').reduce((s, t) => s + Number(t.points), 0);
    if (logSum !== points) report.mismatches.push({ profileId: pid, storedPoints: points, logSum });
    for (const t of txs) {
      const r = archive.run(`LoyaltyTransaction:${t.id}`, engine.tenant, 'LoyaltyTransaction', acct.id, JSON.stringify(t), opts.now);
      report.archivedTransactions += Number(r.changes);
    }
  }

  const insReward = db.prepare(`INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, stock, per_member_limit, available_from, available_until, status, fulfilment, approval_above)
    VALUES (?,?,?,?,?,?,NULL,NULL,NULL,NULL,?, 'code', NULL) ON CONFLICT(id) DO NOTHING`);
  const usedKeys = new Set<string>();
  for (const r of legacy.prepare('SELECT * FROM "Reward" ORDER BY "sortOrder"').all() as Row[]) {
    const cost = Number(r.pointsCost);
    if (!(cost > 0)) { report.rewardsSkipped.push({ id: String(r.id), reason: 'cost is zero; set a price before it can be redeemed' }); continue; }
    let key = slug(String(r.name));
    while (usedKeys.has(key)) key = `${key}-x`;
    usedKeys.add(key);
    const res = insReward.run(`legacy-${r.id}`, engine.tenant, opts.pointsProgramId, key, String(r.name), cost, Number(r.active) ? 'active' : 'paused');
    report.rewardsCopied += Number(res.changes);
  }

  const insRedemption = db.prepare(`INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, at, settled_at)
    VALUES (?,?,?,?,?, ?, ?, NULL, ?, 'legacy-import', NULL, ?, ?) ON CONFLICT(id) DO NOTHING`);
  for (const r of legacy.prepare('SELECT * FROM "RewardRedemption"').all() as Row[]) {
    const acct = accountOfProfile.get(String(r.profileId));
    const rewardRow = db.prepare('SELECT id FROM eng_rewards WHERE id = ?').get(`legacy-${r.rewardId}`);
    if (!acct || !rewardRow) continue;
    const created = iso(r.createdAt, opts.now);
    // The points were spent when the voucher was issued, so an unused voucher is `held` without a hold:
    // staff can still mark it used, and nothing is deducted twice.
    const state = r.status === 'used' ? 'fulfilled' : r.status === 'issued' ? 'held' : 'lapsed';
    const settled = state === 'held' ? null : r.status === 'used' ? iso(r.usedAt, created) : created;
    const res = insRedemption.run(`legacy-${r.id}`, engine.tenant, acct, `legacy-${r.rewardId}`, Number(r.pointsSpent), state, `legacy:redemption:${r.id}`, String(r.code), created, settled);
    report.redemptionsCopied += Number(res.changes);
    if (r.status === 'issued') report.vouchersOutstanding++;
  }
  return report;
}
