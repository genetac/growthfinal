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
const kd = await import('../../../lib/keyword-discovery.ts');
const archiveLib = await import('../../../lib/market-observations.ts');
const sd = await import('../../../lib/standalone-discovery.ts');

const W = 'ws-kw';
const credentials = { dataforseo: { login: 'l', password: 'p', source: 'server-environment' }, serpapi: { apiKey: '', source: 'unavailable' }, valueserp: { apiKey: '', source: 'unavailable' } };
const none = { dataforseo: { login: '', password: '', source: 'unavailable' }, serpapi: { apiKey: '', source: 'unavailable' }, valueserp: { apiKey: '', source: 'unavailable' } };
const KNOWN = { 'kebabai kedainiai': [320, 0.4, 12], 'pica kedainiai': [590, 0.6, 18], 'picerija kedainiuose': [140, 0.3, 9], 'falafelis': [90, 0.2, 5] };
const calls = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  calls.push({ url: u, body: init?.body ? JSON.parse(init.body) : null });
  if (u.startsWith('https://places.googleapis.com')) return Response.json({ places: [{ id: 'p1', displayName: { text: 'Alma Chaab' }, formattedAddress: 'Didžioji g. 25, Kėdainiai', websiteUri: 'https://almachaab.lt', googleMapsUri: 'https://maps.google.com/?cid=1', rating: 4.8, userRatingCount: 210, primaryTypeDisplayName: { text: 'Restaurant' }, addressComponents: [{ longText: 'Kėdainiai', types: ['locality'] }] }] });
  const task = JSON.parse(init.body)[0];
  const item = (k) => ({ keyword: k, keyword_info: { search_volume: KNOWN[k][0], cpc: KNOWN[k][1], competition: 0.2, competition_level: 'LOW', monthly_searches: [{ year: 2026, month: 9, search_volume: KNOWN[k][0] }] }, keyword_properties: { keyword_difficulty: KNOWN[k][2] }, search_intent_info: { main_intent: 'transactional' } });
  const items = u.includes('keyword_ideas') ? ['picerija kedainiuose', 'falafelis'].map(item) : task.keywords.filter((k) => KNOWN[k]).map(item);
  return Response.json({ status_code: 20000, tasks_count: 1, tasks: [{ id: 'k' + calls.length, status_code: 20000, cost: 0.01, result: [{ items_count: items.length, items }] }] });
};
const run = (businessId, mode, seeds, extra = {}) => kd.discoverKeywords({ workspaceId: W, businessId, mode, seeds, country: 'Lithuania', credentials, archive: archiveLib.d1ObservationArchive({ workspaceId: W, businessId, runId: 'r-' + Math.random() }), ...extra });
const providerCalls = () => calls.filter((c) => c.url.includes('dataforseo')).length;

test('Lithuania maps to the Labs country market; seeds follow the provider limits', () => {
  assert.deepEqual(kd.labsMarket('Lithuania'), { locationName: 'Lithuania', languageCode: 'lt' });
  assert.deepEqual(kd.labsMarket('LT', 'en'), { locationName: 'Lithuania', languageCode: 'en' });
  assert.deepEqual(kd.normalizeSeeds(['  Pica  Kedainiai ', 'pica kedainiai', '', 'x'.repeat(81), 'a b c d e f g h i j k'], 700), ['pica kedainiai']);
});

test('overview: measured phrases get metrics; a phrase without data stays unknown, never zero', async () => {
  const r = await run('b1', 'overview', ['Kebabai Kedainiai', 'pica kedainiai', 'neegzistuoja xyz']);
  assert.equal(r.status, 'complete');
  assert.equal(providerCalls(), 1);
  const by = Object.fromEntries(r.keywords.map((k) => [k.keyword, k]));
  assert.deepEqual([by['kebabai kedainiai'].searchVolume, by['kebabai kedainiai'].keywordDifficulty, by['kebabai kedainiai'].adCompetitionLevel], [320, 12, 'LOW']);
  assert.deepEqual([by['neegzistuoja xyz'].status, by['neegzistuoja xyz'].searchVolume, by['neegzistuoja xyz'].keywordDifficulty], ['no-data', null, null]);
  assert.equal(r.costUsd, 0.01);
  const index = shim.sqlite.prepare("SELECT subject_key, status FROM market_observations WHERE capability='keyword-metrics' ORDER BY subject_key").all();
  assert.deepEqual(index.map((x) => [x.subject_key, x.status]), [['kebabai kedainiai', 'measured'], ['neegzistuoja xyz', 'empty'], ['pica kedainiai', 'measured']]);
});

