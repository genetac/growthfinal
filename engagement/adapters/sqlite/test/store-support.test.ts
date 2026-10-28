import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
function fresh() {
  const e = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  e.migrate();
  e.addProgram('prog', blueprintFor('restaurant', { mode: 'team' }).programs[0], NOW);
  const a = e.enrol('prog', { type: 'contact', id: 'c1' }, { at: NOW, version: 'v1' }, { adultConfirmedAt: NOW, now: NOW });
  return { e, a };
}

test('reversing an order takes its earnings back once and raises what could not be recovered', () => {
  const { e, a } = fresh();
  e.run(a.id, { type: 'earn', key: 'earn:orders:o1:r', amount: 100, sourceType: 'orders', sourceId: 'o1' }, NOW);
  e.run(a.id, { type: 'earn', key: 'earn:orders:o2:r', amount: 20, sourceType: 'orders', sourceId: 'o2' }, '2026-06-01T10:00:00.000Z'); // later: lots are drawn oldest first
  const h = e.run(a.id, { type: 'hold', key: 'h', amount: 90 }, '2026-06-01T10:01:00.000Z').holds[0];
  e.run(a.id, { type: 'capture', holdId: h.id, key: 'spend:h' }, '2026-06-01T10:02:00.000Z');
  const r = e.reverseSource('orders', 'o1', NOW, 'admin');
  assert.deepEqual(r, { reversed: 10, unrecovered: 90, accounts: 1 });
  assert.deepEqual(e.reverseSource('orders', 'o1', NOW, 'admin'), { reversed: 0, unrecovered: 0, accounts: 0 }, 'repeating changes nothing');
  assert.deepEqual(e.reverseSource('orders', 'no-such-order', NOW, 'admin'), { reversed: 0, unrecovered: 0, accounts: 0 });
  const open = e.openAttention();
  assert.equal(open.length, 1);
  assert.deepEqual([open[0].kind, open[0].detail.unrecovered], ['unrecovered_refund', 90]);
  assert.equal(e.resolveAttention(open[0].id, 'owner', 'asked the customer to pay the difference', NOW), true);
  assert.equal(e.resolveAttention(open[0].id, 'owner', 'again', NOW), false);
  assert.deepEqual(e.openAttention(), []);
  assert.deepEqual(checkAccount({ ...e.history(a.id), shortfall: 'block' }), []);
});

test('meta values and program updates', () => {
  const { e } = fresh();
  assert.equal(e.getMeta('x'), null);
  e.setMeta('x', '1', NOW);
  e.setMeta('x', '2', NOW);
  assert.equal(e.getMeta('x'), '2');
  const cfg = e.config('prog');
  assert.throws(() => e.updateProgram('prog', { ...cfg, key: 'BAD KEY' }, NOW), /key/);
  e.updateProgram('prog', { ...cfg, name: 'Taškai' }, NOW);
  assert.equal(e.config('prog').name, 'Taškai');
  assert.equal(e.getMeta('program-updated:prog'), NOW);
  e.updateProgram('prog', { ...e.config('prog') }, '2026-07-01T00:00:00.000Z');
  assert.equal(e.getMeta('program-updated:prog'), NOW, 'an identical config is not an update');
});
