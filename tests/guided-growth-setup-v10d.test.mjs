import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { compileGuidedGrowthSetup, GUIDED_GROWTH_SETUP_BOUNDARY } from '../lib/guided-growth-setup.ts';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');

const business = {
  id:'b1', workspaceId:'w1', name:'Example Business', category:'Restaurant', city:'Kedainiai', country:'Lithuania',
  website:'https://example.lt', phone:'', address:'', primaryGoal:'Increase reservations', status:'scanned', isDemo:false,
  visibilityScore:0, websiteScore:0, localScore:0, authorityScore:0, createdAt:'2026-08-20T00:00:00.000Z', updatedAt:'2026-08-20T00:00:00.000Z'
};

const blueprint = {
  schemaVersion:1, modeVersion:'10C-v1', compiledAt:'2026-08-20T12:00:00.000Z', businessId:'b1', businessName:'Example Business', primaryOutcome:'Increase reservations', evidenceCoveragePercent:70,
  summary:{ blueprintActionCount:2, readyActionCount:2, blockedActionCount:0, completionSystemsReady:4, completionSystemsTotal:10, keywordCount:1, authorityOpportunityCount:1, contentRecommendationCount:1 },
  completionMatrix:[], nextActions:[], blockedNext:[],
  actions:[
    { id:'a1', sourceType:'finding', sourceId:'f1', area:'content', areaLabel:'Content', priority:'P1', title:'Build event landing page', observed:'No dedicated event page was observed.', why:'Support event enquiries', where:['Website'], businessOutcome:'reservations', evidenceConfidence:'high', evidenceRefs:['e1'], sourceUrls:['https://example.lt'], blockers:[], dependencies:[], commitmentIds:['c1'], recommendedMode:'assisted', governedExecutionEligible:true, manualSteps:['1. Draft page','2. Review facts','3. Publish manually','4. Re-scan'], assistedAssets:['page blueprint'], verification:['Page exists','CTA works'], boundary:'guidance only' },
    { id:'a2', sourceType:'authority', sourceId:'auth1', area:'authority', areaLabel:'Authority / backlinks', priority:'P1', title:'Qualify local publisher', observed:'A local publisher candidate exists.', why:'Build legitimate corroboration', where:['Publisher'], businessOutcome:'reservations', evidenceConfidence:'medium', evidenceRefs:['e2'], sourceUrls:['https://publisher.example'], blockers:[], dependencies:[], commitmentIds:[], recommendedMode:'assisted', governedExecutionEligible:false, manualSteps:['1. Open source','2. Check relevance','3. Draft outreach','4. Verify placement'], assistedAssets:['qualification'], verification:['Source is legitimate','Placement is observed'], boundary:'guidance only' }
  ],
  keywords:[{ id:'k1', keyword:'events kedainiai', intent:'commercial', source:'observed', evidenceState:'observed', searchVolume:null, currentPosition:null, destination:'/events', recommendedAsset:'landing page', businessOutcome:'reservations', evidenceRefs:['e1'], note:'volume unavailable' }],
  authorityOpportunities:[{ id:'x1', publisher:'Local Publisher', url:'https://publisher.example', source:'manual', evidenceState:'observed', relevance:'local', recommendedDestination:'/events', contentAngle:'local event guide', manualNextStep:'qualify', risk:'unknown until checked' }],
  contentRecommendations:[{ id:'cr1', title:'Events page', format:'landing page', primaryIntent:'commercial', targetDestination:'/events', targetQueries:['events kedainiai'], whyNow:'gap', evidenceState:'observed', authoritySynergy:['Local Publisher'], requiredSections:['offers','CTA'], verification:['page observed'] }],
  canonicalHints:[], rankingBoundary:'No ranking guarantee.', modeGuide:{ guidance:'guide', assisted:'prepare', governed:'policy' }, boundary:'10C'
};

test('Phase 10D compiles universal post-scan setup layers and assisted asset packs', () => {
  const plan = compileGuidedGrowthSetup({
    business, blueprint,
    providerConnections:[{ id:'pc1',workspaceId:'w1',businessId:'b1',providerId:'search-console',status:'connected',mode:'managed-oauth',externalAccountId:'',externalLocationName:'',externalLocationLabel:'',scopes:[],hasRefreshToken:true,accessTokenExpiresAt:null,lastError:'',connectedBy:'owner',connectedAt:'2026-08-20T00:00:00.000Z',refreshedAt:null,revokedAt:null,updatedAt:'2026-08-20T00:00:00.000Z' }],
    connectionChecks:[{ id:'cc1',workspaceId:'w1',businessId:'b1',providerId:'dataforseo',status:'connected',message:'ok',capabilitiesJson:'[]',evidenceState:'observed',latencyMs:20,checkedAt:'2026-08-20T00:00:00.000Z' }],
    providerMeasurements:[], aiRouter:{ engineVersion:'x', routes:[], boundary:'router' }, aiReceipts:[]
  });
  assert.equal(plan.modeVersion,'10D-v1');
  assert.equal(plan.layers.length,11);
  assert.equal(plan.scanState,'scan-complete');
  assert.ok(plan.assetPacks.some((p)=>p.assets.some((a)=>a.key==='page-brief')));
  assert.ok(plan.assetPacks.some((p)=>p.assets.some((a)=>a.key==='qualification')));
  assert.ok(plan.layers.some((l)=>l.key==='search-console' && l.status==='complete'));
  assert.ok(plan.layers.some((l)=>l.key==='research-providers' && l.status==='complete'));
});

test('Phase 10D preserves manual completion and treats AI as non-authoritative overlay', () => {
  const plan = compileGuidedGrowthSetup({ business, blueprint, aiRouter:{ engineVersion:'x', routes:[], boundary:'router' } });
  assert.match(plan.aiReviewOverlay.rule,/non-authoritative/i);
  assert.match(plan.boundary,/never treats AI output as evidence/i);
  assert.ok(plan.layers.every((l)=>l.steps.every((s)=>s.manualFallback.length>20)));
  assert.ok(plan.nextSetupSteps.length>0);
  assert.match(GUIDED_GROWTH_SETUP_BOUNDARY,/never.*changes DNS\/GBP\/website/i);
});

test('Phase 10D is wired into dossier and phone surfaces without a second execution engine', () => {
  const app = read('app/growth-os-app.tsx');
  const mobile = read('app/mobile-operator-workspace.tsx');
  const server = read('lib/mobile-operator.ts');
  const compiler = read('lib/guided-growth-setup.ts');
  const importPipeline = read('lib/product-data.ts');
  assert.match(app,/Phase 10D · universal setup navigator/);
  assert.match(app,/Assisted asset packs/);
  assert.match(mobile,/Phase 10D · Setup navigator/);
  assert.match(server,/compileGuidedGrowthSetup/);
  assert.match(importPipeline,/extension-ai-review-imported-v10d/);
  assert.match(importPipeline,/non-authoritative-ai-review/);
  assert.doesNotMatch(compiler,/executeConnector\(|runExecution\(|approveAction\(|authorizePolicy\(|publishContent\(|sendEmail\(/i);
});
