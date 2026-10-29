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
const gd = await import('../../../lib/growth-decisions.ts');
const out = await import('../../../lib/decision-outcomes.ts');
const ar = await import('../../../lib/market-observations.ts');

const W = 'ws-out', now = new Date().toISOString();
const at = (days) => new Date(Date.parse(now) + days * 86_400_000).toISOString();
shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES ('b1',?,'Alma Chaab','restaurant','Kedainiai','Lithuania','https://almachaab.lt','more orders',?,?)").run(W, now, now);
const owner = { workspaceId: W, actor: 'owner@agency.lt' }, second = { workspaceId: W, actor: 'second@agency.lt' };
const serp = async (capturedAt, position) => {
  const req = { provider: 'dataforseo', endpoint: 'serp/google/organic/live/advanced', capability: 'serp', adapterVersion: 't', scope: 'market', subjectKind: 'query', subjectKey: 'falafel kedainiai', locationCode: 'Kedainiai,Lithuania', language: 'lt', device: 'desktop', request: { keyword: 'falafel kedainiai', at: capturedAt }, freshnessDays: 7 };
  await ar.storeObservation(W, 'b1', req, { hash: await ar.requestHash(req), raw: null, rows: [{ position: 1, domain: 'wolt.com' }, { position, domain: 'almachaab.lt' }], itemCount: 2, costUsd: 0.002, taskId: 't', capturedAt, source: 'test:serp' });
};
const gsc = (start, end, siteClicks, phraseClicks, phrasePos) => {
  const meta = JSON.stringify({ topQueries: [{ query: 'Falafel Kedainiai', clicks: phraseClicks, impressions: phraseClicks * 10, ctr: 0.1, position: phrasePos }, { query: 'alma chaab', clicks: 50, impressions: 200, ctr: 0.25, position: 1 }] });
  for (const [metric, value] of [['search_clicks', siteClicks], ['search_impressions', siteClicks * 8], ['average_position', 9]])
    shim.sqlite.prepare("INSERT INTO provider_measurements (id,workspace_id,business_id,provider_id,metric,value,unit,period_start,period_end,evidence_state,source,metadata_json,captured_at) VALUES (?,?,?,'search-console',?,?,'count',?,?,'measured','test',?,?)")
      .run(crypto.randomUUID(), W, 'b1', metric, value, start.slice(0, 10), end.slice(0, 10), meta, now);
};

async function completed(title, phrases) {
  let d = await gd.createDecision(owner, { businessId: 'b1', actionType: 'page', title, content: { target: title, phrases, proposal: 'page', assumptions: [], channel: 'website' } });
  d = await gd.scoreDecisionRecord(owner, { id: d.id, revision: d.revision, operator: { offers: 'yes', margin: 60, strategicFit: 70 } });
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'proposed' });
  d = await gd.transitionDecision(owner, { id: d.id, revision: d.revision, to: 'in_review' });
  d = await gd.approveDecision(second, { id: d.id, revision: d.revision, version: d.version, reason: 'ok', permittedAction: 'publish page' });
  await gd.executeDecision(owner, { id: d.id, idempotencyKey: 'exec:' + d.id.slice(0, 8), action: '' });
  return gd.completeExecution(owner, { id: d.id, idempotencyKey: 'exec:' + d.id.slice(0, 8), ok: true, externalRef: 'https://almachaab.lt/' + title });
}

let d;
test('measurement opens a window from the finished execution; before it ends the outcome is "too early"', async () => {
  d = await completed('falafel', ['falafel kedainiai']);
  await assert.rejects(out.recordOutcome(owner, { id: d.id }), /Start the measurement first/);
  d = await out.startMeasurement(owner, { id: d.id, revision: d.revision, days: 28, lagDays: 0 });
  assert.equal(d.state, 'measuring');
  const w = d.events.find((e) => e.kind === 'measurement-started').detail.window;
  assert.deepEqual([w.days, w.lagDays, w.baselineEnd], [28, 0, d.receipts[0].completedAt]);
  const early = await out.recordOutcome(owner, { id: d.id });
  assert.equal(early.verdict, 'too_early');
});

