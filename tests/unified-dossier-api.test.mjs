import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
registerHooks({ resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); } });
const shim = createD1Shim();
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
configureTestDb(shim);
const flow = await import('../lib/research-requests.ts');
const route = await import('../app/api/unified-dossier/route.ts');
const { persistAnalysisArtifact } = await import('../lib/versioned-analysis-artifacts.ts');
const owner = 'unified-fixture@growth-os.local';
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = owner;
process.env.GROWTH_OS_REQUIRE_AUTH = 'false';
let businessId;
const get = id => route.GET(new Request('http://localhost/api/unified-dossier?businessId=' + encodeURIComponent(id)));
const counts = () => ['scans','research_jobs','analysis_artifacts'].map(table => shim.sqlite.prepare(`SELECT count(*) n FROM ${table}`).get().n);
test('confirmed candidate opens one persisted dossier; reading never starts research', async () => {
  await flow.createResearchRequest(owner, owner, { id: 'dossier-request', business: 'Synthetic Dossier' });
  const captured = await flow.captureResearchCandidates(owner, owner, 'dossier-request', [{ name: 'Synthetic Dossier', sourceUrl: 'https://www.google.com/maps/place/synthetic-dossier', website: 'https://wolt.com/restaurant/synthetic', address: 'Synthetic Street' }]);
  businessId = captured.candidates[0].id;
  await flow.selectResearchCandidate(owner, owner, 'dossier-request', businessId);
  await flow.confirmResearchIdentity(owner, owner, 'dossier-request', businessId, 1);
  const before = counts();
  const response = await get(businessId);
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  const dossier = await response.json();
  assert.equal(dossier.businessId, businessId);
  assert.equal(dossier.research[0].id, 'dossier-request');
  assert.equal(dossier.research[0].jobs.length, 1);
  assert.equal(dossier.presentation.identity.website, '');
  assert.equal(dossier.blueprint.keywords.length, 0);
  assert.equal(dossier.artifacts.length, 0);
  assert.equal(dossier.guidedSetup.scanState, 'not-scanned', 'Planning proposals must not mark a queued scan as completed');
  const { researchPipelineLayers } = await import('../lib/research-pipeline.ts');
  assert.equal(researchPipelineLayers({ confirmed: true, evidence: [{field:'identity.address',value:'Website contact address'}], pages:1, areaListings:0, keywordIdeas:1, providerDatasetIds:[],compilerReady:false,aiDraftReady:false,missingCompilerClaims:[],jobStatus:'queued' }).find(layer=>layer.id==='maps').status,'not-observed','A website address is not a Maps observation');
  assert.deepEqual(counts(), before);
  assert.equal(dossier.blueprint.actionAuthority.canonicalActionCount, 0);
});
test('saved full plan output remains readable but stale evidence is explicitly flagged', async () => {
  const first = await (await get(businessId)).json();
  await persistAnalysisArtifact({ workspaceId: shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id, businessId, artifactType: 'seo-geo-master-plan', evidenceHash: 'outdated-evidence', output: { title: 'Synthetic saved plan', keywords: ['synthetic term'] } });
  const dossier = await (await get(businessId)).json();
  assert.equal(dossier.artifacts.length, 1);
  assert.equal(dossier.artifacts[0].freshness, 'stale-evidence');
  assert.equal(dossier.artifacts[0].output.title, 'Synthetic saved plan');
  assert.equal(dossier.evidenceHash, first.evidenceHash);
});
test('business-filtered request history survives the general 50-request listing limit', async () => {
  for (let i=0;i<52;i++) await flow.createResearchRequest(owner, owner, { id: 'later-request-'+i, business: 'Later synthetic '+i });
  const dossier = await (await get(businessId)).json();
  assert.equal(dossier.research[0].id, 'dossier-request');
});
test('a compiler run bound to removed evidence cannot supply current action authority', async () => {
  const workspaceId = shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id;
  const at = new Date().toISOString();
  shim.sqlite.prepare("INSERT INTO strategy_compiler_runs(id,workspace_id,business_id,evidence_claim_ids_json,created_at,updated_at) VALUES(?,?,?,'[\"missing-claim\"]',?,?)").run('synthetic-stale-run', workspaceId, businessId, at, at);
  const dossier = await (await get(businessId)).json();
  assert.equal(dossier.compilerBinding.status, 'requires-refresh');
  assert.equal(dossier.blueprint.actionAuthority.canonicalActionCount, 0);
});
test('cross-workspace reads and unauthenticated strict-mode reads are refused', async () => {
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = 'other-unified@growth-os.local';
  try { const response = await get(businessId); assert.ok(response.status >= 400); } finally { process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = owner; }
  process.env.GROWTH_OS_REQUIRE_AUTH = 'true';
  try { const response = await get(businessId); assert.ok(response.status >= 400); } finally { process.env.GROWTH_OS_REQUIRE_AUTH = 'false'; }
});
