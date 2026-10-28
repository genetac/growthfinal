// Engine v0.2: the rules that decisions H2, H3, H4 and H6 require.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryStore, NO_BLUEPRINT_SECTORS, addMonths, approvalsFromEuro, blueprintFor, blueprintForSector, checkAccount, checkRedeem, decide, evaluate,
  liabilityReport, requestApproval, requirementFor, retentionPlan, rewardApprovalAbove, soloDigest, spendEquivalent, validateActivity, validateProgram,
  type Activity, type ApprovalSettings, type EarnRule, type ProgramConfig, type Reward,
} from '../src/index.ts';

const NOW = '2026-03-01T12:00:00.000Z';
const hours = (h: number) => new Date(Date.parse(NOW) + h * 3_600_000).toISOString();
const team: ApprovalSettings = { mode: 'team', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 0 };
const solo: ApprovalSettings = { mode: 'solo', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 24 };
const mk = (settings: ApprovalSettings, subject: Parameters<typeof requestApproval>[0]['subject'], amount: number, by = 'owner1') =>
  requestApproval({ id: 'ap1', subject, accountId: 'a1', amount, reason: 'goodwill', requestedBy: by, now: NOW, settings });

// ---- H2 ---------------------------------------------------------------------

test('H2: euro thresholds convert to the program unit through its earn rate', () => {
  const restaurant = blueprintFor('restaurant').programs[0];
  assert.equal(spendEquivalent(restaurant, 2000), 20);
  assert.deepEqual(restaurant.approvals, { mode: 'solo', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 24 });
  // A gym that pays 2 points per visit (assumed €10 visit): the same €20 is worth 4 points.
  const gym = blueprintFor('fitness').programs[0];
  assert.equal(approvalsFromEuro(gym, { mode: 'team' }).adjustFreeUpTo, 4);
  assert.equal(blueprintFor('restaurant', { mode: 'team' }).programs[0].approvals.mode, 'team');
  assert.equal(blueprintFor('restaurant', { mode: 'team' }).programs[0].approvals.coolOffHours, 0);
  // Reward limit falls back to the program-wide one.
  assert.equal(rewardApprovalAbove(restaurant, { approvalAbove: null }), 100);
  assert.equal(rewardApprovalAbove(restaurant, { approvalAbove: 40 }), 40);
});

test('H2: requirements by mode and size', () => {
  assert.deepEqual(requirementFor(team, 'adjustment', 20), { required: false });
  assert.deepEqual(requirementFor(team, 'adjustment', -20), { required: false });
  const big = requirementFor(team, 'adjustment', 21);
  assert.equal(big.required && big.selfApprovalAllowed, false);
  const soloBig = requirementFor(solo, 'adjustment', 21);
  assert.ok(soloBig.required && soloBig.selfApprovalAllowed && soloBig.coolOffHours === 24);
  assert.deepEqual(requirementFor(team, 'redemption', 100), { required: false });
  assert.equal(requirementFor(team, 'redemption', 101).required, true);
  assert.deepEqual(requirementFor({ ...team, redemptionApprovalAbove: null }, 'redemption', 99999), { required: false });
  assert.deepEqual((requirementFor(solo, 'balance_transfer', 50) as any).needs, ['operator']);
  assert.deepEqual((requirementFor(team, 'balance_transfer', 50) as any).needs, []);
  assert.deepEqual((requirementFor(team, 'bulk_import', 50) as any).needs, ['owner', 'operator']);
});

test('H2: team mode — nobody approves their own request, whatever their role', () => {
  const req = mk(team, 'adjustment', 50, 'u1');
  assert.deepEqual(decide(req, { by: 'u1', approve: true, now: NOW, role: 'owner' }), { ok: false, refusal: 'self_approval' });
  assert.equal(decide(req, { by: 'u2', approve: true, now: NOW, role: 'staff' }).ok, true);
});

