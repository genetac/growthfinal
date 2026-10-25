import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  BLUEPRINT_ACTIVITY,
  compileBlueprintManualLedger,
  compilePreparedBlueprintAssetPack,
  compileUnifiedGrowthControlCenter,
  UNIFIED_GROWTH_CONTROL_BOUNDARY,
} from '../lib/manual-blueprint-control.ts';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');

const action = {
  id:'a1', sourceType:'finding', sourceId:'f1', area:'content', areaLabel:'Content', priority:'P1', title:'Create event landing page', observed:'No dedicated event page observed.', why:'Capture qualified event intent.', where:['/events'], businessOutcome:'qualified event enquiries', evidenceConfidence:'high', evidenceRefs:['e1'], sourceUrls:['https://example.lt'], blockers:[], dependencies:[], commitmentIds:['c1'], recommendedMode:'assisted', governedExecutionEligible:true, manualSteps:['1. Define intent','2. Draft page','3. Apply manually','4. Re-scan'], assistedAssets:['page brief'], verification:['Public page returns 200','CTA works'], boundary:'guidance only'
};
const blueprint = {
  schemaVersion:1, modeVersion:'10C-v1', compiledAt:'2026-08-20T10:00:00.000Z', businessId:'b1', businessName:'Example', primaryOutcome:'qualified event enquiries', evidenceCoveragePercent:72,
  summary:{ blueprintActionCount:1, readyActionCount:1, blockedActionCount:0, completionSystemsReady:5, completionSystemsTotal:10, keywordCount:2, authorityOpportunityCount:1, contentRecommendationCount:1 },
  completionMatrix:[], nextActions:[action], blockedNext:[], actions:[action], keywords:[], authorityOpportunities:[], contentRecommendations:[], canonicalHints:[], rankingBoundary:'No ranking guarantee.', modeGuide:{ guidance:'guide',assisted:'prepare',governed:'policy' }, boundary:'10C'
};
const guidedSetup = {
  schemaVersion:1, modeVersion:'10D-v1', compiledAt:'2026-08-20T10:00:00.000Z', businessId:'b1', businessName:'Example', scanState:'scan-complete', aiReviewState:'review-ready',
  summary:{ completeLayers:8,totalLayers:11,requiredSetupRemaining:0,optionalSetupRemaining:3,assetPacksReady:1,assetPacksBlocked:0 },
  layers:[], nextSetupSteps:[],
  assetPacks:[{ id:'pack:a1',blueprintActionId:'a1',title:action.title,area:'content',priority:'P1',state:'ready-to-prepare',recommendedRecipeIds:['article_brief','content_creation'],assets:[{key:'page-brief',label:'Page brief',purpose:'Prepare page',preparationMode:'ai-draft',requiredEvidence:['e1']}],manualCompletion:action.manualSteps,verification:action.verification,boundary:'10D' }],
  aiReviewOverlay:{ draftReceiptCount:1,recipes:['scout_final_ai_review'],rule:'non-authoritative overlay' }, universalRule:'any business', boundary:'10D'
};
const business = { id:'b1', name:'Example', primaryGoal:'Increase qualified event enquiries' };

function event(actionName, createdAt, detail={}) {
  return { id:`evt-${createdAt}`, businessId:'b1', action:actionName, detail:JSON.stringify({actionId:'a1',...detail}), actor:'operator', createdAt };
}

test('Phase 10E compiles deterministic prepared packs without creating execution authority', () => {
  const pack = compilePreparedBlueprintAssetPack({ business, action, sourcePack:guidedSetup.assetPacks[0], aiJobs:[{ commitmentId:'c1',commitmentTitle:'Events',recipeId:'article_brief',recipeLabel:'Article brief',reason:'x',canPrepare:true,blockers:[],lastReceipt:null }] });
  assert.equal(pack.modeVersion,'10E-v1');
  assert.ok(pack.assets.some((row)=>row.key==='implementation-brief'));
  assert.ok(pack.assets.some((row)=>row.key==='page-content-blueprint'));
  assert.deepEqual(pack.eligibleAIJobs.map((row)=>row.recipeId),['article_brief']);
  assert.match(pack.boundary,/never equals independent verification/i);
});

test('Phase 10E manual ledger distinguishes prepared, applied and source-bound observed completion', () => {
  let ledger = compileBlueprintManualLedger({ businessId:'b1', actions:[action], activity:[event(BLUEPRINT_ACTIVITY.prepared,'2026-08-20T10:00:00.000Z')] });
  assert.equal(ledger[0].status,'prepared');
  ledger = compileBlueprintManualLedger({ businessId:'b1', actions:[action], activity:[event(BLUEPRINT_ACTIVITY.applied,'2026-08-20T11:00:00.000Z'),event(BLUEPRINT_ACTIVITY.prepared,'2026-08-20T10:00:00.000Z')] });
  assert.equal(ledger[0].status,'applied-awaiting-observation');
  ledger = compileBlueprintManualLedger({ businessId:'b1', actions:[action], activity:[event(BLUEPRINT_ACTIVITY.observedComplete,'2026-08-20T12:00:00.000Z',{sourceUrl:'https://example.lt/events'})] });
  assert.equal(ledger[0].status,'observed-complete');
});

test('Phase 10E control center gives one next step and activates re-scan only after apply', () => {
  let control = compileUnifiedGrowthControlCenter({ business, blueprint, guidedSetup, activity:[] });
  assert.equal(control.next.kind,'prepare');
  control = compileUnifiedGrowthControlCenter({ business, blueprint, guidedSetup, activity:[event(BLUEPRINT_ACTIVITY.prepared,'2026-08-20T10:00:00.000Z')] });
  assert.equal(control.next.kind,'apply');
  control = compileUnifiedGrowthControlCenter({ business, blueprint, guidedSetup, activity:[event(BLUEPRINT_ACTIVITY.applied,'2026-08-20T11:00:00.000Z')] });
  assert.equal(control.next.kind,'rescan');
  assert.equal(control.summary.awaitingObservation,1);
});

test('Phase 10E phone + dossier simplify navigation while preserving canonical execution boundary', () => {
  const mobile = read('app/mobile-operator-workspace.tsx');
  const app = read('app/growth-os-app.tsx');
  const actionRoute = read('app/api/mobile-operator/blueprint-action/route.ts');
  const assetRoute = read('app/api/mobile-operator/blueprint-asset/route.ts');
  assert.match(mobile,/Canonical action control/);
  assert.match(mobile,/Canonical GrowthAction ledger/);
  assert.match(mobile,/Re-scan result/);
  assert.match(app,/Operating flow, setup and manual completion ledger/);
  assert.match(app,/Operator control/);
  assert.match(app,/Primary dossier sections/);
  assert.match(app,/More analysis/);
  assert.doesNotMatch(actionRoute,/executeConnector\(|runExecution\(|authorizePolicy\(|publishContent\(|sendEmail\(/i);
  assert.doesNotMatch(assetRoute,/executeConnector\(|runExecution\(|authorizePolicy\(|publishContent\(|sendEmail\(/i);
  assert.match(UNIFIED_GROWTH_CONTROL_BOUNDARY,/manual guidance loop/i);
});
