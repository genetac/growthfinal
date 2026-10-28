import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createD1Shim } from '../../helpers/d1-shim.mjs';
import { configureTestDb } from '../../helpers/stub-db.mjs';
import { testBindings } from '../../helpers/stub-workers-env.mjs';

const shim = createD1Shim({ enforceD1Limits: true });
for (const f of readdirSync(new URL('../../../drizzle/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../../../drizzle/' + f, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
configureTestDb(shim);
testBindings.DB = shim;
const objects = new Map();
testBindings.BUCKET = { async put(k, b) { objects.set(k, new Uint8Array(b)); }, async get(k) { const x = objects.get(k); return x ? { body: new Response(x).body } : null; } };
const gd = await import('../../../lib/growth-decisions.ts');
const sc = await import('../../../lib/decision-scoring.ts');
const ar = await import('../../../lib/market-observations.ts');

const W = 'ws-dec', now = new Date().toISOString();
shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES ('b1',?,'Alma Chaab','restaurant','Kedainiai','Lithuania','https://almachaab.lt','more orders',?,?)").run(W, now, now);
const months = (v) => Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: 12 - i, volume: i < 3 ? v * 1.2 : v }));
const metric = (keyword, searchVolume, keywordDifficulty, mainIntent) => ({ keyword, status: 'measured', searchVolume, cpcUsd: 0.4, adCompetition: 0.2, adCompetitionLevel: 'LOW', keywordDifficulty, mainIntent, monthly: months(searchVolume ?? 0), provider: 'dataforseo', observedAt: now, from: 'provider' });
const kwReq = (k) => ({ provider: 'dataforseo', endpoint: 'keyword-metrics', capability: 'keyword-metrics', adapterVersion: 't', scope: 'market', subjectKind: 'query', subjectKey: k, locationCode: 'Lithuania', language: 'lt', device: '', request: { keyword: k }, freshnessDays: 30 });
await ar.storeDerived(W, 'b1', { id: 'batch-1' }, [
  { req: kwReq('falafel kedainiai'), rows: [metric('falafel kedainiai', 170, 14, 'transactional')], itemCount: 1, capturedAt: now },
  { req: kwReq('libaniskas maistas'), rows: [metric('libaniskas maistas', 90, 22, 'commercial')], itemCount: 1, capturedAt: now },
]);
const serpReq = { provider: 'dataforseo', endpoint: 'serp/google/organic/live/advanced', capability: 'serp', adapterVersion: 't', scope: 'market', subjectKind: 'query', subjectKey: 'falafel kedainiai', locationCode: 'Kedainiai,Lithuania', language: 'lt', device: 'desktop', request: { keyword: 'falafel kedainiai' }, freshnessDays: 7 };
await ar.storeObservation(W, 'b1', serpReq, { hash: await ar.requestHash(serpReq), raw: null, rows: [{ position: 1, domain: 'wolt.com' }, { position: 4, domain: 'almachaab.lt' }], itemCount: 2, costUsd: 0.002, taskId: 't', capturedAt: now, source: 'test:serp' });

const owner = { workspaceId: W, actor: 'owner@agency.lt' }, second = { workspaceId: W, actor: 'second@agency.lt' };
const content = { target: 'People searching for falafel in Kėdainiai', phrases: ['Falafel Kedainiai', 'libaniskas maistas'], proposal: 'A Lithuanian landing page for falafel with the menu and ordering link.', assumptions: ['Falafel is on the menu every day'], channel: 'website' };

test('scoring: unknown stays unknown, the score covers only known weight, and risk is separate', () => {
  const base = { keywords: [{ keyword: 'a', searchVolume: null, keywordDifficulty: null, mainIntent: null, monthly: [], observedAt: now, observationId: null }], ownPosition: null, offers: 'unknown', margin: null, marginIsAssumption: true, strategicFit: null, riskFlags: [], now };
  const none = sc.scoreDecision(base);
  assert.deepEqual([none.score, none.coverage, none.provisional, none.confidence], [null, 0, true, 'low']);
  assert.equal(none.components.demand.value, null, 'no volume is unknown, not zero demand');
  const some = sc.scoreDecision({ ...base, margin: 80, strategicFit: 60 });
  assert.deepEqual([some.score, some.coverage], [72, 25], 'only margin (15) and strategic fit (10) known: (80×15+60×10)/25');
  const blocked = sc.scoreDecision({ ...base, margin: 100, strategicFit: 100, riskFlags: [{ kind: 'trademark', level: 'block', note: 'brand name in the phrase' }] });
  assert.equal(blocked.score, 100);
  assert.equal(blocked.risk, 'blocked', 'a top score never cancels a blocking risk');
  const disagree = sc.scoreDecision({ ...base, margin: 50, strategicFit: 50, providerDifficulty: { dataforseo: 15, ahrefs: 60 } });
  assert.equal(disagree.risk, 'review_required');
  assert.match(disagree.riskReasons.join(), /not averaged/);
  assert.deepEqual(sc.scoreWhatIf({ ...base, margin: 50, strategicFit: 50 }, { margin: 90 }).delta, 24);
});