test('H2: solo mode — the owner approves their own request only after the cool-off', () => {
  const req = mk(solo, 'adjustment', 50);
  assert.equal(req.coolOffUntil, hours(24));
  assert.deepEqual(decide(req, { by: 'owner1', approve: true, now: hours(23), role: 'owner' }), { ok: false, refusal: 'cool_off' });
  const later = decide(req, { by: 'owner1', approve: true, now: hours(24), role: 'owner' });
  assert.equal(later.ok && later.request.state, 'approved');
  // Declining your own request is always allowed (withdrawing).
  assert.equal(decide(req, { by: 'owner1', approve: false, now: hours(1) }).ok, true);
});

test('H2: balance transfers need the operator in solo mode, a second person in team mode, never the requester', () => {
  const s = mk(solo, 'balance_transfer', 80);
  assert.deepEqual(decide(s, { by: 'owner1', approve: true, now: hours(48), role: 'owner' }), { ok: false, refusal: 'self_approval' });
  assert.deepEqual(decide(s, { by: 'staff9', approve: true, now: hours(1), role: 'staff' }), { ok: false, refusal: 'role_not_allowed' });
  const op = decide(s, { by: 'agency1', approve: true, now: hours(1), role: 'operator' });
  assert.equal(op.ok && op.request.state, 'approved');
  const t = mk(team, 'balance_transfer', 80, 'u1');
  assert.deepEqual(decide(t, { by: 'u1', approve: true, now: NOW }), { ok: false, refusal: 'self_approval' });
  assert.equal(decide(t, { by: 'u2', approve: true, now: NOW }).ok, true);
});

test('H2: a bulk import needs the owner and the operator, each once', () => {
  const r = mk(team, 'bulk_import', 500, 'agency1');
  const first = decide(r, { by: 'owner1', approve: true, now: hours(1), role: 'owner' });
  assert.ok(first.ok && first.request.state === 'pending' && first.request.grants.length === 1);
  assert.deepEqual(decide(first.ok ? first.request : r, { by: 'owner2', approve: true, now: hours(2), role: 'owner' }), { ok: false, refusal: 'already_granted' });
  assert.deepEqual(decide(r, { by: 'staff1', approve: true, now: hours(1), role: 'staff' }), { ok: false, refusal: 'role_not_allowed' });
  const second = decide(first.ok ? first.request : r, { by: 'agency1', approve: true, now: hours(3), role: 'operator' });
  assert.equal(second.ok && second.request.state, 'approved');
});

test('H2: the weekly digest lists solo self-approvals only', () => {
  const a = { ...mk(solo, 'adjustment', 50), state: 'approved' as const, decidedBy: 'owner1', decidedAt: hours(30) };
  const b = { ...mk(team, 'adjustment', 50, 'u1'), id: 'ap2', state: 'approved' as const, decidedBy: 'u2', decidedAt: hours(30) };
  const c = { ...a, id: 'ap3', decidedBy: 'someone-else' };
  assert.deepEqual(soloDigest([a, b, c], NOW, hours(24 * 7)).map((r) => r.id), ['ap1']);
});

// ---- H3 ---------------------------------------------------------------------

const cfg = (): ProgramConfig => structuredClone(blueprintFor('retail').programs[0]);

test('H3: no cash value, no donation, no transfer — the program is invalid', () => {
  const ok = cfg();
  assert.deepEqual(validateProgram(ok), []);
  const reward = { key: 'cash', name: 'Cash back', cost: 100, stock: null, perMemberLimit: null, fulfilment: 'counter' as const, approvalAbove: null };
  assert.ok(validateProgram({ ...ok, rewards: [{ ...reward, cashValue: true }] }).some((e) => e.includes('cashValue')));
  assert.ok(validateProgram({ ...ok, rewards: [{ ...reward, fulfilment: 'donation' }] }).some((e) => e.includes('donation')));
  assert.ok(validateProgram({ ...ok, terms: { ...ok.terms, transferable: true as never } }).some((e) => e.startsWith('terms')));
  assert.ok(validateProgram({ ...ok, terms: { ...ok.terms, cashValue: true as never } }).some((e) => e.startsWith('terms')));
});