test('the outcome compares phrase clicks from Search Console and archived positions, and says it is not attributed', async () => {
  gsc(at(-27), at(-1), 400, 6, 8.5);
  gsc(at(1), at(27), 420, 14, 4.2);
  await serp(at(-10), 9);
  await serp(at(10), 3);
  const o = await out.recordOutcome(owner, { id: d.id, now: at(40) });
  assert.equal(o.verdict, 'improved');
  assert.match(o.basis, /Clicks for the decision's phrases \+133%/);
  assert.deepEqual([o.metrics.phrases.baseline.clicks, o.metrics.phrases.after.clicks, o.metrics.phrases.after.position], [6, 14, 4.2]);
  assert.deepEqual([o.metrics.serp.baselinePosition, o.metrics.serp.afterPosition], [9, 3]);
  assert.deepEqual([o.metrics.site.baseline.clicks, o.metrics.site.after.clicks], [400, 420]);
  assert.match(o.metrics.limits[0], /not attributed/);
  const list = await out.decisionOutcomes(W, d.id);
  assert.equal(list.length, 2, 'append-only: the early outcome stays');
  assert.equal(list[1].scoringVersion, 'growth-score-v1');
  assert.ok(list[1].predictedScore > 0);
});

test('the verdict falls back from phrase clicks to positions, then site clicks, and says when data is missing', () => {
  const p = (clicks, position) => ({ clicks, impressions: null, position, periods: [] });
  const base = { site: { baseline: p(null, null), after: p(null, null) }, phrases: { baseline: p(null, null), after: p(null, null), matched: [], note: '' }, serp: { baselinePosition: null, afterPosition: null, baselineAt: null, afterAt: null }, limits: [] };
  assert.equal(out.verdictFor(base, false).verdict, 'insufficient_data');
  assert.equal(out.verdictFor({ ...base, serp: { ...base.serp, baselinePosition: 4, afterPosition: 9 } }, false).verdict, 'worse');
  assert.equal(out.verdictFor({ ...base, serp: { ...base.serp, afterPosition: 7 } }, false).verdict, 'improved', 'found where it was not found before');
  assert.equal(out.verdictFor({ ...base, site: { baseline: p(100, null), after: p(105, null) } }, false).verdict, 'no_change');
  assert.equal(out.verdictFor({ ...base, phrases: { ...base.phrases, baseline: p(2, null), after: p(3, null) } }, false).verdict, 'insufficient_data', 'too few phrase clicks to judge');
});

test('a decision moved to measuring by a plain transition uses the default window', async () => {
  let x = await completed('shawarma', ['shawarma kedainiai']);
  x = await gd.transitionDecision(owner, { id: x.id, revision: x.revision, to: 'measuring' });
  const o = await out.recordOutcome(owner, { id: x.id, now: at(100) });
  assert.deepEqual([o.window.days, o.window.lagDays, o.verdict], [56, 14, 'insufficient_data']);
});

test('calibration reports per scoring version and marks groups below the minimum', async () => {
  const r = await out.calibrationReport(W);
  assert.equal(r.conclusive, 1);
  assert.equal(r.pendingOrInconclusive, 1);
  const v = r.versions.find((x) => x.scoringVersion === 'growth-score-v1');
  assert.deepEqual([v.overall.n, v.overall.improved, v.overall.enough], [1, 1, false]);
  assert.equal(v.components.demand.separation, null, 'no separation below the minimum');
  assert.deepEqual([Object.keys(v.byCategory), Object.keys(v.byCity), v.byActionType.page.n], [['restaurant'], ['Kedainiai'], 1]);
  assert.equal(out.suggestWeights(r, { id: 'growth-score-v1', weights: { demand: 25, commercialFit: 20, achievability: 20, margin: 15, trend: 10, strategicFit: 10 }, status: 'active', note: '' }), null);
});

test('suggested weights move each component at most 5 points and keep the total at 100', () => {
  const comp = (separation) => ({ improved: { mean: null, n: 0 }, notImproved: { mean: null, n: 0 }, separation });
  const report = { versions: [{ scoringVersion: 'v', overall: { n: 8, enough: true }, components: { demand: comp(40), commercialFit: comp(0), achievability: comp(-30), margin: comp(5), trend: comp(null), strategicFit: comp(0) } }] };
  const w = out.suggestWeights(report, { id: 'v', weights: { demand: 25, commercialFit: 20, achievability: 20, margin: 15, trend: 10, strategicFit: 10 }, status: 'active', note: '' });
  assert.equal(Object.values(w).reduce((a, b) => a + b, 0), 100);
  assert.ok(w.demand > 25 && w.achievability < 20 && w.trend === 10);
  for (const [k, base] of Object.entries({ commercialFit: 20, achievability: 20, margin: 15, strategicFit: 10 })) assert.ok(Math.abs(w[k] - base) <= 5, k);
});

test('a proposed scoring version does nothing until approved; then new scores use it and old scores keep theirs', async () => {
  await assert.rejects(out.proposeScoringVersion(owner, { note: 'from report' }), /Not enough measured outcomes/);
  await assert.rejects(out.proposeScoringVersion(owner, { weights: { demand: 30 }, note: 'x' }), /add up to 100/);
  const p = await out.proposeScoringVersion(owner, { weights: { demand: 30, achievability: 15 }, note: 'Demand mattered more in the first outcomes.' });
  assert.equal((await out.scoringVersions(W)).active, 'growth-score-v1');
  let x = await gd.createDecision(owner, { businessId: 'b1', actionType: 'page', title: 'hummus', content: { target: 'hummus', phrases: ['hummus kedainiai'], proposal: '', assumptions: [], channel: 'website' } });
  x = await gd.scoreDecisionRecord(owner, { id: x.id, revision: x.revision, operator: { margin: 50 } });
  assert.equal(x.latestScore.scoringVersion, 'growth-score-v1');
  await assert.rejects(out.decideScoringVersion(second, { id: p.id, approve: true, reason: '' }), /reason/);
  const v = await out.decideScoringVersion(second, { id: p.id, approve: true, reason: 'Agreed after review.' });
  assert.equal(v.active, p.id);
  assert.equal(v.builtIn[0].status, 'retired');
  x = await gd.scoreDecisionRecord(owner, { id: x.id, revision: x.revision, operator: { margin: 50 } });
  assert.deepEqual([x.latestScore.scoringVersion, x.latestScore.weights.demand], [p.id, 30]);
  assert.equal(x.scores[0].scoringVersion, 'growth-score-v1', 'the earlier score is unchanged');
  await assert.rejects(out.decideScoringVersion(second, { id: p.id, approve: true, reason: 'again' }), /already active/);
  const p2 = await out.proposeScoringVersion(owner, { weights: { demand: 25, achievability: 20 }, note: 'back' });
  await out.decideScoringVersion(owner, { id: p2.id, approve: true, reason: 'revert' });
  const all = await out.scoringVersions(W);
  assert.deepEqual(all.workspace.map((w) => w.status), ['retired', 'active']);
  assert.match(all.workspace[1].reason, /approved by the proposer/);
  assert.equal((await out.scoringVersions('other-ws')).active, 'growth-score-v1', 'other workspaces keep the built-in version');
});
