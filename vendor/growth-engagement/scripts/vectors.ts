// Golden vectors: a fixed list of commands and the exact outcomes the engine
// must produce. The PHP port (and any future port) replays this file and must
// match it line for line. Regenerate only on a deliberate behaviour change.
//   node scripts/vectors.ts write   -> rewrite vectors/ledger-v1.json
//   node scripts/vectors.ts check   -> fail if the engine no longer matches

import { readFileSync, writeFileSync } from 'node:fs';
import {
  MemoryStore, blueprintFor, decide, evaluate, requestApproval, requirementFor, retentionPlan, validateProgram, BUSINESS_TYPES,
  type Activity, type ApprovalRole, type ApprovalSettings, type ApprovalSubject, type Command, type EarnRule, type ProgramPolicy,
} from '../packages/engagement-core/src/index.ts';

const T0 = Date.parse('2026-01-01T09:00:00.000Z');
const at = (d: number, m = 0) => new Date(T0 + d * 86_400_000 + m * 60_000).toISOString();

const scenarios: { name: string; policy: ProgramPolicy; steps: { at: string; command: Command; ref?: string; targetRef?: string; holdRef?: string }[] }[] = [
  {
    name: 'earn-hold-spend-refund-block',
    policy: { unit: 'points', expiry: { mode: 'never' }, shortfall: 'block', holdMinutes: 30 },
    steps: [
      { at: at(0), command: { type: 'earn', key: 'earn:orders:o1:r', amount: 100, sourceType: 'orders', sourceId: 'o1' }, ref: 'e1' },
      { at: at(0), command: { type: 'earn', key: 'earn:orders:o1:r', amount: 100, sourceType: 'orders', sourceId: 'o1' } },
      { at: at(0, 1), command: { type: 'hold', key: 'h1', amount: 80 }, ref: 'h1' },
      { at: at(0, 2), command: { type: 'hold', key: 'h2', amount: 30 } },
      { at: at(0, 3), command: { type: 'capture', holdId: '', key: 'spend:h1' }, holdRef: 'h1' },
      { at: at(1), command: { type: 'undo', key: 'refund:o1', targetId: '' }, targetRef: 'e1' },
    ],
  },
  {
    name: 'carry-debt-then-repay',
    policy: { unit: 'points', expiry: { mode: 'never' }, shortfall: 'carry_debt', holdMinutes: 30 },
    steps: [
      { at: at(0), command: { type: 'earn', key: 'a', amount: 50, sourceType: 'orders', sourceId: 'o1' }, ref: 'e1' },
      { at: at(0, 1), command: { type: 'hold', key: 'h', amount: 50 }, ref: 'h' },
      { at: at(0, 2), command: { type: 'capture', holdId: '', key: 'spend:h' }, holdRef: 'h' },
      { at: at(1), command: { type: 'undo', key: 'refund:o1', targetId: '' }, targetRef: 'e1' },
      { at: at(2), command: { type: 'earn', key: 'b', amount: 20, sourceType: 'orders', sourceId: 'o2' } },
      { at: at(3), command: { type: 'earn', key: 'c', amount: 40, sourceType: 'orders', sourceId: 'o3' } },
    ],
  },
  {
    name: 'expiry-shielded-by-hold',
    policy: { unit: 'points', expiry: { mode: 'after_days', days: 30 }, shortfall: 'block', holdMinutes: 30 },
    steps: [
      { at: at(0), command: { type: 'earn', key: 'a', amount: 100, sourceType: 'orders', sourceId: 'o1' } },
      { at: at(20), command: { type: 'earn', key: 'b', amount: 50, sourceType: 'orders', sourceId: 'o2' } },
      { at: at(29), command: { type: 'hold', key: 'h', amount: 70, minutes: 43_200 }, ref: 'h' },
      { at: at(31), command: { type: 'expire' } },
      { at: at(31), command: { type: 'expire' } },
      { at: at(32), command: { type: 'capture', holdId: '', key: 'spend:h' }, holdRef: 'h' },
      { at: at(51), command: { type: 'expire' } },
    ],
  },
  {
    name: 'forfeit-releases-holds-and-closes',
    policy: { unit: 'points', expiry: { mode: 'after_days', days: 90 }, shortfall: 'block', holdMinutes: 30 },
    steps: [
      { at: at(0), command: { type: 'earn', key: 'a', amount: 80, sourceType: 'orders', sourceId: 'o1' } },
      { at: at(10), command: { type: 'earn', key: 'b', amount: 40, sourceType: 'orders', sourceId: 'o2' } },
      { at: at(11), command: { type: 'hold', key: 'h', amount: 50 }, ref: 'h' },
      { at: at(12), command: { type: 'forfeit', key: 'forfeit:erasure:acct', reason: 'erasure', actor: 'member' } },
      { at: at(12), command: { type: 'forfeit', key: 'forfeit:erasure:acct', reason: 'erasure', actor: 'member' } },
      { at: at(13), command: { type: 'earn', key: 'c', amount: 5, sourceType: 'orders', sourceId: 'o3' } },
      { at: at(13), command: { type: 'capture', holdId: '', key: 'spend:h' }, holdRef: 'h' },
    ],
  },
  {
    name: 'forfeit-with-nothing-left',
    policy: { unit: 'stamps', expiry: { mode: 'never' }, shortfall: 'block', holdMinutes: 30 },
    steps: [
      { at: at(0), command: { type: 'forfeit', key: 'forfeit:inactivity:acct', reason: 'inactivity', actor: 'retention-sweep' } },
      { at: at(1), command: { type: 'forfeit', key: 'forfeit:inactivity:acct', reason: 'inactivity', actor: 'retention-sweep' } },
    ],
  },
];