test('H3: a reward that slipped into the catalogue is still refused at redemption', () => {
  const r: Reward = { id: 'rw', programId: 'p', name: 'x', cost: 10, stock: null, perMemberLimit: null, availableFrom: null, availableUntil: null, status: 'active', fulfilment: 'code', approvalAbove: null };
  const base = { programId: 'p', now: NOW, memberCount: 0, committed: 0 };
  assert.equal(checkRedeem({ ...base, reward: r }).ok, true);
  for (const patch of [{ cashValue: true }, { restricted: true }, { luckBased: true }, { fulfilment: 'donation' as const }]) {
    assert.equal(checkRedeem({ ...base, reward: { ...r, ...patch } }).refusal, 'reward_not_allowed');
  }
  assert.equal(checkRedeem({ ...base, reward: { ...r, cost: 150 }, programApprovalAbove: 100 }).needsApproval, true);
  assert.equal(checkRedeem({ ...base, reward: { ...r, cost: 150, approvalAbove: 200 }, programApprovalAbove: 100 }).needsApproval, false);
});

test('H3: the liability report counts live value only, split by expiry', () => {
  const day = 86_400_000;
  const acct = (id: string, status: 'active' | 'closed', held = 0) => ({ id, programId: 'p', status, balance: 0, held, debt: 0, totals: { earned: 0, spent: 0, expired: 0, reversed: 0, adjusted: 0 }, lastActivityAt: null, revision: 0 });
  const lot = (id: string, accountId: string, remaining: number, expiresAt: string | null) => ({ id, accountId, entryId: 'e', original: remaining, remaining, earnedAt: NOW, expiresAt, state: 'open' as const });
  const rep = liabilityReport({
    programId: 'p', now: NOW, costPerUnitMinor: 5,
    accounts: [acct('a', 'active', 10), acct('b', 'active'), acct('c', 'closed')],
    lots: [
      lot('l1', 'a', 100, new Date(Date.parse(NOW) + 10 * day).toISOString()),
      lot('l2', 'a', 50, new Date(Date.parse(NOW) + 60 * day).toISOString()),
      lot('l3', 'b', 25, new Date(Date.parse(NOW) + 400 * day).toISOString()),
      lot('l4', 'b', 5, null),
      lot('l5', 'c', 999, null),
    ],
  });
  assert.deepEqual([rep.accounts, rep.outstanding, rep.held], [2, 180, 10]);
  assert.deepEqual(rep.expiry, { within30Days: 100, within90Days: 50, later: 25, never: 5 });
  assert.equal(rep.estimatedCostMinor, 900);
});

// ---- H4 ---------------------------------------------------------------------

test('H4: month arithmetic keeps month ends', () => {
  assert.equal(addMonths('2026-08-31T10:00:00.000Z', 6), '2027-02-28T10:00:00.000Z');
  assert.equal(addMonths('2024-02-29T00:00:00.000Z', 12), '2025-02-28T00:00:00.000Z');
});

test('H4: reminder at 18 months for consented members once; closure at 24 months for everyone', () => {
  const base = { status: 'active' as const, pseudonymized: false, remindedAt: null };
  const last = '2025-01-15T00:00:00.000Z';
  const c = [
    { ...base, accountId: 'consented', referenceAt: last, consented: true },
    { ...base, accountId: 'no-consent', referenceAt: last, consented: false },
    { ...base, accountId: 'reminded', referenceAt: last, consented: true, remindedAt: '2026-07-20T00:00:00.000Z' },
    { ...base, accountId: 'recent', referenceAt: '2026-05-01T00:00:00.000Z', consented: true },
    { ...base, accountId: 'done', referenceAt: '2020-01-01T00:00:00.000Z', consented: true, pseudonymized: true },
  ];
  assert.deepEqual(retentionPlan(c, '2026-07-14T00:00:00.000Z'), []);
  assert.deepEqual(retentionPlan(c, '2026-07-15T00:00:00.000Z'), [{ accountId: 'consented', action: 'remind' }]);
  assert.deepEqual(retentionPlan(c, '2027-01-15T00:00:00.000Z').map((x) => [x.accountId, x.action]),
    [['consented', 'close_and_pseudonymize'], ['no-consent', 'close_and_pseudonymize'], ['reminded', 'close_and_pseudonymize']]);
});

