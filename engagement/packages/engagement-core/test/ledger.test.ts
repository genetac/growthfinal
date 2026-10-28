import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore, checkAccount, type ProgramPolicy } from '../src/index.ts';

const T0 = '2026-01-01T10:00:00.000Z';
const at = (days: number, minutes = 0) => new Date(Date.parse(T0) + days * 86_400_000 + minutes * 60_000).toISOString();
const policy = (p: Partial<ProgramPolicy> = {}): ProgramPolicy => ({ unit: 'points', expiry: { mode: 'never' }, shortfall: 'block', holdMinutes: 30, ...p });

function setup(p?: Partial<ProgramPolicy>) {
  const s = new MemoryStore(policy(p), () => T0);
  const a = s.open('prog_1');
  const ok = () => assert.deepEqual(checkAccount({ ...s.history(a.id), shortfall: s.policy.shortfall }), []);
  return { s, id: a.id, ok, bal: () => s.accounts.get(a.id)! };
}
const earnCmd = (id: string, amount: number) => ({ type: 'earn' as const, key: `earn:orders:${id}:r1`, amount, sourceType: 'order', sourceId: id });

test('the same order awards once, however often it is replayed', () => {
  const { s, id, ok, bal } = setup();
  assert.equal(s.run(id, earnCmd('o1', 50)).outcome, 'applied');
  assert.equal(s.run(id, earnCmd('o1', 50)).outcome, 'replayed');
  assert.equal(bal().balance, 50);
  ok();
});

test('reusing a key for a different amount is refused, not silently accepted', () => {
  const { s, id } = setup();
  s.run(id, earnCmd('o1', 50));
  const d = s.run(id, earnCmd('o1', 70));
  assert.equal(d.outcome, 'refused');
  assert.equal(d.refusal, 'key_conflict');
});

test('two redemptions cannot together spend more than the member has', () => {
  const { s, id, ok } = setup();
  s.run(id, earnCmd('o1', 100));
  assert.equal(s.run(id, { type: 'hold', key: 'r1', amount: 70 }).outcome, 'applied');
  const second = s.run(id, { type: 'hold', key: 'r2', amount: 40 });
  assert.equal(second.refusal, 'insufficient_value');
  ok();
});

test('hold, capture and release move value correctly', () => {
  const { s, id, ok, bal } = setup();
  s.run(id, earnCmd('o1', 100));
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 60 }).holds[0];
  assert.equal(bal().held, 60);
  assert.equal(s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' }).outcome, 'applied');
  assert.equal(s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' }).outcome, 'replayed');
  assert.deepEqual([bal().balance, bal().held], [40, 0]);
  const h2 = s.run(id, { type: 'hold', key: 'r2', amount: 30 }).holds[0];
  s.run(id, { type: 'release', holdId: h2.id });
  s.run(id, { type: 'release', holdId: h2.id });
  assert.deepEqual([bal().balance, bal().held], [40, 0]);
  ok();
});

test('a lapsed hold cannot be captured', () => {
  const { s, id } = setup();
  s.run(id, earnCmd('o1', 100));
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 60, minutes: 10 }).holds[0];
  assert.equal(s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' }, at(0, 11)).refusal, 'hold_expired');
  s.run(id, { type: 'lapse' }, at(0, 11));
  assert.equal(s.accounts.get(id)!.held, 0);
});

test('refund after spend under block: take back what is left, report the rest', () => {
  const { s, id, ok, bal } = setup();
  const e = s.run(id, earnCmd('o1', 100)).entries[0];
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 80 }).holds[0];
  s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' });
  const d = s.run(id, { type: 'undo', key: 'refund:o1', targetId: e.id });
  assert.equal(d.unrecovered, 80);
  assert.equal(bal().balance, 0);
  assert.equal(bal().debt, 0);
  assert.equal(s.run(id, { type: 'undo', key: 'refund:o1', targetId: e.id }).outcome, 'replayed');
  ok();
});