let d;
test('a decision is created from a saved business, scored from the archive with its inputs kept, reviewed and approved for one version', async () => {
  d = await gd.createDecision(owner, { businessId: 'b1', actionType: 'page', title: 'Falafel landing page', content });
  assert.deepEqual([d.state, d.version, d.content.phrases], ['draft', 1, ['falafel kedainiai', 'libaniskas maistas']]);
  d = await gd.scoreDecisionRecord(owner, { id: d.id, revision: d.revision, operator: { offers: 'yes', margin: 60, marginIsAssumption: true } });
  const s = d.latestScore;
  assert.equal(s.scoringVersion, 'growth-score-v1');
  assert.equal(s.provisional, true, 'strategic fit not given');
  assert.equal(s.coverage, 90);
  assert.equal(s.confidence, 'medium', 'margin is an assumption');
  assert.equal(s.inputs.ownPosition, 4, 'own position from the archived SERP');
  assert.deepEqual(s.inputs.keywords.map((k) => [k.keyword, k.searchVolume]), [['falafel kedainiai', 170], ['libaniskas maistas', 90]]);
  assert.equal(s.inputs.observationIds.length, 3, 'two keyword rows and the SERP');
  assert.ok(s.components.trend.value > 50, 'rising last three months');
  await assert.rejects(gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'approved' }), /cannot move to approved/);
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'proposed' });
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' });
  await assert.rejects(gd.approveDecision(second, { id: d.id, revision: d.revision, version: 2, reason: 'ok', permittedAction: 'brief' }), /not the current version/);
  await assert.rejects(gd.approveDecision(second, { id: d.id, revision: d.revision, version: 1, reason: '', permittedAction: 'brief' }), /reason/);
  await assert.rejects(gd.approveDecision(second, { id: d.id, revision: d.revision - 1, version: 1, reason: 'ok', permittedAction: 'brief' }), /changed since you opened it/);
  d = await gd.approveDecision(owner, { id: d.id, revision: d.revision, version: 1, reason: 'Clear local demand, on the menu', permittedAction: 'Write the page brief and hand it to implementation' });
  assert.deepEqual([d.state, d.approvedVersion], ['approved', 1]);
  const approval = d.events.find((e) => e.kind === 'approval');
  assert.deepEqual([approval.detail.approvedVersion, approval.detail.selfApproved], [1, true], 'self-approval is allowed and recorded');
});

test('a material change after approval makes a new version and sends it back to review; the old approval does not carry over', async () => {
  d = await gd.editDecision(owner, { id: d.id, revision: d.revision, content: { ...content, proposal: 'A page for falafel AND a delivery promotion.' } });
  assert.deepEqual([d.version, d.state, d.approvedVersion], [2, 'needs_revision', null]);
  await assert.rejects(gd.executeDecision(owner, { id: d.id, idempotencyKey: 'exec:12345678', action: 'x' }), /Only an approved decision/);
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'proposed', reason: 'Updated' });
  await assert.rejects(gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' }), /Score this version/);
  d = await gd.scoreDecisionRecord(owner, { id: d.id, revision: d.revision, operator: { offers: 'yes', margin: 60, strategicFit: 70 } });
  assert.equal(d.latestScore.version, 2);
  assert.equal(d.scores.length, 2, 'the first score is kept');
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' });
  d = await gd.approveDecision(second, { id: d.id, revision: d.revision, version: 2, reason: 'Fine', permittedAction: 'Brief and implementation handoff' });
  assert.equal(d.events.filter((e) => e.kind === 'approval').at(-1).detail.selfApproved, false);
  assert.equal(d.versions.length, 2);
});

test('execution is idempotent, rechecks the approval, and completes only with a reference', async () => {
  const a = await gd.executeDecision(owner, { id: d.id, idempotencyKey: 'exec:falafel:v2', action: '' });
  const b = await gd.executeDecision(owner, { id: d.id, idempotencyKey: 'exec:falafel:v2', action: '' });
  assert.deepEqual([a.replayed, b.replayed, b.decision.state, b.decision.receipts.length], [false, true, 'executing', 1]);
  assert.equal(b.decision.receipts[0].action, 'Brief and implementation handoff', 'the approved action is what runs');
  await assert.rejects(gd.completeExecution(owner, { id: d.id, idempotencyKey: 'exec:falafel:v2', ok: true }), /URL or external reference/);
  d = await gd.completeExecution(owner, { id: d.id, idempotencyKey: 'exec:falafel:v2', ok: true, externalRef: 'https://almachaab.lt/falafel' });
  assert.deepEqual([d.state, d.receipts[0].status, d.receipts[0].externalRef], ['completed', 'done', 'https://almachaab.lt/falafel']);
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'measuring' });
  assert.equal(d.state, 'measuring');
  await assert.rejects(gd.editDecision(owner, { id: d.id, revision: d.revision, content }), /cannot be edited/);
});

test('a blocking risk stops review; the inbox shows score, confidence, risk and evidence date; other workspaces see nothing', async () => {
  let x = await gd.createDecision(owner, { businessId: 'b1', actionType: 'outreach', title: 'Brand comparison page', content: { ...content, phrases: ['falafel kedainiai'] } });
  x = await gd.transitionDecision(owner, { id: x.id, revision: x.revision, to: 'proposed' });
  x = await gd.scoreDecisionRecord(owner, { id: x.id, revision: x.revision, operator: { offers: 'yes', riskFlags: [{ kind: 'trademark', level: 'block', note: 'competitor brand name' }] } });
  assert.equal(x.state, 'blocked');
  await assert.rejects(gd.transitionDecision(owner, { id: x.id, revision: x.revision, to: 'in_review' }), /cannot move/);
  const inbox = await gd.decisionInbox(W, 'b1');
  assert.equal(inbox.length, 2);
  const row = inbox.find((i) => i.id === d.id);
  assert.ok(row.score > 0 && row.confidence && row.risk === 'clear' && row.evidenceObservedAt === now);
  await assert.rejects(gd.getDecision('other-ws', d.id), /not found/);
  await assert.rejects(gd.createDecision({ workspaceId: 'other-ws', actor: 'x' }, { businessId: 'b1', actionType: 'page', title: 't', content }), /not found/);
});