test('H4: forfeit writes off the rest, releases holds, closes — and the books still balance', () => {
  const s = new MemoryStore({ unit: 'points', expiry: { mode: 'never' }, shortfall: 'block', holdMinutes: 30 }, () => NOW);
  const a = s.open('p').id;
  s.run(a, { type: 'earn', key: 'a', amount: 80, sourceType: 'orders', sourceId: 'o1' });
  s.run(a, { type: 'earn', key: 'b', amount: 40, sourceType: 'orders', sourceId: 'o2' });
  s.run(a, { type: 'hold', key: 'h', amount: 50 });
  const d = s.run(a, { type: 'forfeit', key: 'forfeit:erasure:a', reason: 'erasure', actor: 'member' });
  assert.equal(d.outcome, 'applied');
  const acc = s.accounts.get(a)!;
  assert.deepEqual([acc.status, acc.balance, acc.held, acc.totals.expired], ['closed', 0, 0, 120]);
  assert.deepEqual(checkAccount({ ...s.history(a), shortfall: 'block' }), []);
  assert.equal(s.run(a, { type: 'forfeit', key: 'forfeit:erasure:a', reason: 'erasure' }).outcome, 'replayed');
  assert.equal(s.run(a, { type: 'earn', key: 'c', amount: 5, sourceType: 'orders', sourceId: 'o3' }).refusal, 'account_closed');
  // An account with nothing left is simply closed.
  const z = s.open('p').id;
  assert.equal(s.run(z, { type: 'forfeit', key: 'forfeit:erasure:z', reason: 'erasure' }).outcome, 'applied');
  assert.equal(s.accounts.get(z)!.status, 'closed');
});

// ---- H6 ---------------------------------------------------------------------

const purchase = (over: Partial<Activity> = {}): Activity => ({ id: 'o1', kind: 'purchase', source: 'orders', at: NOW, amountMinor: 5000, eligibleAmountMinor: 3000, ...over });

test('H6: purchases earn on the eligible amount only; a purchase without one earns nothing', () => {
  const restaurant = blueprintFor('restaurant');
  const rules = [...restaurant.programs[0].rules, ...restaurant.programs[1].rules];
  assert.deepEqual(evaluate(rules, purchase()).map((m) => [m.ruleId, m.amount]), [['purchase-spend', 30], ['purchase-stamp', 1]]);
  // An order that is all wine: nothing earns, not even the stamp.
  assert.deepEqual(evaluate(rules, purchase({ eligibleAmountMinor: 0 })), []);
  const { eligibleAmountMinor: _e, ...raw } = purchase();
  assert.deepEqual(evaluate(rules, raw), []);
  assert.deepEqual(validateActivity(raw), ['eligibleAmountMinor: required for purchases']);
  assert.ok(validateActivity(purchase({ eligibleAmountMinor: 6000 })).some((m) => m.includes('cannot exceed')));
  assert.ok(validateActivity(purchase({ eligibleAmountMinor: 12.5 })).length > 0);
  assert.deepEqual(validateActivity({ id: 'v1', kind: 'visit', source: 'checkins', at: NOW }), []);
});

