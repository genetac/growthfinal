// Golden vectors: a fixed list of commands and the exact outcomes the engine
// must produce. The PHP port (and any future port) replays this file and must
// match it line for line. Regenerate only on a deliberate behaviour change.
//   node scripts/vectors.ts write   -> rewrite vectors/ledger-v1.json
//   node scripts/vectors.ts check   -> fail if the engine no longer matches

import { readFileSync, writeFileSync } from 'node:fs';
import {
  coverageFor, coverageMatrix, COVERAGE_VERSION, releaseCheck, awardToTakeBack, refundedEligible,
  currentPeriodEnd, evaluateTier, validateLadder, effectiveTier, boostFor, thankYousFor, checkRedeem, fraudSignals, normEmail, normPhone, normCode, qualify, payoutKeys,
  CAMPAIGN_AUDIENCES, approveCampaign, b64url, batchSize, campaignAudience, emailHash, isSuppressed, unsubscribeKey, unsubscribeToken, validateCampaign,
  simulateActivity, MemoryStore, backfillContacts, blueprintFor, currentConsent, decide, evaluate, matchContact, mergeConsent, normalizeEmail, normalizePhone, segmentOf, requestApproval, requirementFor, retentionPlan, validateProgram, BUSINESS_TYPES,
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
const requirementCases = [['team', team], ['solo', solo]].flatMap(([m, st]) => (['adjustment', 'redemption', 'tier_override', 'balance_transfer', 'bulk_import', 'manual_activity', 'referral_release'] as ApprovalSubject[]).flatMap((subject) =>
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

const idPool = [
  { id: 'a', emailNorm: 'ana@x.lt', phoneNorm: '37061111111', userId: 'u1' },
  { id: 'b', emailNorm: null, phoneNorm: '37062222222', userId: null },
  { id: 'c', emailNorm: 'carl@x.lt', phoneNorm: '37063333333', userId: null },
  { id: 'd', emailNorm: 'dora@x.lt', phoneNorm: '37063333333', userId: null },
];
const identifierInputs = ['  Ana.B@Example.COM ', 'x', 'a+b@gmail.com', '861234567', '+370 612 34567', '0037061234567', '61234567', '12345', ''];
const matchInputs = [{ userId: 'u1' }, { email: 'ANA@x.lt' }, { phone: '862222222' }, { email: 'new@x.lt', phone: '869999999' }, { phone: '863333333' }, { email: 'other@x.lt', phone: '861111111' }, { email: 'ana@x.lt', phone: '862222222' }, { email: 'bea@x.lt', phone: '862222222' }];
const T1 = '2026-06-01T00:00:00Z';
const segInputs = [
  { stats: { count: 1, lastAt: '2026-05-25T00:00:00Z' }, t: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 } },
  { stats: { count: 3, lastAt: '2026-04-20T00:00:00Z' }, t: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 } },
  { stats: { count: 9, lastAt: '2026-03-01T00:00:00Z' }, t: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 } },
  { stats: { count: 0, lastAt: null }, t: { regularCount: 5, atRiskDays: 30, lapsedDays: 60 } },
  { stats: { count: 3, lastAt: '2026-04-20T00:00:00Z' }, t: { regularCount: 2, atRiskDays: 90, lapsedDays: 180 } },
];
const cr = (purpose: 'loyalty' | 'push' | 'marketing_email', state: 'granted' | 'withdrawn', at: string) => ({ contactId: 'k', purpose, state, version: 'v1', source: 'test', at });
const consentSets = [
  [cr('push', 'granted', '2026-01-01T00:00:00Z'), cr('push', 'withdrawn', '2026-02-01T00:00:00Z'), cr('marketing_email', 'granted', '2026-01-01T00:00:00Z'), cr('marketing_email', 'withdrawn', '2026-01-01T00:00:00Z')],
  [cr('push', 'withdrawn', '2026-02-01T00:00:00Z'), cr('marketing_email', 'granted', '2026-02-01T00:00:00Z')],
  [cr('push', 'granted', '2026-01-01T00:00:00Z'), cr('loyalty', 'granted', '2026-01-01T00:00:00Z')],
];
const backfillInput = {
  users: [{ id: 'u1', email: 'Ana@X.lt', name: 'Ana', phone: '861111111', createdAt: '2026-01-01T00:00:00Z' }],
  orders: [
    { id: 'o1', customerName: 'Ana', email: 'ana@x.lt', phone: '', userId: 'u1', createdAt: '2026-01-02T00:00:00Z' },
    { id: 'o2', customerName: 'Ana (phone)', email: '', phone: '+370 611 11111', createdAt: '2026-01-03T00:00:00Z' },
    { id: 'o3', customerName: 'Jonas', email: '', phone: '868888888', createdAt: '2026-01-04T00:00:00Z' },
    { id: 'o4', customerName: 'Jonas', email: 'jonas@x.lt', phone: '868888888', createdAt: '2026-01-05T00:00:00Z' },
    { id: 'o5', customerName: 'Jonas wife', email: 'ruta@x.lt', phone: '868888888', createdAt: '2026-01-06T00:00:00Z' },
    { id: 'o6', customerName: 'Nobody', email: '', phone: '', createdAt: '2026-01-07T00:00:00Z' },
  ],
};

