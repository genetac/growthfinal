import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteEngagement } from '../store.ts';
import { migrateLegacyLoyalty } from '../legacy-migration.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-05-01T09:00:00.000Z';
const CONSENT = { at: NOW, version: 'terms-1' };
const ADULT = { adultConfirmedAt: NOW, now: NOW };

function fresh(file = ':memory:') {
  const db = new DatabaseSync(file);
  const e = new SqliteEngagement(db, 'alma');
  e.migrate();
  const [points, stamps] = blueprintFor('restaurant').programs;
  e.addProgram('prog-points', { ...points, expiry: { mode: 'after_days', days: 365 } }, NOW);
  e.addProgram('prog-stamps', stamps, NOW);
  return e;
}

test('an order earns through the rules once; refund and redemption keep the books straight', () => {
  const e = fresh();
  const a = e.enrol('prog-points', { type: 'contact', id: 'user-1' }, CONSENT, ADULT);
  const order = { id: 'ord-1', kind: 'purchase' as const, source: 'orders', at: NOW, amountMinor: 4250, eligibleAmountMinor: 4250 };
  assert.equal(e.record(a.id, order)[0].outcome, 'applied');
  assert.equal(e.record(a.id, order)[0].outcome, 'replayed');
  const h = e.run(a.id, { type: 'hold', key: 'redeem-1', amount: 30 }, NOW).holds[0];
  e.run(a.id, { type: 'capture', holdId: h.id, key: 'spend:redeem-1' }, NOW);
  const earn = e.history(a.id).entries.find((x) => x.kind === 'earn')!;
  const refund = e.run(a.id, { type: 'undo', key: 'refund:ord-1', targetId: earn.id }, NOW);
  assert.equal(refund.unrecovered, 30);
  const h2 = e.history(a.id);
  assert.equal(h2.account.balance, 0);
  assert.deepEqual(checkAccount({ ...h2, shortfall: 'block' }), []);
  const outbox = e.db.prepare('SELECT type FROM eng_outbox ORDER BY created_at, type').all().map((r: any) => r.type);
  assert.ok(outbox.includes('engagement.value.earned.v1') && outbox.includes('engagement.value.spent.v1') && outbox.includes('engagement.value.reversed.v1'));
});

test('history cannot be edited or deleted, even directly in SQL', () => {
  const e = fresh();
  const a = e.enrol('prog-points', { type: 'contact', id: 'user-2' }, CONSENT, ADULT);
  e.run(a.id, { type: 'earn', key: 'k1', amount: 10, sourceType: 'manual', sourceId: 'x' }, NOW);
  assert.throws(() => e.db.exec('UPDATE eng_entries SET delta = 999'), /append-only/);
  assert.throws(() => e.db.exec('DELETE FROM eng_entries'), /append-only/);
});

test('two connections cannot decide on the same balance at the same time', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'eng-')), 'kit.db');
  const one = fresh(file);
  const a = one.enrol('prog-points', { type: 'contact', id: 'user-3' }, CONSENT, ADULT);
  one.run(a.id, { type: 'earn', key: 'k1', amount: 100, sourceType: 'manual', sourceId: 'x' }, NOW);

  const other = new SqliteEngagement(new DatabaseSync(file, { timeout: 0 }), 'alma');
  one.db.exec('BEGIN IMMEDIATE'); // first writer is mid-decision
  assert.throws(() => other.run(a.id, { type: 'hold', key: 'h-b', amount: 70 }, NOW), /locked|busy/i);
  one.db.exec('ROLLBACK');

  assert.equal(one.run(a.id, { type: 'hold', key: 'h-a', amount: 70 }, NOW).outcome, 'applied');
  assert.equal(other.run(a.id, { type: 'hold', key: 'h-b', amount: 70 }, NOW).refusal, 'insufficient_value');
  assert.deepEqual(checkAccount({ ...one.history(a.id), shortfall: 'block' }), []);
});

