import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root,p),'utf8');

test('Step 4 persists versioned analysis artifacts bound to canonical evidence', () => {
  const schema = read('db/schema.ts');
  const migration = read('drizzle/0052_versioned_analysis_artifacts.sql');
  const artifacts = read('lib/versioned-analysis-artifacts.ts');
  assert.match(schema,/analysisArtifacts = sqliteTable\(\s*"analysis_artifacts"/);
  assert.match(migration,/CREATE TABLE IF NOT EXISTS analysis_artifacts/);
  assert.match(migration,/evidence_hash text NOT NULL/);
  assert.match(artifacts,/stale-evidence/);
  assert.match(artifacts,/stale-strategy/);
  assert.match(artifacts,/artifactEvidenceHash !== input\.currentEvidenceHash/);
  assert.match(artifacts,/artifactRun !== currentRun/);
});

test('AI analyses are artifacts, never action authority', () => {
  const zb = read('lib/zero-budget-growth-ai.ts');
  const runner = read('lib/internal-ai-job-runner.ts');
  const review = read('lib/seo-geo-master-review-ai.ts');
  const registry = read('lib/internal-ai-job-registry.ts');
  assert.match(zb,/persistAnalysisArtifact/);
  assert.match(zb,/artifactType: "zero-budget-ai"/);
  assert.match(runner,/persistVersionedAIArtifact/);
  assert.match(registry,/CANONICAL EVIDENCE HASH/);
  assert.match(review,/artifactType: "final-ai-review"/);
  assert.match(review,/Strategy Compiler remains the decision layer/);
  assert.match(review,/Never guarantee #1 rankings/);
});

test('mobile and client dossier expose current/stale analysis and SEO GEO master plan', () => {
  const mobile = read('lib/mobile-operator.ts');
  const ui = read('app/mobile-operator-workspace.tsx');
  const dossier = read('app/dossier/[token]/page.tsx');
  const pdf = read('lib/dossier-pdf.mjs');
  assert.match(mobile,/compileSeoGeoMasterPlan/);
  assert.match(mobile,/analysisArtifactSummary/);
  assert.match(ui,/Canonical SEO \/ GEO master plan/);
  assert.match(ui,/Run DeepSeek Master Review/);
  assert.match(ui,/Evidence-bound freshness/);
  assert.match(dossier,/Versioned SEO \/ GEO plan/);
  assert.match(pdf,/canonical\?\.commands \|\| data\.tasks/);
  assert.match(pdf,/SEO \/ GEO master plan/);
});

test('ordinary local-business content does not default to FAQPage structured data', () => {
  const campaign = read('lib/campaign-compiler.ts');
  const product = read('lib/product-data.ts');
  const master = read('lib/seo-geo-master-plan.ts');
  assert.doesNotMatch(campaign,/schemaTypes: \[[^\]]*"FAQPage"/);
  assert.doesNotMatch(product,/schemaRecommendation: \[[^\]]*"FAQPage"/);
  assert.match(master,/do not rely on FAQPage rich-result markup as a default SEO tactic/);
});

test('SEO GEO master plan compiles zero-budget website and article proposals without synthetic metrics', async () => {
  const source = read('lib/seo-geo-master-plan.ts');
  const output = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
  const tmp = path.join(os.tmpdir(),`seo-geo-master-plan-${process.pid}.mjs`);
  fs.writeFileSync(tmp,output);
  const mod = await import(`${pathToFileURL(tmp).href}?v=${Date.now()}`);
  const business = { id:'biz_1', name:'Example', category:'Restaurant', city:'Kaunas', country:'Lithuania', website:'https://example.lt', primaryGoal:'reservations' };
  const canonicalAction = { id:'bp_canon', priority:'P1', area:'website', title:'Fix primary service page', businessOutcome:'reservations', where:['/service'], why:'Canonical evidence shows the destination is incomplete.', evidenceRefs:['claim_1'], verification:['re-scan'], actionAuthority:'canonical-growth-action', canonicalGrowthActionId:'ga_1', compilerRunId:'run_1' };
  const blueprint = { actions:[canonicalAction], nextActions:[canonicalAction], blockedNext:[], contentRecommendations:[], keywords:[] };
  const zeroBudget = { keywords:[
    { id:'kw_com', keyword:'restaurant kaunas', intent:'commercial local', opportunityScore:90, destination:'/restaurant-kaunas', recommendedAsset:'Kaunas restaurant landing page', why:'Observed market language and business fit.', evidenceRefs:['claim_kw'], searchVolume:null, currentPosition:null },
    { id:'kw_info', keyword:'how to choose restaurant for event', intent:'informational guide', opportunityScore:82, destination:'/guides/event-restaurant', recommendedAsset:'Event restaurant guide', why:'Observed informational customer intent.', evidenceRefs:['claim_info'], searchVolume:null, currentPosition:null },
  ], authorityResearch:[], aiEnrichment:null };
  const plan = mod.compileSeoGeoMasterPlan({ business, evidenceHash:'hash_1', compilerRunId:'run_1', nextBestActionId:'ga_1', evidence:[{claimId:'claim_1',field:'website.check.single-h1',value:'fail',provider:'scout',sourceUrl:'https://example.lt',observedAt:'2026-08-21T00:00:00Z',confidence:.9}], blueprint, zeroBudget, accessReadiness:[] , generatedAt:'2026-08-21T00:00:00Z'});
  assert.equal(plan.evidenceHash,'hash_1');
  assert.ok(plan.websiteArchitecture.some((row)=>row.targetIntent.includes('restaurant kaunas')));
  assert.ok(plan.articlePlan.some((row)=>row.targetIntent.includes('how to choose restaurant for event')));
  assert.equal(plan.nextSequence[0].canonicalGrowthActionId,'ga_1');
  assert.equal(JSON.stringify(plan).includes('FAQPage'),true,'plan boundary may mention FAQPage as a non-default rule');
  assert.equal(JSON.stringify(plan).includes('searchVolume'),false,'master plan must not invent or promote synthetic search volume');
});
