import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_TYPES, awardKey, blueprintFor, checkRedeem, decide, evaluate, evaluateTier, fraudSignals, join, move, payoutKeys,
  planMerge, qualify, rateAward, requestApproval, validateLadder, validateProgram, voucherCode, openAccount,
  type EarnRule, type Ladder, type Referral, type Reward,
} from '../src/index.ts';

const NOW = '2026-03-01T12:00:00.000Z';

test('rate awards are exact integer maths', () => {
  assert.equal(rateAward(1999, 1, 100), 19);
  assert.equal(rateAward(1000, 150, 10000), 15); // 1.5 points per euro on €10
  assert.equal(rateAward(9007199254740991, 1, 9007199254740991), 1);
});

test('rules match by kind and conditions; the key ignores the rule version', () => {
  const rules: EarnRule[] = [
    { id: 'spend', version: 3, status: 'active', kind: 'purchase', when: [{ field: 'amountMinor', is: 'at_least', value: 500 }], award: { type: 'rate', amount: 1, perMinor: 100 } },
    { id: 'weekday', version: 1, status: 'active', kind: 'purchase', when: [{ field: 'weekday', is: 'one_of', value: [1, 2] }], award: { type: 'fixed', amount: 5 } },
    { id: 'paused', version: 1, status: 'paused', kind: 'purchase', when: [], award: { type: 'fixed', amount: 99 } },
  ];
  const a = { id: 'o1', kind: 'purchase' as const, source: 'orders', at: '2026-03-02T09:00:00.000Z', amountMinor: 2350, eligibleAmountMinor: 2350 }; // Monday
  const m = evaluate(rules, a);
  assert.deepEqual(m.map((x) => [x.ruleId, x.amount]), [['spend', 23], ['weekday', 5]]);
  assert.equal(m[0].key, awardKey(a, 'spend'));
  assert.ok(!m[0].key.includes('3'), 'version must not be part of the key');
  assert.deepEqual(evaluate(rules, { ...a, amountMinor: 100, eligibleAmountMinor: 100 }).map((x) => x.ruleId), ['weekday']);
});

test('every business type produces a valid blueprint', () => {
  for (const t of BUSINESS_TYPES) {
    const b = blueprintFor(t);
    for (const p of b.programs) assert.deepEqual(validateProgram(p), [], `${t}/${p.key}`);
  }
  const r = blueprintFor('restaurant');
  assert.deepEqual(r.programs.map((p) => p.key), ['points', 'stamps']);
  assert.equal(r.programs[1].rewards[0].cost, 8);
  assert.equal(blueprintFor('health').programs.length, 0);
  assert.equal(blueprintFor('trades').programs[0].referral?.referrerAward, 200);
});

test('invalid configurations are rejected with paths', () => {
  const p = blueprintFor('retail').programs[0];
  const bad = { ...p, key: 'Bad Key', holdMinutes: 1, rules: [...p.rules, { ...p.rules[0] }] };
  const errs = validateProgram(bad);
  assert.ok(errs.some((e) => e.startsWith('key:')));
  assert.ok(errs.some((e) => e.startsWith('holdMinutes:')));
  assert.ok(errs.some((e) => e.includes('duplicate')));
});

const reward: Reward = { id: 'rw1', programId: 'p1', name: 'Coffee', cost: 120, stock: 2, perMemberLimit: 1, availableFrom: null, availableUntil: '2026-04-01T00:00:00.000Z', status: 'active', fulfilment: 'code', approvalAbove: 100 };

test('redemption price comes from the reward, never the client', () => {
  const c = checkRedeem({ reward, programId: 'p1', now: NOW, memberCount: 0, committed: 0, clientPrice: 1 });
  assert.equal(c.ok, true);
  assert.equal(c.cost, 120);
  assert.equal(c.clientPriceIgnored, true);
  assert.equal(c.needsApproval, true);
  assert.equal(checkRedeem({ reward, programId: 'p1', now: NOW, memberCount: 0, committed: 2 }).refusal, 'out_of_stock');
  assert.equal(checkRedeem({ reward, programId: 'p1', now: NOW, memberCount: 1, committed: 0 }).refusal, 'member_limit_reached');
  assert.equal(checkRedeem({ reward, programId: 'p1', now: '2026-04-01T00:00:00.000Z', memberCount: 0, committed: 0 }).refusal, 'reward_ended');
  assert.equal(checkRedeem({ reward, programId: 'p2', now: NOW, memberCount: 0, committed: 0 }).refusal, 'program_mismatch');
});