test('refund after spend under carry_debt: debt is repaid by later earning', () => {
  const { s, id, ok, bal } = setup({ shortfall: 'carry_debt' });
  const e = s.run(id, earnCmd('o1', 100)).entries[0];
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 80 }).holds[0];
  s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' });
  s.run(id, { type: 'undo', key: 'refund:o1', targetId: e.id });
  assert.deepEqual([bal().balance, bal().debt], [-80, 80]);
  s.run(id, earnCmd('o2', 50));
  assert.deepEqual([bal().balance, bal().debt], [-30, 30]);
  s.run(id, earnCmd('o3', 50));
  assert.deepEqual([bal().balance, bal().debt], [20, 0]);
  ok();
});

test('partial refunds never undo more than the original award', () => {
  const { s, id, ok } = setup();
  const e = s.run(id, earnCmd('o1', 100)).entries[0];
  assert.equal(s.run(id, { type: 'undo', key: 'refund:o1:a', targetId: e.id, amount: 40 }).outcome, 'applied');
  assert.equal(s.run(id, { type: 'undo', key: 'refund:o1:b', targetId: e.id, amount: 60 }).outcome, 'applied');
  assert.equal(s.run(id, { type: 'undo', key: 'refund:o1:c', targetId: e.id, amount: 1 }).refusal, 'nothing_to_undo');
  assert.throws(() => {
    const e2 = s.run(id, earnCmd('o2', 10)).entries[0];
    s.run(id, { type: 'undo', key: 'refund:o2', targetId: e2.id, amount: 11 });
  });
  ok();
});

test('expiry removes old value once and never touches value promised to a hold', () => {
  const { s, id, ok, bal } = setup({ expiry: { mode: 'after_days', days: 30 } });
  s.run(id, earnCmd('o1', 100), at(0));
  s.run(id, earnCmd('o2', 50), at(20));
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 70, minutes: 60 * 24 * 30 }, at(29)).holds[0];
  const first = s.run(id, { type: 'expire' }, at(31));
  assert.equal(first.entries.length, 1);
  assert.equal(first.entries[0].delta, -30); // 100 old, 70 shielded by the hold
  assert.equal(s.run(id, { type: 'expire' }, at(31)).entries.length, 0);
  assert.equal(s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' }, at(32)).outcome, 'applied');
  assert.equal(bal().balance, 50);
  s.run(id, { type: 'expire' }, at(51));
  assert.equal(bal().balance, 0);
  ok();
});

test('inactivity expiry clears value after a quiet period', () => {
  const { s, id, bal, ok } = setup({ expiry: { mode: 'inactivity_days', days: 90 } });
  s.run(id, earnCmd('o1', 40), at(0));
  s.run(id, { type: 'expire' }, at(60));
  assert.equal(bal().balance, 40);
  s.run(id, { type: 'expire' }, at(91));
  assert.equal(bal().balance, 0);
  ok();
});

test('closed and suspended members cannot earn or spend, but history stays', () => {
  const { s, id, ok } = setup();
  s.run(id, earnCmd('o1', 100));
  const h = s.run(id, { type: 'hold', key: 'r1', amount: 10 }).holds[0];
  s.run(id, { type: 'status', status: 'suspended' });
  assert.equal(s.run(id, earnCmd('o2', 5)).refusal, 'account_suspended');
  assert.equal(s.run(id, { type: 'capture', holdId: h.id, key: 'spend:r1' }).refusal, 'account_suspended');
  s.run(id, { type: 'release', holdId: h.id });
  s.run(id, { type: 'status', status: 'closed' });
  assert.equal(s.run(id, { type: 'hold', key: 'r2', amount: 1 }).refusal, 'account_closed');
  assert.equal(s.run(id, { type: 'status', status: 'active' }).refusal, 'account_closed');
  assert.equal(s.history(id).entries.length, 1);
  ok();
});

test('adjustments post once per approval and respect the shortfall policy', () => {
  const { s, id, ok, bal } = setup();
  s.run(id, earnCmd('o1', 20));
  assert.equal(s.run(id, { type: 'adjust', key: 'adjust:a1', amount: 15, approvalId: 'a1', note: 'goodwill', actor: 'u2' }).outcome, 'applied');
  assert.equal(s.run(id, { type: 'adjust', key: 'adjust:a1', amount: 15, approvalId: 'a1', note: 'goodwill', actor: 'u2' }).outcome, 'replayed');
  assert.equal(s.run(id, { type: 'adjust', key: 'adjust:a2', amount: -50, approvalId: 'a2', note: 'fix', actor: 'u2' }).refusal, 'insufficient_value');
  s.run(id, { type: 'adjust', key: 'adjust:a3', amount: -35, approvalId: 'a3', note: 'fix', actor: 'u2' });
  assert.equal(bal().balance, 0);
  ok();
});

