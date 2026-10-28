// Runs on real PostgreSQL compiled to WebAssembly (PGlite), as a non-owner role
// with row-level security forced, so isolation is tested in the database itself.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { PgEngagement, rolesSql, schemaSql } from '../store.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const A = '0a0a0a0a-0000-4000-8000-00000000000a';
const B = '0b0b0b0b-0000-4000-8000-00000000000b';
const PA = '1a1a1a1a-0000-4000-8000-00000000000a';
const PB = '1b1b1b1b-0000-4000-8000-00000000000b';
const NOW = '2026-06-01T10:00:00.000Z';

let pg: PGlite;
let eng: PgEngagement;
let accA: string;
let accB: string;

before(async () => {
  pg = new PGlite();
  await pg.exec(schemaSql());
  await pg.exec(rolesSql());
  await pg.exec('set role eng_app'); // everything below runs as the runtime role
  eng = new PgEngagement(pg);
  const program = blueprintFor('retail').programs[0];
  await eng.addProgram(A, PA, program);
  await eng.addProgram(B, PB, program);
  accA = (await eng.enrol(A, PA, { type: 'contact', id: 'same-customer-id' })).id;
  accB = (await eng.enrol(B, PB, { type: 'contact', id: 'same-customer-id' })).id;
});

test('the runtime role is not the owner and cannot bypass row-level security', async () => {
  const { rows } = await pg.query<{ rolbypassrls: boolean; owner: string }>(
    "select r.rolbypassrls, (select tableowner from pg_tables where tablename = 'eng_entries') as owner from pg_roles r where r.rolname = current_user");
  assert.equal(rows[0].rolbypassrls, false);
  assert.notEqual(rows[0].owner, 'eng_app');
});

test('without a tenant in the transaction nothing is visible or writable', async () => {
  const { rows } = await pg.query('select count(*)::int as c from eng_accounts');
  assert.equal((rows[0] as { c: number }).c, 0);
  await assert.rejects(pg.query(`insert into eng_programs (id, tenant_id, key, config, status) values (gen_random_uuid(), $1, 'x', '{}', 'draft')`, [A]), /row-level security/);
});

test('a full earn, hold, spend and refund cycle balances inside one tenant', async () => {
  await eng.run(A, accA, { type: 'earn', key: 'earn:orders:o1:purchase-spend', amount: 120, sourceType: 'orders', sourceId: 'o1' }, NOW);
  assert.equal((await eng.run(A, accA, { type: 'earn', key: 'earn:orders:o1:purchase-spend', amount: 120, sourceType: 'orders', sourceId: 'o1' }, NOW)).outcome, 'replayed');
  const h = (await eng.run(A, accA, { type: 'hold', key: 'r1', amount: 100 }, NOW)).holds[0];
  assert.equal((await eng.run(A, accA, { type: 'hold', key: 'r2', amount: 30 }, NOW)).refusal, 'insufficient_value');
  await eng.run(A, accA, { type: 'capture', holdId: h.id, key: 'spend:r1' }, NOW);
  const hist = await eng.history(A, accA);
  const earn = hist.entries.find((e) => e.kind === 'earn')!;
  const refund = await eng.run(A, accA, { type: 'undo', key: 'refund:o1', targetId: earn.id }, NOW);
  assert.equal(refund.unrecovered, 100);
  const after = await eng.history(A, accA);
  assert.equal(after.account.balance, 0);
  assert.deepEqual(checkAccount({ ...after, shortfall: 'block' }), []);
});

test('tenant B cannot read, change or post against tenant A', async () => {
  await assert.rejects(eng.run(B, accA, { type: 'earn', key: 'x', amount: 5, sourceType: 'm', sourceId: 'm' }, NOW), /account_not_found/);
  const seen = await eng.inTenant(B, async () => (await pg.query('select count(*)::int as c from eng_entries where account_id = $1', [accA])).rows[0] as { c: number });
  assert.equal(seen.c, 0);
  await assert.rejects(eng.inTenant(B, () => pg.query(
    `insert into eng_entries (id, tenant_id, account_id, seq, kind, delta, balance_after, held_after, key, lot_effects, at) values (gen_random_uuid(), $1, $2, 99, 'earn', 1, 1, 0, 'forged', '[]', now())`, [A, accA])), /row-level security/);
  // B's own account with the same customer id is independent.
  await eng.run(B, accB, { type: 'earn', key: 'earn:orders:o1:purchase-spend', amount: 7, sourceType: 'orders', sourceId: 'o1' }, NOW);
  assert.equal((await eng.history(B, accB)).account.balance, 7);
});

test('ledger rows cannot be updated or deleted', async () => {
  await assert.rejects(eng.inTenant(A, () => pg.query('update eng_entries set delta = 1000')), /permission denied|append-only/);
  await assert.rejects(eng.inTenant(A, () => pg.query('delete from eng_entries')), /permission denied|append-only/);
  // Even the table owner is stopped by the trigger.
  await pg.exec('reset role');
  try {
    await assert.rejects(pg.query('update eng_entries set delta = 1000'), /append-only/);
  } finally {
    await pg.exec('set role eng_app');
  }
});

test('self-approval is refused by the database as well as by the engine', async () => {
  await assert.rejects(eng.inTenant(A, () => pg.query(
    `insert into eng_approvals (id, tenant_id, subject, account_id, amount, reason, requested_by, requested_at, state, decided_by, decided_at, lapses_at)
     values (gen_random_uuid(), $1, 'adjustment', $2, 10, 'goodwill', 'u1', now(), 'approved', 'u1', now(), now() + interval '14 days')`, [A, accA])), /check constraint/);
});
