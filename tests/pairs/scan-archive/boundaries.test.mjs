import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createD1Shim } from '../../helpers/d1-shim.mjs';
import { configureTestDb } from '../../helpers/stub-db.mjs';
import { testBindings } from '../../helpers/stub-workers-env.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

const shim = createD1Shim({ enforceD1Limits: true });
for (const f of readdirSync(new URL('../../../drizzle/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) shim.exec(read('drizzle/' + f).replaceAll('--> statement-breakpoint', ''));
configureTestDb(shim);
testBindings.DB = shim;
let failPut = false;
const objects = new Map();
testBindings.BUCKET = {
  async put(key, bytes) { if (failPut) throw new Error('R2 unavailable'); objects.set(key, new Uint8Array(bytes)); },
  async get(key) { const x = objects.get(key); return x ? { body: new Response(x).body } : null; },
};
const lib = await import('../../../lib/market-observations.ts');
const orch = await import('../../../lib/provider-orchestration.ts');
const W = 'ws-b', now = new Date().toISOString();
shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES ('b1',?,'A','restaurant','Kaunas','Lithuania','https://a.lt','x',?,?)").run(W, now, now);
const biz = { id: 'b1', workspaceId: W, name: 'A', category: 'restaurant', city: 'Kaunas', country: 'Lithuania', website: 'https://a.lt', phone: '', address: '', primaryGoal: 'x' };
const credentials = { dataforseo: { login: 'secret-login', password: 'secret-password', source: 'server-environment' }, serpapi: { apiKey: '', source: 'unavailable' }, valueserp: { apiKey: '', source: 'unavailable' } };
let calls = 0;
globalThis.fetch = async () => { calls++; return Response.json({ status_code: 20000, tasks_count: 1, tasks: [{ id: 't' + calls, status_code: 20000, cost: 0.002, result: [{ items_count: 1, items: [{ type: 'organic', rank_absolute: 1, domain: 'x.lt', url: 'https://x.lt/' }] }] }] }); };

test('private observations are never reused, even for the same business and the same request', async () => {
  const req = { provider: 'p', endpoint: 'e', capability: 'c', adapterVersion: 'v', scope: 'private', subjectKind: 'domain', subjectKey: 'a.lt', locationCode: '', language: '', device: '', request: { q: 1 }, freshnessDays: 30 };
  const hash = await lib.requestHash(req);
  await lib.storeObservation(W, 'b1', req, { hash, raw: { result: [] }, rows: [], itemCount: 0, costUsd: 0, taskId: '', capturedAt: now, source: 'test' });
  assert.equal(await lib.d1ObservationArchive({ workspaceId: W, businessId: 'b1', runId: 'r' }).reusable(hash, now), null);
  assert.match(read('lib/market-observations.ts'), /request_hash=\? AND scope='market' AND raw_key IS NOT NULL AND fresh_until>\?/);
});

test('if archiving fails, the paid answer is still returned and the dataset says it was not archived', async () => {
  failPut = true;
  const r = await orch.runProviderSerpSnapshot(biz, credentials, lib.d1ObservationArchive({ workspaceId: W, businessId: 'b1', runId: 'r-fail' }));
  failPut = false;
  const serp = r.bundle.datasets.find((d) => d.id === 'serp');
  assert.equal(serp.status, 'measured');
  assert.equal(serp.observationId, undefined);
  assert.equal(calls, 1);
});

test('credentials never reach the archive; the request hash ignores key order', async () => {
  await orch.runProviderSerpSnapshot(biz, credentials, lib.d1ObservationArchive({ workspaceId: W, businessId: 'b1', runId: 'r-ok' }));
  const dump = JSON.stringify(shim.sqlite.prepare('SELECT * FROM market_observations').all()) + JSON.stringify(shim.sqlite.prepare('SELECT * FROM observation_uses').all()) + [...objects.values()].map((b) => b.length).join();
  assert.ok(!/secret-login|secret-password|Authorization/.test(dump));
  const a = await lib.requestHash({ provider: 'p', endpoint: '/x', request: { a: 1, b: { d: 2, c: 3 } } });
  const b = await lib.requestHash({ provider: 'p', endpoint: 'x', request: { b: { c: 3, d: 2 }, a: 1 } });
  assert.equal(a, b);
});

test('the archive writes only its own tables, never updates or deletes an observation, and the route checks workspace access', () => {
  const src = read('lib/market-observations.ts');
  assert.ok(!/UPDATE market_observations|DELETE FROM market_observations/.test(src), 'observations are append-only');
  assert.ok(!/INSERT INTO (?!market_observations|observation_uses)\w+/.test(src));
  const route = read('app/api/scan-archive/route.ts');
  assert.match(route, /ownerFromRequest\(request, "read"\)/);
  assert.match(route, /ownerFromRequest\(request, "operate"\)/);
  assert.match(read('lib/provider-orchestration.ts'), /return archive \? archiveContext\.run\(archive, fn\) : fn\(\);/);
  const mig = read('drizzle/0078_market_observations.sql');
  assert.match(mig, /CREATE UNIQUE INDEX `market_observation_source_idx`/);
});