test('opening balances from an older system keep their own key and do not count as activity', () => {
  const { s, id, ok, bal } = setup();
  s.run(id, { type: 'opening', key: 'legacy:profile:p1', amount: 340, note: 'carried over' });
  assert.equal(s.run(id, { type: 'opening', key: 'legacy:profile:p1', amount: 340 }).outcome, 'replayed');
  assert.equal(bal().lastActivityAt, null);
  assert.equal(bal().balance, 340);
  ok();
});

// Randomised: any sequence of commands keeps every invariant.
function prng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}

for (const shortfall of ['block', 'carry_debt'] as const) {
  test(`randomised command sequences keep every invariant (${shortfall})`, () => {
    const seen = new Set<string>();
    for (let run = 0; run < 40; run++) {
      const rnd = prng(run + 1 + (shortfall === 'block' ? 0 : 1000));
      const { s, id } = setup({ shortfall, expiry: { mode: 'after_days', days: 10 } });
      let day = 0;
      for (let step = 0; step < 120; step++) {
        day += rnd() < 0.3 ? 1 : 0;
        const now = at(day, step);
        const r = rnd();
        const mine = s.history(id);
        const earns = mine.entries.filter((e) => e.delta > 0 && e.kind !== 'reverse');
        const open = mine.holds.filter((h) => h.state === 'held');
        if (r < 0.35) s.run(id, earnCmd(`o${Math.floor(rnd() * 60)}`, 1 + Math.floor(rnd() * 90)), now);
        else if (r < 0.5) s.run(id, { type: 'hold', key: `h${step}`, amount: 1 + Math.floor(rnd() * 80), minutes: 1 + Math.floor(rnd() * 3000) }, now);
        else if (r < 0.62 && open.length) s.run(id, { type: 'capture', holdId: open[Math.floor(rnd() * open.length)].id, key: `c${step}` }, now);
        else if (r < 0.68 && open.length) s.run(id, { type: 'release', holdId: open[0].id }, now);
        else if (r < 0.8 && earns.length) {
          const t = earns[Math.floor(rnd() * earns.length)];
          const done = mine.entries.filter((e) => e.undoes === t.id).reduce((x, e) => x + Math.abs(e.delta), 0);
          const left = Math.abs(t.delta) - done;
          if (left > 0) s.run(id, { type: 'undo', key: `u${step}`, targetId: t.id, amount: 1 + Math.floor(rnd() * left) }, now);
        } else if (r < 0.88) s.run(id, { type: 'expire' }, now);
        else if (r < 0.93) s.run(id, { type: 'lapse' }, now);
        else s.run(id, { type: 'adjust', key: `a${step}`, amount: rnd() < 0.5 ? 5 : -5, approvalId: `ap${step}`, note: 'test', actor: 'u9' }, now);
        const v = checkAccount({ ...s.history(id), shortfall });
        assert.deepEqual(v, [], `run ${run} step ${step}: ${JSON.stringify(v)}`);
      }
      for (const e of s.history(id).entries) seen.add(e.kind);
    }
    // The generator must actually reach every kind of entry, or the test proves little.
    assert.deepEqual([...seen].sort(), ['adjust', 'earn', 'expire', 'reverse', 'spend']);
  });
}

test('the invariant checker notices tampered history', () => {
  const { s, id } = setup();
  s.run(id, earnCmd('o1', 100));
  const h = s.history(id);
  assert.ok(checkAccount({ ...h, account: { ...h.account, balance: 101 }, shortfall: 'block' }).some((v) => v.rule === 'balance_is_sum_of_entries'));
  assert.ok(checkAccount({ ...h, entries: [...h.entries, { ...h.entries[0], id: 'dup' }], shortfall: 'block' }).some((v) => v.rule === 'key_unique'));
  assert.ok(checkAccount({ ...h, lots: h.lots.map((l) => ({ ...l, remaining: 120 })), shortfall: 'block' }).some((v) => v.rule === 'lot_within_bounds'));
});
