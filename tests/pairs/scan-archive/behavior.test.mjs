import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createD1Shim } from '../../helpers/d1-shim.mjs';
import { configureTestDb } from '../../helpers/stub-db.mjs';
import { testBindings } from '../../helpers/stub-workers-env.mjs';

// ---- a fresh D1 stand-in with every migration, and an in-memory R2 ---------------------------------------------------
const shim = createD1Shim({ enforceD1Limits: true });
for (const f of readdirSync(new URL('../../../drizzle/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../../../drizzle/' + f, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
configureTestDb(shim);
const objects = new Map();
testBindings.DB = shim;
testBindings.BUCKET = {
  async put(key, bytes, opts) { objects.set(key, { bytes: new Uint8Array(bytes), meta: opts?.customMetadata ?? {} }); },
  async get(key) { const x = objects.get(key); return x ? { customMetadata: x.meta, body: new Response(x.bytes).body } : null; },
};
const archiveLib = await import('../../../lib/market-observations.ts');
const orch = await import('../../../lib/provider-orchestration.ts');

const W = 'ws-archive', now = new Date().toISOString();
const business = (id, name, website) => {
  shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id, W, name, 'restaurant', 'Kedainiai', 'Lithuania', website, 'more orders', now, now);
  return { id, workspaceId: W, name, category: 'restaurant', city: 'Kedainiai', country: 'Lithuania', website, phone: '', address: '', primaryGoal: 'more orders' };
};
const alma = business('b-alma', 'Alma Chaab', 'https://almachaab.lt');
const other = business('b-other', 'Kebabai', 'https://kebabai.lt');
const credentials = { dataforseo: { login: 'l', password: 'p', source: 'server-environment' }, serpapi: { apiKey: '', source: 'unavailable' }, valueserp: { apiKey: '', source: 'unavailable' } };

// ---- recorded DataForSEO answers (no network) --------------------------------------------------------------------------
const calls = [];
globalThis.fetch = async (url, init) => {
  const path = String(url).replace('https://api.dataforseo.com/v3/', '');
  calls.push(path);
  const task = JSON.parse(init.body)[0];
  const result = path.startsWith('serp/')
    ? [{ keyword: task.keyword, items_count: 3, items: [{ type: 'organic', rank_absolute: 1, domain: 'wolt.com', url: 'https://wolt.com/x', title: 'Wolt' }, { type: 'organic', rank_absolute: 2, domain: 'almachaab.lt', url: 'https://almachaab.lt/', title: 'Alma' }, { type: 'organic', rank_absolute: 3, domain: 'kebabai.lt', url: 'https://kebabai.lt/', title: 'Kebabai' }] }]
    : [{ target: task.target, rank: 12, backlinks: 40, referring_domains: 9, items_count: 0, items: [] }];
  return Response.json({ status_code: 20000, tasks_count: 1, tasks: [{ id: `task-${calls.length}`, status_code: 20000, cost: 0.002, result }] });
};
const archive = (b, runId, forceFresh = false) => archiveLib.d1ObservationArchive({ workspaceId: W, businessId: b.id, runId, forceFresh });
const rows = (q, ...a) => shim.sqlite.prepare(q).all(...a);

test('a SERP answer is archived with its raw response; the same request later is reused at no cost, also for another business', async () => {
  const first = await orch.runProviderSerpSnapshot(alma, credentials, archive(alma, 'run-1'));
  assert.equal(calls.length, 1);
  const serp = first.bundle.datasets.find((d) => d.id === 'serp');
  assert.equal(serp.status, 'measured');
  assert.ok(serp.observationId && !serp.reusedFrom);
  const [o] = rows('SELECT * FROM market_observations WHERE id=?', serp.observationId);
  assert.deepEqual([o.scope, o.provider, o.capability, o.subject_kind, o.status, o.item_count], ['market', 'dataforseo', 'serp', 'query', 'measured', 3]);
  assert.ok(objects.has(o.raw_key), 'raw answer in R2');
  assert.ok(o.subject_key.includes('kedainiai'), 'the query names the market');

  const second = await orch.runProviderSerpSnapshot(other, credentials, archive(other, 'run-2'));
  assert.equal(calls.length, 1, 'no second provider request');
  const reused = second.bundle.datasets.find((d) => d.id === 'serp');
  assert.equal(reused.reusedFrom, o.captured_at);
  assert.equal(reused.costUsd, 0);
  assert.equal(second.bundle.totalCostUsd, 0);
  assert.deepEqual(reused.rows, serp.rows, 'the reused answer gives the same normalized rows');
  assert.match(reused.attempts[0].detail, /Reused from the scan archive/);
  assert.deepEqual(rows('SELECT run_id, mode, cost_usd FROM observation_uses ORDER BY used_at, run_id').map((r) => [r.run_id, r.mode, r.cost_usd]), [['run-1', 'paid', 0.002], ['run-2', 'reused', 0]]);
});

test('a forced fresh run and an expired answer both ask the provider again; history keeps every answer', async () => {
  await orch.runProviderSerpSnapshot(alma, credentials, archive(alma, 'run-3', true));
  assert.equal(calls.length, 2, 'forced fresh');
  shim.sqlite.prepare("UPDATE market_observations SET fresh_until='2000-01-01T00:00:00.000Z'").run();
  await orch.runProviderSerpSnapshot(alma, credentials, archive(alma, 'run-4'));
  assert.equal(calls.length, 3, 'expired');
  assert.equal(rows("SELECT COUNT(*) AS n FROM market_observations WHERE capability='serp'")[0].n, 3, 'three dated answers to the same question');
});

test('a run without an archive behaves exactly as before and stores nothing', async () => {
  const before = rows('SELECT COUNT(*) AS n FROM market_observations')[0].n;
  const r = await orch.runProviderSerpSnapshot(alma, credentials);
  assert.equal(r.bundle.datasets.find((d) => d.id === 'serp').observationId, undefined);
  assert.equal(rows('SELECT COUNT(*) AS n FROM market_observations')[0].n, before);
});

test('the provider blueprint archives each dataset; a second run within freshness reuses all of them and spends nothing', async () => {
  const n0 = calls.length;
  const a = await orch.runProviderEvidenceBlueprint(alma, { profile: 'credit-saver', budgetLimitUsd: 1, credentials, archive: archive(alma, 'bp-1') });
  const paid = calls.length - n0;
  assert.ok(paid >= 2, 'SERP is fresh from run-4; the blueprint datasets were requested');
  assert.ok(a.bundle.datasets.filter((d) => d.status === 'measured').every((d) => d.observationId));
  const n1 = calls.length;
  // The same business again (backlink questions are about its own domain, so another business asks different questions).
  const b = await orch.runProviderEvidenceBlueprint(alma, { profile: 'credit-saver', budgetLimitUsd: 1, credentials, archive: archive(alma, 'bp-2') });
  assert.equal(calls.length, n1, 'nothing requested again');
  assert.equal(b.bundle.totalCostUsd, 0);
  assert.equal(b.bundle.requestCount, 0, 'reused answers do not count against the per-run request limit');
  const spend = await archiveLib.observationSpend(W, { runId: 'bp-2' });
  assert.ok(spend.every((s) => s.mode === 'reused' && s.costUsd === 0));
});

test('backfill turns datasets in past scans into observations once, without changing the scans', async () => {
  const evidence = { schemaVersion: '2.0', providerEvidence: { datasets: [
    { id: 'serp', providerId: 'serpapi', status: 'measured', endpoint: 'https://serpapi.com/search.json', query: 'kebabai kedainiai', location: 'Kedainiai,Lithuania', language: 'lt', device: 'desktop', capturedAt: '2026-09-01T10:00:00.000Z', costUsd: 0.01, itemCount: 1, rows: [{ position: 1, domain: 'kebabai.lt' }] },
    { id: 'backlink-summary', providerId: 'dataforseo', status: 'measured', endpoint: 'https://api.dataforseo.com/v3/backlinks/summary/live', target: 'kebabai.lt', capturedAt: '2026-09-01T10:00:00.000Z', costUsd: 0.02, rows: [{ rank: 5 }], metrics: { rank: 5 } },
    { id: 'anchors', providerId: 'dataforseo', status: 'not-measured', rows: [] },
  ] } };
  shim.sqlite.prepare("INSERT INTO canonical_scan_snapshots (id,business_id,status,evidence_state,source,summary,score_states_json,competitors_json,visibility_score,website_score,local_score,authority_score,provider_cost,created_at,evidence_json,evidence_hash,baseline_scan_id,coverage_percent,confidence,revision) VALUES ('scan-old','b-other','complete','measured','scan','','{}','[]',0,0,0,0,0.03,'2026-09-01T10:00:00.000Z',?,'h','',50,'medium',1)").run(JSON.stringify(evidence));
  const before = rows("SELECT evidence_json FROM scan_evidence_records WHERE id='scan-old'")[0].evidence_json;
  const r1 = await archiveLib.backfillScanObservations(W);
  assert.deepEqual([r1.scansWithProviderData, r1.created], [1, 2], 'two measured datasets; the unmeasured one is left out');
  const r2 = await archiveLib.backfillScanObservations(W);
  assert.equal(r2.created, 0, 'running it again creates nothing');
  assert.equal(rows("SELECT evidence_json FROM scan_evidence_records WHERE id='scan-old'")[0].evidence_json, before, 'the scan is unchanged');
  const back = rows("SELECT * FROM market_observations WHERE source LIKE 'scan:scan-old:%' ORDER BY capability");
  assert.deepEqual(back.map((o) => [o.capability, o.subject_kind, o.subject_key, o.raw_key, o.captured_at]), [['backlink-summary', 'domain', 'kebabai.lt', null, '2026-09-01T10:00:00.000Z'], ['serp', 'query', 'kebabai kedainiai', null, '2026-09-01T10:00:00.000Z']]);
});

test('prior knowledge: a business sees earlier market searches, its competitors and neighbours; never another business\'s private data', async () => {
  const req = { provider: 'google-search-console', endpoint: 'searchanalytics/query', capability: 'gsc', adapterVersion: 't', scope: 'private', subjectKind: 'domain', subjectKey: 'kebabai.lt', locationCode: '', language: '', device: '', request: { site: 'kebabai.lt' }, freshnessDays: 3 };
  await archiveLib.storeObservation(W, 'b-other', req, { hash: await archiveLib.requestHash(req), raw: { secret: 1 }, rows: [{ clicks: 10 }], itemCount: 1, costUsd: 0, taskId: '', capturedAt: now, source: 'test:private' });
  const p = await archiveLib.priorKnowledge(W, 'b-alma');
  assert.ok(p.marketSearches.length >= 3, 'earlier SERPs in Kedainiai');
  assert.ok(p.marketSearches[0].topDomains.includes('wolt.com'));
  assert.ok(p.competitors.some((c) => c.subject === 'domain:kebabai.lt' && c.capability === 'backlink-summary'), 'backfilled competitor data');
  assert.ok(!p.competitors.some((c) => c.capability === 'gsc'), 'the other business\'s Search Console data is not shown');
  assert.deepEqual(p.sameCityAndCategory.map((x) => x.businessId), ['b-other']);
  const own = await archiveLib.priorKnowledge(W, 'b-other');
  assert.ok(own.ownDomain.some((c) => c.capability === 'gsc'), 'a business sees its own private data');
  assert.equal(await archiveLib.priorKnowledge('another-workspace', 'b-alma'), null, 'other workspaces see nothing');
});
