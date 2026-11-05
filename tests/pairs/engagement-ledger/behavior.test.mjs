import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';

const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the ledger earns once, refunds, redeems through vouchers and keeps every invariant', () => {
  const r = assertAll(assert, 'same order awards once|earns through the rules once|redemption holds the value|unused voucher lapses|team mode: a small adjustment|solo mode: the owner approves|liability report|randomised|refund|legacy', 10);
  assert.ok(r.pass >= 10);
});

test('the golden vectors and the generated schema module are current', () => {
  assert.ok(engineVectorsCurrent().ok, engineVectorsCurrent().out);
  assert.ok(schemaModuleCurrent().ok, schemaModuleCurrent().out);
});

test('the Node kit routes every loyalty write through the engine and exposes the same function names as before', () => {
  const loyalty = read('client-runtime-adapters/overlays/node/src/lib/loyalty.ts');
  for (const name of ['getLoyaltyConfig', 'setLoyaltyConfig', 'ensureProfile', 'grantWelcomeBonus', 'awardForOrder', 'redeemReward', 'markRedemptionUsed']) assert.match(loyalty, new RegExp(`export (async )?function ${name}\\b`), name);
  assert.match(loyalty, /engine\.redeem\(/);
  assert.match(loyalty, /engine\.useVoucher\(/);
  assert.match(loyalty, /engine\.record\(/);
  for (const route of ['me/loyalty', 'me/redeem', 'me/loyalty/enrol', 'me/erase', 'admin/loyalty', 'admin/engagement', 'cron/engagement-reconcile', 'cron/retention'])
    assert.ok(existsSync(new URL(`client-runtime-adapters/overlays/node/src/app/api/${route}/route.ts`, root)), route);
});

test('the builder copies the locked engine into the kit with its import extensions removed', () => {
  const r = spawnSync('python3', [fileURLToPath(new URL('scripts/upgrade-client-kits.py', root)), '--emit-engine', '/tmp/engagement-emit-' + process.pid], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const info = JSON.parse(r.stdout);
  assert.equal(info.package, 'growth-engagement');
  const store = readFileSync(`/tmp/engagement-emit-${process.pid}/src/lib/engagement/adapters/sqlite/store.ts`, 'utf8');
  assert.match(store, /^\/\* eslint-disable \*\//);
  assert.ok(!/from '\.{1,2}\/[^']*\.ts'/.test(store), 'relative imports have no .ts extension in the kit');
  assert.match(store, /from '\.\.\/\.\.\/packages\/engagement-core\/src\/index'/);
});