test('overview for another client: only phrases without fresh data are requested', async () => {
  const r = await run('b2', 'overview', ['pica kedainiai', 'falafelis', 'neegzistuoja xyz']);
  assert.equal(providerCalls(), 2);
  assert.deepEqual(calls.at(-1).body[0].keywords, ['falafelis'], 'the two known phrases (one with no data) were not bought again');
  assert.equal(r.fromArchive, 2);
  assert.equal(r.keywords.find((k) => k.keyword === 'pica kedainiai').from, 'archive');
  const all = await run('b2', 'overview', ['pica kedainiai', 'falafelis']);
  assert.equal(providerCalls(), 2, 'all fresh: nothing requested');
  assert.equal(all.detail, 'Everything was already in the archive and fresh; nothing was requested.');
});

test('ideas: related phrases are indexed one by one; the same ideas request is reused', async () => {
  const r = await run('b1', 'ideas', ['pica'], { limit: 50 });
  assert.equal(calls.at(-1).body[0].limit, 50);
  assert.deepEqual(r.keywords.map((k) => k.keyword), ['picerija kedainiuose', 'falafelis']);
  assert.ok(shim.sqlite.prepare("SELECT COUNT(*) AS n FROM market_observations WHERE capability='keyword-metrics' AND subject_key='picerija kedainiuose'").get().n >= 1);
  const n = providerCalls();
  const again = await run('b2', 'ideas', ['pica'], { limit: 50 });
  assert.equal(providerCalls(), n, 'no second request');
  assert.match(again.detail, /Reused an archived answer/);
  assert.equal(again.costUsd, 0);
});

test('without credentials or below the reserve nothing is requested, and known phrases are still shown', async () => {
  const n = providerCalls();
  const off = await kd.discoverKeywords({ workspaceId: W, businessId: 'b3', mode: 'overview', seeds: ['pica kedainiai', 'kebabai vilnius'], country: 'Lithuania', credentials: none, archive: archiveLib.d1ObservationArchive({ workspaceId: W, businessId: 'b3', runId: 'x' }) });
  assert.deepEqual([off.status, off.keywords.map((k) => k.keyword)], ['not-configured', ['pica kedainiai']]);
  const cheap = await run('b3', 'overview', ['kebabai vilnius'], { budgetLimitUsd: 0.01 });
  assert.equal(cheap.status, 'skipped-budget');
  assert.equal(providerCalls(), n);
});

test('Google Places is the default source and its answers are archived and reused; the browser can be preferred', async () => {
  const overrides = { GOOGLE_PLACES_API_KEY: 'k', GROWTH_OS_PLACES_ENABLED: 'true', GROWTH_OS_COLLECTOR_URL: 'https://collector.example', GROWTH_OS_COLLECTOR_TOKEN: 't' };
  assert.equal(sd.standaloneDiscoveryReadiness(overrides).provider, 'google-places', 'Places first when both are configured (G4)');
  assert.equal(sd.standaloneDiscoveryReadiness({ ...overrides, GROWTH_OS_DISCOVERY_SOURCE: 'browser' }).provider, 'growth-os-browser', 'the browser can be chosen');
  const placesOnly = { GOOGLE_PLACES_API_KEY: 'k', GROWTH_OS_PLACES_ENABLED: 'true' };
  const arch = (id) => archiveLib.d1ObservationArchive({ workspaceId: W, businessId: null, runId: id });
  const q = { mode: 'business', business: 'Alma Chaab', city: 'Kėdainiai', country: 'Lithuania' };
  const n = calls.filter((c) => c.url.includes('places')).length;
  const first = await sd.discoverStandalone(q, 'run', 'search', placesOnly, W, arch('p1'));
  assert.equal(first.status, 'candidates');
  assert.equal(calls.filter((c) => c.url.includes('places')).length, n + 1);
  const second = await sd.discoverStandalone(q, 'run', 'search', placesOnly, W, arch('p2'));
  assert.equal(calls.filter((c) => c.url.includes('places')).length, n + 1, 'reused, not requested');
  assert.match(second.detail, /Reused from the scan archive/);
  assert.deepEqual(second.candidates.map((c) => c.name), first.candidates.map((c) => c.name));
  const o = shim.sqlite.prepare("SELECT provider, subject_kind, subject_key, scope FROM market_observations WHERE capability='places-text-search'").get();
  assert.deepEqual({ ...o }, { provider: 'google-places', subject_kind: 'area', subject_key: 'alma chaab, kėdainiai, lithuania', scope: 'market' });
  assert.ok(!JSON.stringify(shim.sqlite.prepare('SELECT * FROM market_observations').all()).includes('"k"'), 'the API key is not stored');
});
