import '../../helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createD1Shim } from '../../helpers/d1-shim.mjs';
import { configureTestDb } from '../../helpers/stub-db.mjs';
import { testBindings } from '../../helpers/stub-workers-env.mjs';

const shim = createD1Shim({ enforceD1Limits: true });
for (const f of readdirSync(new URL('../../../drizzle/', import.meta.url)).filter((x) => x.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../../../drizzle/' + f, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
configureTestDb(shim);
testBindings.DB = shim;
const objects = new Map();
testBindings.BUCKET = { async put(k, b) { objects.set(k, b); }, async get() { return null; } };
const lp = await import('../../../lib/link-prospects.ts');
const mp = await import('../../../lib/marketplace-observations.ts');
const ar = await import('../../../lib/market-observations.ts');
const orch = await import('../../../lib/provider-orchestration.ts');

const W = 'ws-g', now = new Date().toISOString();
shim.sqlite.prepare("INSERT INTO businesses (id, workspace_id, name, category, city, country, website, primary_goal, created_at, updated_at) VALUES ('b1',?,'Alma Chaab','restaurant','Kedainiai','Lithuania','https://almachaab.lt','more orders',?,?)").run(W, now, now);
shim.sqlite.prepare("INSERT INTO authority_prospects (id, business_id, opportunity_type, name, rationale, created_at) VALUES ('ap1','b1','local-media','Local food media','Local coverage',?)").run(now);
const ctx = { workspaceId: W, actor: 'owner@agency.lt' };

// Recorded DataForSEO answers, archived exactly as the adapter archives them (request built by the adapter's own function).
const gapTask = { targets: { 1: 'kebabas.lt', 2: 'falafelhouse.lt' }, exclude_targets: ['almachaab.lt'], include_subdomains: false, exclude_internal_backlinks: true, intersection_mode: 'all', rank_scale: 'one_hundred', limit: 20 };
const item = (domain, rank, a, b) => ({ domain_intersection: { 1: { target: domain, rank, backlinks: a }, 2: { target: domain, rank, backlinks: b } }, summary: { intersections_count: 2 } });
const gapRows = [item('kedainiukrastas.lt', 34, 3, 2), item('facebook.com', 100, 40, 12), item('maistas-blog.lt', 6, 1, 0), item('kebabas.lt', 20, 1, 1), item('jau-linkina.lt', 22, 2, 2), item('foodguide.de', 41, 2, 1)];
async function archive(path, task, rows, capturedAt = now) {
  const req = orch.dataForSeoObservationRequest(path, task);
  return ar.storeObservation(W, 'b1', req, { hash: await ar.requestHash(req), raw: null, rows, itemCount: rows.length, costUsd: 0.02, taskId: 't', capturedAt, source: 'test:recorded' });
}

test('nothing archived yet: no prospects and a clear note', async () => {
  const r = await lp.refreshLinkProspects(ctx, 'b1');
  assert.deepEqual([r.observation, r.created], [null, 0]);
  assert.match(r.note, /No link-gap scan/);
});

test('prospects come from the archived intersection with a stated reason; competitors, the business and existing linkers are skipped', async () => {
  const gap = await archive('backlinks/domain_intersection/live', gapTask, gapRows);
  assert.deepEqual([gap.capability, gap.subjectKind, gap.subjectKey], ['link-gap', 'domain', 'almachaab.lt']);
  await archive('backlinks/referring_domains/live', { target: 'almachaab.lt', limit: 100 }, [{ domain: 'jau-linkina.lt', rank: 22 }]);
  const r = await lp.refreshLinkProspects(ctx, 'b1');
  assert.equal(r.created, 4);
  assert.deepEqual(r.skipped.map((s) => s.domain).sort(), ['jau-linkina.lt', 'kebabas.lt']);
  const list = await lp.listLinkProspects(W, 'b1');
  const k = list.find((p) => p.domain === 'kedainiukrastas.lt');
  assert.match(k.reason, /links to kebabas\.lt and falafelhouse\.lt but not to almachaab\.lt \(5 links across them\); provider rank 34\/100\. Observed \d{4}-\d{2}-\d{2} in the link-gap scan\./);
  assert.deepEqual(k.flags, []);
  assert.equal(k.evidence.observationId, gap.id);
  assert.match(list.find((p) => p.domain === 'facebook.com').flags.join(), /Large platform/);
  assert.match(list.find((p) => p.domain === 'maistas-blog.lt').flags.join(' '), /Low provider rank \(6 of 100\)\. Links to only one compared competitor\./);
  assert.match(list.find((p) => p.domain === 'foodguide.de').flags.join(), /Foreign country domain \(\.de\)/);
  for (const p of list) assert.ok(p.reason.length > 40 && p.status === 'new');
});

test('review needs a reason to reject; a decided prospect keeps its status when the archive is read again', async () => {
  let list = await lp.listLinkProspects(W, 'b1');
  const fb = list.find((p) => p.domain === 'facebook.com'), k = list.find((p) => p.domain === 'kedainiukrastas.lt');
  await assert.rejects(lp.reviewLinkProspect(ctx, { id: fb.id, revision: fb.revision, action: 'reject' }), /Say why/);
  await lp.reviewLinkProspect(ctx, { id: fb.id, revision: fb.revision, action: 'reject', reason: 'Profile links only' });
  await lp.reviewLinkProspect(ctx, { id: k.id, revision: k.revision, action: 'shortlist' });
  await assert.rejects(lp.reviewLinkProspect(ctx, { id: k.id, revision: k.revision, action: 'reject', reason: 'x' }), /changed since/);
  await archive('backlinks/domain_intersection/live', { ...gapTask, limit: 21 }, gapRows, new Date(Date.parse(now) + 86_400_000).toISOString());
  const r = await lp.refreshLinkProspects(ctx, 'b1');
  assert.deepEqual([r.created, r.refreshed, r.kept], [0, 2, 2]);
  list = await lp.listLinkProspects(W, 'b1');
  assert.deepEqual([list.find((p) => p.domain === 'facebook.com').status, list.find((p) => p.domain === 'kedainiukrastas.lt').status], ['rejected', 'shortlisted']);
  assert.equal(list[0].domain, 'kedainiukrastas.lt', 'shortlisted first');
});

test('hand-over goes to the existing authority pipeline only for a shortlisted prospect, carrying the reason as evidence', async () => {
  const list = await lp.listLinkProspects(W, 'b1');
  const k = list.find((p) => p.domain === 'kedainiukrastas.lt'), m = list.find((p) => p.domain === 'maistas-blog.lt');
  const calls = [];
  const createTarget = async (input) => { calls.push(input); return 'authority_target_1'; };
  await assert.rejects(lp.handOverLinkProspect(ctx, { id: m.id, revision: m.revision, authorityProspectId: 'ap1', publisherName: '', contactChannel: 'email', contactValue: 'x@y.lt' }, createTarget), /Shortlist/);
  const h = await lp.handOverLinkProspect(ctx, { id: k.id, revision: k.revision, authorityProspectId: 'ap1', publisherName: 'Kėdainių kraštas', contactChannel: 'email', contactValue: 'redakcija@kedainiukrastas.lt' }, createTarget);
  assert.equal(h.authorityTargetId, 'authority_target_1');
  assert.deepEqual([calls[0].publisherUrl, calls[0].discoverySource, calls[0].authorityProspectId], ['https://kedainiukrastas.lt', 'link-gap archive', 'ap1']);
  assert.match(calls[0].evidenceNote, /links to kebabas\.lt and falafelhouse\.lt/);
  assert.equal(h.prospects.find((p) => p.id === k.id).status, 'handed_over');
  assert.deepEqual(await lp.authorityBriefs(W, 'b1'), [{ id: 'ap1', name: 'Local food media', opportunityType: 'local-media' }]);
  assert.deepEqual(await lp.authorityBriefs('other-ws', 'b1'), []);
});

// The Python adapter's own output for its fixture page is the recorded answer here, so both sides agree on the format.
function serviceAnswer() {
  const code = "import sys,json;sys.path.insert(0,'scrapling-service');sys.path.insert(0,'scrapling-service/tests');import marketplace,test_marketplace as t;print(json.dumps(marketplace.extract_listing(t.PAGE,'https://wolt.com/lt/ltu/kedainiai/restaurant/alma-chaab')))";
  const r = spawnSync('python3', ['-c', code], { encoding: 'utf8', cwd: new URL('../../../', import.meta.url).pathname });
  assert.equal(r.status, 0, r.stderr);
  return { status: 'observed', platform: 'wolt.com', requestedUrl: 'https://wolt.com/lt/ltu/kedainiai/restaurant/alma-chaab', finalUrl: 'https://wolt.com/lt/ltu/kedainiai/restaurant/alma-chaab', truncated: false, listing: JSON.parse(r.stdout), capturedAt: Date.parse(now) };
}

test('a marketplace listing from the Scrapling adapter is stored as a market observation, once per URL per day', async () => {
  const answer = serviceAnswer();
  const a = await mp.recordMarketplaceListing(W, 'b1', answer, 'own');
  const again = await mp.recordMarketplaceListing(W, 'b1', answer, 'own');
  assert.equal(again.observation.id, a.observation.id);
  assert.deepEqual([a.listing.name, a.listing.rating, a.listing.ratingCount, a.listing.menuItemCount, a.listing.medianPrice, a.listing.role], ['Alma Chaab', 9.2, 148, 3, 6.5, 'own']);
  const o = (await ar.visibleObservations(W, 'b2', { capability: 'marketplace-listing' }))[0];
  assert.deepEqual([o.provider, o.scope, o.subjectKind, o.costUsd, o.source], ['scrapling', 'market', 'url', 0, 'scrapling:wolt.com']);
  const next = { ...answer, capturedAt: Date.parse(now) + 86_400_000 * 7, listing: { ...answer.listing, ratingCount: 171, rating: 9.1 } };
  await mp.recordMarketplaceListing(W, 'b1', next, 'own');
  const h = await mp.marketplaceHistory(W, 'b1');
  assert.deepEqual([h.length, h[0].captures, h[0].change.ratingCount, h[0].change.rating, h[0].capturedFor], [1, 2, 23, -0.1, 'b1']);
});

test('only an observed answer from the current adapter is accepted', async () => {
  await assert.rejects(mp.recordMarketplaceListing(W, 'b1', { status: 'not_enabled', reason: 'host not allow-listed' }, 'own'), /did not observe a listing \(not_enabled: host not allow-listed\)/);
  await assert.rejects(mp.recordMarketplaceListing(W, 'b1', { status: 'observed', platform: 'wolt.com', finalUrl: 'https://wolt.com/x', listing: { adapterVersion: 'v0' } }, 'own'), /Unsupported adapter version/);
  await assert.rejects(mp.recordMarketplaceListing(W, 'nope', serviceAnswer(), 'own'), /Business not found/);
  const unknown = mp.normalizeServiceAnswer({ status: 'observed', platform: 'food.bolt.eu', finalUrl: 'https://food.bolt.eu/x', listing: { adapterVersion: 'marketplace-listing-v1', name: 'Venue' } }, 'x');
  assert.deepEqual([unknown.listing.rating, unknown.listing.ratingCount, unknown.listing.menuItemCount, unknown.listing.role], [null, null, 0, 'market'], 'unknown stays unknown');
});

test('the Python adapter suite passes (extraction, off by default, robots, one page)', () => {
  const r = spawnSync('python3', ['scrapling-service/tests/test_marketplace.py'], { encoding: 'utf8', cwd: new URL('../../../', import.meta.url).pathname });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Ran 7 tests[\s\S]*OK/);
});