const CN = '2026-06-01T09:00:00.000Z';
const cr2 = (state: 'granted' | 'withdrawn', at: string) => ({ contactId: 'k', purpose: 'marketing_email' as const, state, version: 'v1', source: 'test', at });
const audienceRows = [
  { contactId: 'a', emailNorm: 'a@x.lt', emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z')], suppressedAt: null, recency: 'active' as const, pseudonymized: false, merged: false },
  { contactId: 'b', emailNorm: 'b@x.lt', emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z'), cr2('withdrawn', '2026-02-01T00:00:00Z')], suppressedAt: null, recency: 'active' as const, pseudonymized: false, merged: false },
  { contactId: 'c', emailNorm: 'c@x.lt', emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z')], suppressedAt: '2026-01-05T00:00:00Z', recency: 'lapsed' as const, pseudonymized: false, merged: false },
  { contactId: 'd', emailNorm: 'd@x.lt', emailHash: null, consents: [cr2('granted', '2026-03-01T00:00:00Z')], suppressedAt: '2026-01-05T00:00:00Z', recency: 'lapsed' as const, pseudonymized: false, merged: false },
  { contactId: 'e', emailNorm: null, emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z')], suppressedAt: null, recency: 'active' as const, pseudonymized: false, merged: false },
  { contactId: 'f', emailNorm: 'f@x.lt', emailHash: null, consents: [], suppressedAt: null, recency: 'at_risk' as const, pseudonymized: false, merged: false },
  { contactId: 'g', emailNorm: 'g@x.lt', emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z')], suppressedAt: null, recency: 'at_risk' as const, pseudonymized: true, merged: false },
  { contactId: 'h', emailNorm: 'h@x.lt', emailHash: null, consents: [cr2('granted', '2026-01-01T00:00:00Z')], suppressedAt: null, recency: 'at_risk' as const, pseudonymized: false, merged: true },
];
const campBase = { id: 'c1', subject: 's', body: 'b', audience: 'all' as const, state: 'draft' as const, createdBy: 'author', createdAt: CN, dryRunAt: CN, dryRunCount: 3, approvedBy: null, approvedAt: null };
const approveCases = [
  { name: 'team, another person', c: campBase, input: { by: 'x', role: 'staff' as const, mode: 'team' as const, firstEver: false, now: CN } },
  { name: 'team, the author', c: campBase, input: { by: 'author', role: 'owner' as const, mode: 'team' as const, firstEver: false, now: CN } },
  { name: 'first ever needs the owner', c: campBase, input: { by: 'x', role: 'staff' as const, mode: 'team' as const, firstEver: true, now: CN } },
  { name: 'solo owner approves own', c: campBase, input: { by: 'author', role: 'owner' as const, mode: 'solo' as const, firstEver: true, now: CN } },
  { name: 'no dry run', c: { ...campBase, dryRunAt: null }, input: { by: 'x', role: 'owner' as const, mode: 'team' as const, firstEver: false, now: CN } },
  { name: 'empty audience', c: { ...campBase, dryRunCount: 0 }, input: { by: 'x', role: 'owner' as const, mode: 'team' as const, firstEver: false, now: CN } },
  { name: 'not a draft', c: { ...campBase, state: 'sent' as const }, input: { by: 'x', role: 'owner' as const, mode: 'team' as const, firstEver: false, now: CN } },
];

async function runCampaigns() {
  const key = await unsubscribeKey('vector-secret-0123456789abcdef0123456789');
  return {
    validation: [{ subject: 'Hi', body: 'short', audience: 'everyone' }, { subject: 'Naujas meniu', body: 'Turime naujų patiekalų.', audience: 'lapsed' }, { subject: 'Two\nlines', body: 'Turime naujų patiekalų.', audience: 'all' }]
      .map((input) => ({ input, errors: validateCampaign(input) })),
    audience: CAMPAIGN_AUDIENCES.map((a) => ({ audience: a, rows: audienceRows, sent: ['a'], result: campaignAudience(audienceRows, a, new Set(['a'])), withoutSent: campaignAudience(audienceRows, a) })),
    approvals: approveCases.map((c) => ({ ...c, result: approveCampaign(c.c, c.input) })),
    batches: [[10, 0, 50, 300], [10, 299, 50, 300], [100, 0, 50, 300], [0, 0, 50, 300], [5, 400, 50, 300]].map(([w, t, r, d]) => ({ waiting: w, sentToday: t, perRun: r, perDay: d, size: batchSize(w, t, { perRun: r, perDay: d }) })),
    suppression: [[null, null], ['2026-01-02T00:00:00Z', null], ['2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z'], ['2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z'], ['2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z']].map(([s, g]) => ({ suppressedAt: s, grantAt: g, suppressed: isSuppressed(s, g) })),
    hashes: await Promise.all(['ana@x.lt', ' Ana@X.lt ', 'jonas@example.com'].map(async (e) => ({ email: e, hash: await emailHash(e) }))),
    tokens: { secret: 'vector-secret-0123456789abcdef0123456789', key: b64url(key), token: await unsubscribeToken(key, 'contact-1', 'camp-1') },
  };
}

function runTierBenefits() {
  const l = { basis: 'spend_minor' as const, windowDays: null, downgrade: 'immediate' as const, periodMonths: 12, benefits: { boost: true, tierRewards: true, thankYou: true },
    tiers: [{ key: 's', name: 'S', rank: 1, threshold: 10, boostPct: 10, thankYou: 20 }, { key: 'g', name: 'G', rank: 2, threshold: 20, boostPct: 25, thankYou: 50 }, { key: 'p', name: 'P', rank: 3, threshold: 30, boostPct: 100 }] };
  const off = { ...l, benefits: { boost: false, tierRewards: false, thankYou: false } };
  const keys = [null, 's', 'g', 'p', 'x'];
  const reward = { id: 'rw', programId: 'p', name: 'R', cost: 10, stock: null, perMemberLimit: null, availableFrom: null, availableUntil: null, status: 'active' as const, fulfilment: 'code' as const, approvalAbove: null, minTier: 'g' };
  return {
    ladders: [l, { ...l, tiers: [{ ...l.tiers[0], boostPct: 101 }, { ...l.tiers[1], thankYou: -1 }] }].map((x) => ({ ladder: x, errors: validateLadder(x as never) })),
    effective: keys.flatMap((earned) => [null, { tier: 'g', until: '2026-07-01T00:00:00.000Z' }, { tier: 's', until: '2026-07-01T00:00:00.000Z' }, { tier: 'p', until: '2026-05-01T00:00:00.000Z' }].map((override) => ({ earned, override, now: '2026-06-01T00:00:00.000Z', result: effectiveTier(l, earned, override, '2026-06-01T00:00:00.000Z') }))),
    boosts: [l, off].flatMap((x) => keys.flatMap((tier) => [0, 1, 7, 13, 1000].map((base) => ({ ladder: x, tier, base, amount: boostFor(x, tier, base) })))),
    thanks: [l, off].flatMap((x) => keys.flatMap((from) => keys.map((to) => ({ ladder: x, from, to, result: thankYousFor(x, from, to) })))),
    redeem: [undefined, { required: 2, member: 1 }, { required: 2, member: 2 }, { required: 2, member: 3 }].map((tierRanks) => ({ tierRanks, result: checkRedeem({ reward, programId: 'p', now: '2026-06-01T00:00:00.000Z', memberCount: 0, committed: 0, tierRanks }) })),
  };
}

function runSimulate() {
  const boostOn = { basis: 'spend_minor' as const, windowDays: null, downgrade: 'immediate' as const, periodMonths: 12, benefits: { boost: true, tierRewards: false, thankYou: false },
    tiers: [{ key: 's', name: 'S', rank: 1, threshold: 10, boostPct: 10 }, { key: 'g', name: 'G', rank: 2, threshold: 20, boostPct: 25 }] };
  const boostOff = { ...boostOn, benefits: { boost: false, tierRewards: false, thankYou: false } };
  const activities = [
    { kind: 'purchase', eligibleAmountMinor: 0, amountMinor: 1500 }, { kind: 'purchase', eligibleAmountMinor: 1250, amountMinor: 3000 }, { kind: 'purchase', eligibleAmountMinor: 4999, amountMinor: 4999 },
    { kind: 'booking', amountMinor: 6000 }, { kind: 'visit' }, { kind: 'job', amountMinor: 25000 }, { kind: 'membership', amountMinor: 3900 },
  ].map((a, i) => ({ id: `sim-${i}`, source: 'simulator', at: '2026-06-01T12:00:00.000Z', ...a }));
  const out: unknown[] = [];
  for (const type of ['restaurant', 'beauty', 'fitness', 'services', 'nonprofit'] as const) {
    const progs = blueprintFor(type).programs;
    const pts = progs.find((p) => p.key === 'points'), st = progs.find((p) => p.key === 'stamps');
    for (const ladder of [null, boostOn, boostOff]) for (const tier of [null, 's', 'g', 'x']) for (const activity of activities) {
      const input = { points: pts ? { rules: pts.rules, ladder } : null, stamps: st ? { rules: st.rules } : null, activity, tier };
      out.push({ input, result: simulateActivity(input as never) });
    }
  }
  return out;
}

function runRefunds() {
  const shares = [[3000, 1250, 0], [3000, 1250, 1000], [3000, 1250, 1500], [3000, 1250, 2999], [3000, 1250, 3000], [3000, 1250, 9000], [0, 0, 500], [1000, 0, 500], [999, 999, 333]];
  return shares.flatMap(([totalMinor, eligibleMinor, refundedMinor]) => [0, 1, 7, 12, 1000].flatMap((award) => [0, 3].map((already) => {
    const i = { totalMinor, eligibleMinor, refundedMinor };
    return { i, award, already, eligible: refundedEligible(i), takeBack: awardToTakeBack(award, already, i) };
  })));
}

function runCoverage() {
  const node = ['orders', 'member_page_tiers', 'member_page_referrals', 'member_page_newsletter'];
  const confirmation = { confirmedBy: 'Dr A', role: 'adviser', at: '2026-10-01T00:00:00Z', scope: 'points' };
  const inputs: Record<string, unknown>[] = [
    ...Object.keys(coverageMatrix()).map((t) => ({ businessType: t })),
    ...Object.keys(coverageMatrix()).map((t) => ({ businessType: t, capabilities: node, programs: (BUSINESS_TYPES as readonly string[]).includes(t) ? blueprintFor(t as never).programs : [] })),
    { businessType: 'fitness', capabilities: [...node, 'manual_activity', 'tier_benefits'] },
    { businessType: 'restaurant', capabilities: [] },
    { businessType: 'restaurant', capabilities: ['orders'], newsletterVerified: true },
    { businessType: 'health', capabilities: [...node, 'manual_activity'], regulatedConfirmation: confirmation },
    { businessType: 'beauty', capabilities: node, providerTasks: [{ feature: 'activity:booking', task: 'Connect the booking system', price: 'custom quote' }] },
    { businessType: 'restaurant', capabilities: node, fileCoverageVersion: COVERAGE_VERSION + 1 },
    { businessType: 'spaceship', capabilities: node },
  ];
  return { version: COVERAGE_VERSION, cases: inputs.map((input) => ({ input, result: coverageFor(input as never) })) };
}

function runTiersReferrals() {
  const ladder = { basis: 'spend_minor' as const, windowDays: 365, downgrade: 'period_end' as const, periodMonths: 3, tiers: [{ key: 'silver', name: 'S', rank: 1, threshold: 10000 }, { key: 'gold', name: 'G', rank: 2, threshold: 30000 }] };
  const imm = { ...ladder, basis: 'visits' as const, downgrade: 'immediate' as const, tiers: [{ key: 'reg', name: 'R', rank: 1, threshold: 5 }] };
  const snaps = [0, 9999, 10000, 29999, 30000, 50000].map((m) => ({ valueEarned: m, spendMinor: m, visits: Math.floor(m / 2000), at: '2026-03-01T00:00:00.000Z' }));
  const policy = { qualifyingKind: 'purchase' as const, minAmountMinor: 1000, referrerAward: 50, refereeAward: 20, lapseDays: 30 };
  const base = { id: 'r1', programId: 'p', code: 'ALMA1234', referrerAccountId: 'acc-a', referrerContactId: 'a', refereeContactId: 'b', state: 'joined' as const, flags: [], issuedAt: '2026-01-01T00:00:00.000Z', qualifiedBy: null, lapsesAt: null };
  return {
    periods: [['2026-01-31T00:00:00.000Z', 1, '2026-04-15T00:00:00.000Z'], ['2026-01-31T00:00:00.000Z', 3, '2026-01-31T00:00:00.000Z'], ['2025-02-28T10:00:00.000Z', 12, '2026-06-01T00:00:00.000Z'], ['2026-05-31T00:00:00.000Z', 1, '2026-06-30T23:59:59.000Z']]
      .map(([start, months, now]) => ({ start, months, now, endsAt: currentPeriodEnd(start as string, months as number, now as string) })),
    ladders: [ladder, imm, { ...ladder, tiers: [{ key: 'a', name: 'A', rank: 1, threshold: 5 }, { key: 'a', name: 'B', rank: 1, threshold: 5 }] }].map((l) => ({ ladder: l, errors: validateLadder(l) })),
    evaluations: [ladder, imm].flatMap((l) => snaps.flatMap((s) => [null, 'silver', 'gold', 'reg'].flatMap((cur) => [null, '2026-04-01T00:00:00.000Z'].map((end) => ({ ladder: l, snapshot: s, current: cur, periodEndsAt: end, result: evaluateTier(l, s, cur, end) }))))),
    identifiers: ['Ana.B+x@Gmail.com', 'ana@googlemail.com', ' Jo@X.lt ', 'bad', '', '+370 600 00001', '00370-600-00001', 'ab-12 c'].map((v) => ({ input: v, email: normEmail(v), phone: normPhone(v), code: normCode(v) })),
    fraud: [
      [{ contactId: 'a', email: 'ana@x.lt' }, { contactId: 'a' }, false],
      [{ contactId: 'a', email: 'a.na@gmail.com' }, { contactId: 'b', email: 'ana+1@gmail.com' }, false],
      [{ contactId: 'a', phone: '+370 600 00001' }, { contactId: 'b', phone: '0037060000001' }, true],
      [{ contactId: 'a', householdKey: 'h1' }, { contactId: 'b', householdKey: 'h1' }, false],
      [{ contactId: 'a', email: 'a@x.lt' }, { contactId: 'b', email: 'b@x.lt' }, false],
    ].map(([a, b, already]) => ({ referrer: a, referee: b, already, flags: fraudSignals(a as never, b as never, already as boolean) })),
    qualify: [
      { id: 'o1', kind: 'purchase', contactId: 'b', amountMinor: 1000 }, { id: 'o2', kind: 'purchase', contactId: 'b', amountMinor: 999 },
      { id: 'o3', kind: 'booking', contactId: 'b', amountMinor: 5000 }, { id: 'o4', kind: 'purchase', contactId: 'c', amountMinor: 5000 },
    ].map((act) => ({ referral: base, activity: act, policy, result: qualify(base, act as never, policy) })),
    payoutKeys: payoutKeys(base),
  };
}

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
    identifiers: identifierInputs.map((input) => ({ input, email: normalizeEmail(input), phone: normalizePhone(input) })),
    matching: { pool: idPool, cases: matchInputs.map((input) => ({ input, result: matchContact(idPool, input) })) },
    backfill: { input: backfillInput, result: backfillContacts(backfillInput) },
    segments: segInputs.map((c) => ({ ...c, now: T1, segment: segmentOf(c.stats, c.t, T1) })),
    consent: { sets: consentSets.map((records) => ({ records, current: currentConsent(records) })), merges: [{ a: 0, b: 1, result: mergeConsent(consentSets[2], consentSets[1]) }] },
    retention: retentionCases.map((c) => ({ ...c, plan: retentionPlan(c.candidates, c.now) })),
    blueprints: BUSINESS_TYPES.map((t) => ({ type: t, programs: blueprintFor(t).programs.map((p) => ({ key: p.key, status: p.status, approvals: p.approvals, rules: p.rules.map((r) => r.id), errors: validateProgram(p) })) })),
  };
}

const file = new URL('../vectors/ledger-v1.json', import.meta.url);
const policyFile = new URL('../vectors/policy-v1.json', import.meta.url);
const mode = process.argv[2] ?? 'check';
const now = JSON.stringify({ version: 1, scenarios: run() }, null, 2) + '\n';
const policyNow = JSON.stringify({ ...runPolicy(), campaigns: await runCampaigns(), tiersReferrals: runTiersReferrals(), coverage: runCoverage(), refunds: runRefunds(), tierBenefits: runTierBenefits(), simulate: runSimulate(), releases: [[], ['self_referral'], ['already_referred'], ['same_email'], ['same_phone'], ['same_email', 'existing_customer'], ['same_household'], ['weird']].flatMap((flags) => [undefined, [], ['same_email'], ['same_email', 'same_phone', 'existing_customer', 'same_household', 'weird']].map((releasable) => ({ flags, releasable: releasable ?? null, result: releaseCheck(flags, { releasable }) }))) }, null, 2) + '\n';
if (mode === 'write') { writeFileSync(file, now); writeFileSync(policyFile, policyNow); console.log('vectors written'); }
else if (readFileSync(file, 'utf8') !== now) { console.error('engine output differs from vectors/ledger-v1.json'); process.exit(1); }
else if (readFileSync(policyFile, 'utf8') !== policyNow) { console.error('engine output differs from vectors/policy-v1.json'); process.exit(1); }
else console.log('vectors match');