test('H6: the "lacks" operator excludes tagged activities', () => {
  const rule: EarnRule = { id: 'r', version: 1, status: 'active', kind: 'booking', when: [{ field: 'tags', is: 'lacks', value: 'restricted' }], award: { type: 'fixed', amount: 5 } };
  const a: Activity = { id: 'b1', kind: 'booking', source: 'bookings', at: NOW };
  assert.equal(evaluate([rule], a).length, 1);
  assert.equal(evaluate([rule], { ...a, tags: ['vip'] }).length, 1);
  assert.equal(evaluate([rule], { ...a, tags: ['vip', 'restricted'] }).length, 0);
});

test('H6: a fixed purchase award without an eligibility condition is invalid', () => {
  const c = blueprintFor('restaurant').programs[1];
  assert.deepEqual(validateProgram(c), []);
  const bad = structuredClone(c);
  bad.rules[0].when = [];
  assert.ok(validateProgram(bad).some((e) => e.includes('eligibleAmountMinor')));
  bad.rules[0].when = [{ field: 'tags', is: 'lacks', value: 'restricted' }];
  assert.deepEqual(validateProgram(bad), []);
});

test('H6: restricted products can never be rewards and luck-based rewards are refused', () => {
  const c = cfg();
  const wine = { key: 'wine', name: 'Free glass', cost: 50, stock: null, perMemberLimit: null, fulfilment: 'counter' as const, approvalAbove: null };
  assert.ok(validateProgram({ ...c, rewards: [{ ...wine, restricted: true }] }).some((e) => e.includes('restricted')));
  assert.ok(validateProgram({ ...c, rewards: [{ ...wine, luckBased: true }] }).some((e) => e.includes('luckBased')));
});

test('H6: health programs stay draft and cannot be activated without a recorded adviser confirmation', () => {
  assert.equal(blueprintFor('health').programs.length, 0);
  const c: ProgramConfig = { ...cfg(), businessType: 'health', status: 'active' };
  assert.ok(validateProgram(c).some((e) => e.startsWith('regulatedConfirmation')));
  assert.deepEqual(validateProgram({ ...c, status: 'draft' }), []);
  const confirmed = { ...c, regulatedConfirmation: { confirmedBy: 'Dr R. Example', role: 'practice adviser', at: '2026-10-01T09:00:00.000Z', scope: 'visit stamps only' } };
  assert.deepEqual(validateProgram(confirmed), []);
  assert.ok(validateProgram({ ...confirmed, regulatedConfirmation: { ...confirmed.regulatedConfirmation, scope: ' ' } }).some((e) => e.startsWith('regulatedConfirmation')));
});

test('H6: members are adults; for child-facing businesses the guardian is the member', () => {
  const c = cfg();
  assert.ok(validateProgram({ ...c, enrolment: { ...c.enrolment, adultConfirmationRequired: false } }).some((e) => e.includes('adultConfirmationRequired')));
  assert.ok(validateProgram({ ...c, enrolment: { ...c.enrolment, minimumAge: 16 } }).some((e) => e.includes('minimumAge')));
  assert.equal(blueprintFor('education').programs[0].enrolment.guardianIsMember, true);
  assert.equal(blueprintFor('restaurant').programs[0].enrolment.guardianIsMember, false);
});

test('H6: financial, gambling and weapons businesses get no blueprint', () => {
  for (const sector of NO_BLUEPRINT_SECTORS) {
    const b = blueprintForSector(sector);
    assert.deepEqual([b.businessType, b.programs.length], ['general', 0]);
    assert.ok(b.notes[0].includes('operator'));
  }
  assert.throws(() => blueprintForSector('restaurant'));
});

test('every blueprint still validates with the new fields', () => {
  for (const t of ['restaurant', 'beauty', 'fitness', 'retail', 'services', 'trades', 'health', 'accommodation', 'education', 'events', 'nonprofit', 'general'] as const)
    for (const p of blueprintFor(t).programs) assert.deepEqual(validateProgram(p), [], `${t}/${p.key}`);
});