test('redemption states only move forward along allowed paths', () => {
  const r = { id: 'x', accountId: 'a', rewardId: 'rw1', cost: 120, state: 'requested' as const, key: 'k', holdId: null, reference: null, requestedBy: 'u1', approvedBy: null, at: NOW, settledAt: null };
  const held = move(r, 'held', NOW);
  const done = move(held, 'fulfilled', NOW, { reference: voucherCode('Alma') });
  assert.match(done.reference!, /^ALMA-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.throws(() => move(done, 'held', NOW));
});

test('nobody approves their own request', () => {
  const req = requestApproval({ id: 'ap1', subject: 'adjustment', accountId: 'a1', amount: 50, reason: 'missed stamp', requestedBy: 'u1', now: NOW });
  assert.deepEqual(decide(req, { by: 'u1', approve: true, now: NOW }), { ok: false, refusal: 'self_approval' });
  const ok = decide(req, { by: 'u2', approve: true, now: NOW });
  assert.equal(ok.ok && ok.request.state, 'approved');
  assert.equal(decide(req, { by: 'u2', approve: true, now: '2026-03-20T00:00:00.000Z' }).ok, false);
});

const ladder: Ladder = { basis: 'spend_minor', windowDays: 365, downgrade: 'period_end', periodMonths: 12, tiers: [
  { key: 'silver', name: 'Silver', rank: 1, threshold: 10_000 },
  { key: 'gold', name: 'Gold', rank: 2, threshold: 50_000 },
] };

test('tiers are deterministic; downgrades wait for the period end', () => {
  assert.deepEqual(validateLadder(ladder), []);
  const up = evaluateTier(ladder, { valueEarned: 0, spendMinor: 50_000, visits: 0, at: NOW }, 'silver', null);
  assert.deepEqual([up.tier, up.change, up.toNext], ['gold', 'up', null]);
  const down = evaluateTier(ladder, { valueEarned: 0, spendMinor: 12_000, visits: 0, at: NOW }, 'gold', '2026-12-31T23:59:59.000Z');
  assert.deepEqual([down.tier, down.change, down.effectiveAt], ['silver', 'down', '2026-12-31T23:59:59.000Z']);
  assert.deepEqual(down.toNext, { tier: 'gold', missing: 38_000 });
  assert.ok(validateLadder({ ...ladder, tiers: [...ladder.tiers, { key: 'x', name: 'X', rank: 3, threshold: 100 }] }).length > 0);
});

test('referrals block self-referral and pay each side once', () => {
  assert.deepEqual(fraudSignals({ contactId: 'c1', email: 'Ana.B+promo@gmail.com' }, { contactId: 'c2', email: 'anab@gmail.com' }, false), ['same_email']);
  const r: Referral = { id: 'rf1', programId: 'p1', code: 'ALM7K2PQ', referrerAccountId: 'a1', referrerContactId: 'c1', refereeContactId: null, state: 'issued', flags: [], issuedAt: NOW, qualifiedBy: null, lapsesAt: null };
  assert.equal(join(r, { contactId: 'c1' }, { contactId: 'c1' }, false, NOW).state, 'blocked');
  const joined = join(r, { contactId: 'c2', phone: '+370 600 00001' }, { contactId: 'c1', phone: '+370 600 00002' }, false, NOW);
  assert.equal(joined.state, 'joined');
  const policy = { qualifyingKind: 'purchase' as const, minAmountMinor: 1000, referrerAward: 100, refereeAward: 50, lapseDays: 90 };
  assert.equal(qualify(joined, { id: 'o1', kind: 'purchase', contactId: 'c2', amountMinor: 500 }, policy).state, 'joined');
  assert.equal(qualify(joined, { id: 'o2', kind: 'purchase', contactId: 'c2', amountMinor: 1500 }, policy).state, 'qualified');
  const k = payoutKeys(joined);
  assert.notEqual(k.referrer, k.referee);
});

test('merging two people never combines two funded balances automatically', () => {
  const s = { ...openAccount('s1', 'p1'), balance: 40 };
  const m = { ...openAccount('m1', 'p1'), balance: 15 };
  const m2 = openAccount('m2', 'p2');
  assert.deepEqual(planMerge([s], [m, m2]), [
    { program: 'p1', action: 'decide', survivor: 's1', merged: 'm1', reason: 'both_have_value' },
    { program: 'p2', action: 'repoint', account: 'm2' },
  ]);
});