function run() {
  return scenarios.map((sc) => {
    const s = new MemoryStore(sc.policy);
    const acct = s.open('program').id;
    const refs = new Map<string, string>();
    const results = sc.steps.map((st) => {
      const c = structuredClone(st.command) as Command;
      if (c.type === 'capture' && st.holdRef) c.holdId = refs.get(st.holdRef)!;
      if (c.type === 'undo' && st.targetRef) c.targetId = refs.get(st.targetRef)!;
      const d = s.run(acct, c, st.at);
      if (st.ref) refs.set(st.ref, d.entries[0]?.id ?? d.holds[0]?.id);
      const a = s.accounts.get(acct)!;
      return {
        outcome: d.outcome, refusal: d.refusal ?? null, unrecovered: d.unrecovered,
        entries: d.entries.map((e) => ({ kind: e.kind, delta: e.delta, balanceAfter: e.balanceAfter, key: e.key })),
        account: { balance: a.balance, held: a.held, debt: a.debt, totals: a.totals },
      };
    });
    return { name: sc.name, policy: sc.policy, steps: sc.steps, results };
  });
}

// ---- policy vectors: rules, approvals, retention, program validation ----------------

const D0 = '2026-03-02T09:00:00.000Z'; // a Monday
const restaurant = blueprintFor('restaurant');
const allRules: EarnRule[] = [...restaurant.programs[0].rules, ...restaurant.programs[1].rules];
const act = (o: Partial<Activity>): Activity => ({ id: 'o1', kind: 'purchase', source: 'orders', at: D0, ...o });
const ruleCases: { name: string; activity: Activity; rules: EarnRule[] }[] = [
  { name: 'eligible part earns', rules: allRules, activity: act({ amountMinor: 5000, eligibleAmountMinor: 3000 }) },
  { name: 'all-alcohol order earns nothing', rules: allRules, activity: act({ amountMinor: 5000, eligibleAmountMinor: 0 }) },
  { name: 'purchase without eligible amount earns nothing', rules: allRules, activity: act({ amountMinor: 5000 }) },
  { name: 'eligible above total is unusable', rules: allRules, activity: act({ amountMinor: 1000, eligibleAmountMinor: 2000 }) },
  { name: 'rounding down', rules: allRules, activity: act({ amountMinor: 1999, eligibleAmountMinor: 1999 }) },
  { name: 'lacks excludes restricted tag', rules: [{ id: 'visit-flat', version: 4, status: 'active', kind: 'visit', when: [{ field: 'tags', is: 'lacks', value: 'restricted' }], award: { type: 'fixed', amount: 5 } }], activity: act({ kind: 'visit', tags: ['restricted'] }) },
  { name: 'lacks allows other tags', rules: [{ id: 'visit-flat', version: 4, status: 'active', kind: 'visit', when: [{ field: 'tags', is: 'lacks', value: 'restricted' }], award: { type: 'fixed', amount: 5 } }], activity: act({ kind: 'visit', tags: ['vip'] }) },
  { name: 'cap per activity', rules: [{ id: 'cap', version: 1, status: 'active', kind: 'job', when: [], award: { type: 'rate', amount: 1, perMinor: 100 }, maxPerActivity: 10 }], activity: act({ kind: 'job', amountMinor: 100_000 }) },
];

