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
testBindings.BUCKET = { async put() {}, async get() { return null; } };
const kc = await import('../../../lib/keyword-clusters.ts');
const gd = await import('../../../lib/growth-decisions.ts');
const br = await import('../../../lib/decision-briefs.ts');
const ar = await import('../../../lib/market-observations.ts');

const W = 'ws-e', now = new Date().toISOString();
shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES ('b1',?,'Alma Chaab','restaurant','Kėdainiai','Lithuania','https://almachaab.lt','orders',?,?)").run(W, now, now);
const metric = (keyword, v, kd, intent) => ({ keyword, status: 'measured', searchVolume: v, cpcUsd: null, adCompetition: null, adCompetitionLevel: null, keywordDifficulty: kd, mainIntent: intent, monthly: [], provider: 'dataforseo', observedAt: now, from: 'provider' });
const req = (k) => ({ provider: 'dataforseo', endpoint: 'keyword-metrics', capability: 'keyword-metrics', adapterVersion: 't', scope: 'market', subjectKind: 'query', subjectKey: k, locationCode: 'Lithuania', language: 'lt', device: '', request: { keyword: k }, freshnessDays: 30 });
const phrases = [['falafelis kėdainiai', 140, 10, 'transactional'], ['falafelis kedainiuose', 40, 9, 'transactional'], ['falafel kedainiai', 30, 8, 'transactional'], ['libaniskas maistas', 90, 20, 'commercial'], ['libaniskas maistas kedainiuose', null, null, 'commercial'], ['kas yra falafelis', 70, 5, 'informational'], ['kedainiai', 900, 40, 'navigational']];
await ar.storeDerived(W, 'b1', { id: 'batch' }, phrases.map(([k, v, kd, i]) => ({ req: req(k), rows: [metric(k, v, kd, i)], itemCount: 1, capturedAt: now })));
const serp = { ...req('falafelis kėdainiai'), endpoint: 'serp/google/organic/live/advanced', capability: 'serp' };
await ar.storeObservation(W, 'b1', serp, { hash: await ar.requestHash(serp), raw: null, rows: [{ position: 1, domain: 'wolt.com', title: 'Wolt' }, { position: 3, domain: 'almachaab.lt', title: 'Alma' }], itemCount: 2, costUsd: 0, taskId: '', capturedAt: now, source: 'test' });
const owner = { workspaceId: W, actor: 'owner@a.lt' };

test('clusters: Lithuanian word forms meet, the city is not a topic, intents stay apart, and each cluster says why', async () => {
  const set = await kc.buildClusterSet(owner, { businessId: 'b1' });
  const by = Object.fromEntries(set.clusters.map((c) => [c.key, c]));
  assert.deepEqual(by.falaf.phrases.map((p) => p.keyword).sort(), ['falafel kedainiai', 'falafelis kedainiuose', 'falafelis kėdainiai']);
  assert.equal(by.falaf.representative, 'falafelis kėdainiai');
  assert.equal(by.falaf.totalVolume, 210);
  assert.ok(by['libanmaist'] === undefined);
  const leb = set.clusters.find((c) => c.headTerms.includes('liban'));
  assert.equal(leb.unknownVolume, 1, 'unknown volume counted apart, not as zero');
  assert.ok(set.clusters.some((c) => c.phrases.some((p) => p.keyword === 'kas yra falafelis') && c.key !== 'falaf'), 'informational question kept apart from the transactional group');
  assert.ok(set.clusters.find((c) => c.key === 'location-only').flags.some((f) => /only the place name/.test(f)));
  assert.match(by.falaf.why, /head words "falaf"/);
  await assert.rejects(kc.editClusterSet(owner, { setId: set.id, edit: { kind: 'exclude', from: 'location-only', phrase: 'kedainiai' }, reason: '' }), /Say why/);
  const edited = await kc.editClusterSet(owner, { setId: set.id, edit: { kind: 'exclude', from: 'location-only', phrase: 'kedainiai' }, reason: 'Navigational, not a menu intent' });
  assert.equal(edited.derivedFrom, set.id);
  assert.ok(!edited.clusters.some((c) => c.key === 'location-only'));
  const sets = await kc.latestClusterSets(W, 'b1');
  assert.deepEqual(sets.map((s) => s.reason), ['Navigational, not a menu intent', ''], 'both sets are kept');
});