test('a decision made on a stale view is rejected by the revision check and rolled back', () => {
  const e = fresh();
  const a = e.enrol('prog-points', { type: 'contact', id: 'user-4' }, CONSENT, ADULT);
  e.run(a.id, { type: 'earn', key: 'k1', amount: 10, sourceType: 'manual', sourceId: 'x' }, NOW);
  // policy() is read after the account is loaded and before it is written:
  // simulate another writer slipping in at exactly that moment.
  const original = e.policy.bind(e);
  e.policy = (id: string) => {
    e.db.prepare('UPDATE eng_accounts SET revision = revision + 1 WHERE id = ?').run(a.id);
    return original(id);
  };
  assert.throws(() => e.run(a.id, { type: 'earn', key: 'k2', amount: 5, sourceType: 'manual', sourceId: 'y' }, NOW), /stale_revision/);
  e.policy = original;
  const h = e.history(a.id);
  assert.equal(h.entries.length, 1);
  assert.equal(h.account.balance, 10);
});

function legacyDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE "LoyaltyProfile" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "points" INTEGER NOT NULL DEFAULT 0, "lifetimePoints" INTEGER NOT NULL DEFAULT 0, "stamps" INTEGER NOT NULL DEFAULT 0, "totalStamps" INTEGER NOT NULL DEFAULT 0, "createdAt" DATETIME, "updatedAt" DATETIME);
    CREATE TABLE "LoyaltyTransaction" ("id" TEXT PRIMARY KEY, "profileId" TEXT NOT NULL, "type" TEXT NOT NULL, "points" INTEGER NOT NULL, "orderId" TEXT, "note" TEXT NOT NULL DEFAULT '', "createdAt" DATETIME);
    CREATE TABLE "Reward" ("id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "description" TEXT NOT NULL DEFAULT '', "pointsCost" INTEGER NOT NULL DEFAULT 0, "active" BOOLEAN NOT NULL DEFAULT true, "sortOrder" INTEGER NOT NULL DEFAULT 0, "createdAt" DATETIME);
    CREATE TABLE "RewardRedemption" ("id" TEXT PRIMARY KEY, "profileId" TEXT NOT NULL, "rewardId" TEXT NOT NULL, "pointsSpent" INTEGER NOT NULL, "code" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'issued', "usedAt" DATETIME, "createdAt" DATETIME);
    INSERT INTO "LoyaltyProfile" VALUES ('p1','u1',70,120,3,11,1767225600000,1767225600000), ('p2','u2',15,15,0,0,'2026-01-02 10:00:00','2026-01-02 10:00:00');
    INSERT INTO "LoyaltyTransaction" VALUES ('t1','p1','earn',120,'o1','',1767225600000),('t2','p1','redeem',-50,NULL,'',1767312000000),('t3','p1','stamp',0,'o1','',1767225600000),('t4','p2','earn',10,'o2','',1767312000000);
    INSERT INTO "Reward" VALUES ('r1','Kava','',50,1,1,NULL),('r2','Dovana','',0,1,2,NULL);
    INSERT INTO "RewardRedemption" VALUES ('x1','p1','r1',50,'ALMA-7Q2K','issued',NULL,1767312000000);
  `);
  return db;
}

test('legacy loyalty tables move over without losing or inventing value, and a rerun changes nothing', () => {
  const e = fresh();
  const legacy = legacyDb();
  const r = migrateLegacyLoyalty(e, legacy, { pointsProgramId: 'prog-points', stampsProgramId: 'prog-stamps', now: NOW });
  assert.equal(r.members, 2);
  assert.equal(r.pointsCarried, 85);
  assert.equal(r.stampsCarried, 3);
  assert.equal(r.rewardsCopied, 1);
  assert.equal(r.rewardsSkipped.length, 1);
  assert.equal(r.vouchersOutstanding, 1);
  assert.deepEqual(r.mismatches, [{ profileId: 'p2', storedPoints: 15, logSum: 10 }]);
  assert.equal(r.archivedTransactions, 4);

  const again = migrateLegacyLoyalty(e, legacy, { pointsProgramId: 'prog-points', stampsProgramId: 'prog-stamps', now: NOW });
  assert.deepEqual([again.openedPoints, again.openedStamps, again.rewardsCopied, again.redemptionsCopied, again.archivedTransactions], [0, 0, 0, 0, 0]);

  const total = e.db.prepare('SELECT SUM(balance) AS s FROM eng_accounts WHERE program_id = ?').get('prog-points') as { s: number };
  assert.equal(Number(total.s), 85);
  for (const row of e.db.prepare('SELECT id FROM eng_accounts').all() as { id: string }[]) {
    assert.deepEqual(checkAccount({ ...e.history(row.id), shortfall: 'block' }), []);
  }
});