const T = '2026-03-01T12:00:00.000Z';
const hrs = (h: number) => new Date(Date.parse(T) + h * 3_600_000).toISOString();
const team: ApprovalSettings = { mode: 'team', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 0 };
const solo: ApprovalSettings = { mode: 'solo', adjustFreeUpTo: 20, redemptionApprovalAbove: 100, coolOffHours: 24 };
type Step = { by: string; approve: boolean; at: string; role?: ApprovalRole };
const approvalCases: { name: string; settings: ApprovalSettings; subject: ApprovalSubject; amount: number; by: string; steps: Step[] }[] = [
  { name: 'team self approval', settings: team, subject: 'adjustment', amount: 50, by: 'u1', steps: [{ by: 'u1', approve: true, at: T }, { by: 'u2', approve: true, at: T }] },
  { name: 'solo cool-off', settings: solo, subject: 'adjustment', amount: 50, by: 'o1', steps: [{ by: 'o1', approve: true, at: hrs(23), role: 'owner' }, { by: 'o1', approve: true, at: hrs(24), role: 'owner' }] },
  { name: 'solo transfer needs operator', settings: solo, subject: 'balance_transfer', amount: 80, by: 'o1', steps: [{ by: 'o1', approve: true, at: hrs(48), role: 'owner' }, { by: 's1', approve: true, at: hrs(1), role: 'staff' }, { by: 'a1', approve: true, at: hrs(1), role: 'operator' }] },
  { name: 'bulk import owner and operator', settings: team, subject: 'bulk_import', amount: 500, by: 'a1', steps: [{ by: 'o1', approve: true, at: hrs(1), role: 'owner' }, { by: 'o2', approve: true, at: hrs(2), role: 'owner' }, { by: 'a1', approve: true, at: hrs(3), role: 'operator' }] },
  { name: 'lapsed', settings: team, subject: 'adjustment', amount: 50, by: 'u1', steps: [{ by: 'u2', approve: true, at: hrs(24 * 15) }] },
];
const requirementCases = [['team', team], ['solo', solo]].flatMap(([m, st]) => (['adjustment', 'redemption', 'tier_override', 'balance_transfer', 'bulk_import'] as ApprovalSubject[]).flatMap((subject) =>
  [20, 21, 100, 101].map((amount) => ({ mode: m, subject, amount, requirement: requirementFor(st as ApprovalSettings, subject, amount) }))));

const retentionCases = [
  { now: '2026-07-14T00:00:00.000Z' }, { now: '2026-07-15T00:00:00.000Z' }, { now: '2027-01-15T00:00:00.000Z' },
].map((c) => ({
  now: c.now,
  candidates: [
    { accountId: 'consented', status: 'active', referenceAt: '2025-01-15T00:00:00.000Z', consented: true, pseudonymized: false, remindedAt: null },
    { accountId: 'no-consent', status: 'active', referenceAt: '2025-01-15T00:00:00.000Z', consented: false, pseudonymized: false, remindedAt: null },
    { accountId: 'reminded', status: 'active', referenceAt: '2025-01-15T00:00:00.000Z', consented: true, pseudonymized: false, remindedAt: '2026-07-20T00:00:00.000Z' },
    { accountId: 'month-end', status: 'active', referenceAt: '2024-08-31T10:00:00.000Z', consented: true, pseudonymized: false, remindedAt: null },
  ] as Parameters<typeof retentionPlan>[0],
}));

function runPolicy() {
  return {
    version: 1,
    rules: ruleCases.map((c) => ({ ...c, matches: evaluate(c.rules, c.activity) })),
    approvals: approvalCases.map((c) => {
      const req = requestApproval({ id: 'ap', subject: c.subject, accountId: 'a', amount: c.amount, reason: 'reason', requestedBy: c.by, now: T, settings: c.settings });
      let cur = req;
      const results = c.steps.map((st) => {
        const r = decide(cur, { by: st.by, approve: st.approve, now: st.at, role: st.role });
        if (r.ok) cur = r.request;
        return r.ok ? { ok: true, state: r.request.state, grants: r.request.grants.map((g) => [g.by, g.role]) } : { ok: false, refusal: r.refusal };
      });
      return { ...c, request: req, results };
    }),
    requirements: requirementCases,
    retention: retentionCases.map((c) => ({ ...c, plan: retentionPlan(c.candidates, c.now) })),
    blueprints: BUSINESS_TYPES.map((t) => ({ type: t, programs: blueprintFor(t).programs.map((p) => ({ key: p.key, status: p.status, approvals: p.approvals, rules: p.rules.map((r) => r.id), errors: validateProgram(p) })) })),
  };
}

const file = new URL('../vectors/ledger-v1.json', import.meta.url);
const policyFile = new URL('../vectors/policy-v1.json', import.meta.url);
const mode = process.argv[2] ?? 'check';
const now = JSON.stringify({ version: 1, scenarios: run() }, null, 2) + '\n';
const policyNow = JSON.stringify(runPolicy(), null, 2) + '\n';
if (mode === 'write') { writeFileSync(file, now); writeFileSync(policyFile, policyNow); console.log('vectors written'); }
else if (readFileSync(file, 'utf8') !== now) { console.error('engine output differs from vectors/ledger-v1.json'); process.exit(1); }
else if (readFileSync(policyFile, 'utf8') !== policyNow) { console.error('engine output differs from vectors/policy-v1.json'); process.exit(1); }
else console.log('vectors match');