let d;
test('a brief carries the decision\'s evidence, competitors, claims to verify and limitations; QA checks but does not approve', async () => {
  d = await gd.createDecision(owner, { businessId: 'b1', actionType: 'page', title: 'Falafel page', clusterId: 'falaf', content: { target: 'Falafel in Kėdainiai', phrases: ['falafelis kėdainiai', 'falafelis kedainiuose', 'falafel kedainiai'], proposal: 'Geriausias falafelis mieste: puslapis su meniu.', assumptions: ['Falafel daily'], channel: 'website' } });
  assert.equal(d.clusterId, 'falaf');
  d = await gd.scoreDecisionRecord(owner, { id: d.id, revision: d.revision, operator: { offers: 'yes', margin: 50 } });
  const r = await br.generateBrief(owner, { id: d.id, revision: d.revision });
  assert.equal(r.decision.version, 2, 'the brief is a new decision version');
  assert.equal(r.decision.content.briefVersion, 1);
  assert.equal(r.decision.latestScore.version, 2);
  assert.ok(r.decision.latestScore.inputs.carriedFrom, 'the score is carried to the new version, naming its source');
  assert.equal(r.brief.primaryPhrase, 'falafelis kėdainiai');
  assert.equal(r.brief.language, 'lt');
  assert.deepEqual(r.brief.competitorsObserved.map((c) => c.domain), ['wolt.com', 'almachaab.lt']);
  assert.ok(r.brief.sources.some((s) => s.kind === 'serp') && r.brief.sources.filter((s) => s.kind === 'keyword-metrics').length === 3);
  assert.ok(r.brief.claimsToVerify.some((c) => /Geriausias/i.test(c)), 'a superlative must be proven or removed');
  assert.ok(r.brief.limitations.some((l) => /provider estimates/.test(l)));
  assert.equal(r.qa.status, 'pass');
  assert.ok(r.qa.checks.some((c) => c.check === 'claims' && c.result === 'warning'));
  assert.match(r.qa.boundary, /does not approve/);
  d = r.decision;
});

test('during review a new brief sends the decision back; overlapping decisions and refused offers are caught by QA', async () => {
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'proposed' });
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' });
  const again = await br.editBrief(owner, { id: d.id, revision: d.revision, changes: { claimsToVerify: ['Delivery to Josvainiai'] } });
  assert.deepEqual([again.decision.state, again.decision.version, again.briefVersion], ['needs_revision', 3, 2]);
  assert.ok(again.brief.claimsToVerify.includes('Delivery to Josvainiai') && again.brief.claimsToVerify.includes('Prices'), 'operator claims are added, never dropped');
  d = again.decision;
  let dup = await gd.createDecision(owner, { businessId: 'b1', actionType: 'listing', title: 'Falafel listing', content: { target: 'Falafel', phrases: ['falafelis kėdainiai', 'falafel kedainiai'], proposal: '', assumptions: [], channel: '' } });
  dup = await gd.scoreDecisionRecord(owner, { id: dup.id, revision: dup.revision, operator: { offers: 'no' } });
  const q = await br.generateBrief(owner, { id: dup.id, revision: dup.revision });
  assert.equal(q.qa.status, 'blocked', 'the business does not offer this');
  assert.ok(q.qa.checks.some((c) => c.check === 'duplicate' && c.result === 'revise'));
});

test('only an approved version is handed to implementation, with its brief, evidence, limitations and QA', async () => {
  await assert.rejects(br.briefHandoff(W, d.id), /Only an approved decision/);
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'proposed', reason: 'brief updated' });
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' });
  d = await gd.approveDecision(owner, { id: d.id, revision: d.revision, version: d.version, reason: 'Good', permittedAction: 'Build the falafel page from brief 2' });
  const h = await br.briefHandoff(W, d.id);
  for (const s of ['# Falafel page', 'Build the falafel page from brief 2', 'Primary phrase: falafelis kėdainiai', '## Verify before publishing', 'Delivery to Josvainiai', '## Evidence', 'serp · falafelis kėdainiai', '## Limitations', '## QA (pass)']) assert.ok(h.markdown.includes(s), s);
});
