import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root=process.cwd();
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

function runModule(script){
  const run=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',script],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,`${run.stdout}\n${run.stderr}`);
}

test('v9.57 profile is explicit opt-in and includes first-party business outcomes without paid external monitoring',()=>{
  const url=pathToFileURL(path.join(root,'lib/monitoring-engine.ts')).href;
  runModule(String.raw`
    import assert from 'node:assert/strict';
    import {defaultMonitoringProfile,normalizeMonitoringProfile} from ${JSON.stringify(url)};
    const p=defaultMonitoringProfile();
    assert.equal(p.continuousAutopilotEnabled,false);
    assert.equal(p.paidExternalEnabled,false);
    assert.ok(p.sources.includes('business-outcomes'));
    const q=normalizeMonitoringProfile({continuousAutopilotEnabled:true,paidExternalEnabled:true,sources:['business-profile','business-outcomes']});
    assert.equal(q.continuousAutopilotEnabled,true);
    assert.equal(q.paidExternalEnabled,false);
    assert.deepEqual(q.sources,['business-profile','business-outcomes']);
  `);
});

test('v9.57 review, business outcome and recovery changes can trigger deterministic strategy reaction',()=>{
  const url=pathToFileURL(path.join(root,'lib/monitoring-engine.ts')).href;
  runModule(String.raw`
    import assert from 'node:assert/strict';
    import {compareMonitoringSnapshots,normalizeMonitoringProfile} from ${JSON.stringify(url)};
    const p=normalizeMonitoringProfile({sources:['business-profile','business-outcomes','website']});
    const point=(field,source,value,key=field)=>({key,source,field,scope:field==='business.outcome.summary'?{window:'30d'}:{},value,fingerprint:JSON.stringify(value),claimId:key+JSON.stringify(value),provider:'p',provenance:'first-party-measured',qualityState:'verified',observedAt:'x'});
    const snap=(points,hash,sources)=>({schemaVersion:1,engineVersion:'9.57',generatedAt:'x',sources,points,snapshotHash:hash,boundary:''});
    let changes=compareMonitoringSnapshots({previous:snap([point('business.profile.review.summary','business-profile',{totalReviewCount:10,averageRating:4.8,latestStarRating:5})],'a',['business-profile']),current:snap([point('business.profile.review.summary','business-profile',{totalReviewCount:11,averageRating:4.5,latestStarRating:1})],'b',['business-profile']),profile:p});
    assert.equal(changes[0].changeType,'regression'); assert.equal(changes[0].requiresStrategyRecompile,true); assert.equal(changes[0].severity,'high');
    changes=compareMonitoringSnapshots({previous:snap([point('business.outcome.summary','business-outcomes',{window:'30d',counts:{'lead.received':20,'booking.completed':8,'sale.recorded':5},revenue:2000,grossProfit:1000})],'a',['business-outcomes']),current:snap([point('business.outcome.summary','business-outcomes',{window:'30d',counts:{'lead.received':10,'booking.completed':4,'sale.recorded':2},revenue:900,grossProfit:400})],'b',['business-outcomes']),profile:p});
    assert.equal(changes[0].changeType,'regression'); assert.equal(changes[0].requiresStrategyRecompile,true);
    changes=compareMonitoringSnapshots({previous:snap([point('website.check.indexable','website',{status:'fail'})],'a',['website']),current:snap([point('website.check.indexable','website',{status:'pass'})],'b',['website']),profile:p});
    assert.equal(changes[0].changeType,'recovery'); assert.equal(changes[0].requiresStrategyRecompile,true);
  `);
});

test('v9.57 business outcome snapshot fingerprints ignore rolling period timestamps',()=>{
  const url=pathToFileURL(path.join(root,'lib/monitoring-engine.ts')).href;
  runModule(String.raw`
    import assert from 'node:assert/strict';
    import {buildMonitoringSnapshot,normalizeMonitoringProfile} from ${JSON.stringify(url)};
    const p=normalizeMonitoringProfile({sources:['business-outcomes']});
    const fact=(claimId,start,end)=>({key:'x',field:'business.outcome.summary',scope:{window:'30d',periodStart:start,periodEnd:end},value:{window:'30d',periodStart:start,periodEnd:end,counts:{'lead.received':10},revenue:100,currency:'EUR',rates:{leadToSale:.2}},claimId,provider:'growth-os-business-outcomes',provenance:'calculated',qualityState:'verified',confidence:90,observedAt:end,conflicted:false,competingClaimIds:[]});
    const a=await buildMonitoringSnapshot({facts:[fact('a','2026-07-01','2026-08-01')],profile:p,generatedAt:'2026-08-01'});
    const b=await buildMonitoringSnapshot({facts:[fact('b','2026-07-02','2026-08-02')],profile:p,generatedAt:'2026-08-02'});
    assert.equal(a.points[0].key,b.points[0].key); assert.equal(a.points[0].fingerprint,b.points[0].fingerprint);
  `);
});

test('v9.57 autopilot disposition never invents approval and only auto-dispatches Level 4/5 automatic eligibility',()=>{
  const url=pathToFileURL(path.join(root,'lib/continuous-autopilot.ts')).href;
  runModule(String.raw`
    import assert from 'node:assert/strict';
    import {executionDispositionFromPolicy,planContinuousAutopilot} from ${JSON.stringify(url)};
    assert.equal(executionDispositionFromPolicy({policyDecision:'automatic-eligible',autonomyLevel:3}),'not-requested');
    assert.equal(executionDispositionFromPolicy({policyDecision:'automatic-eligible',autonomyLevel:4}),'dispatch-automatic');
    assert.equal(executionDispositionFromPolicy({policyDecision:'eligible-after-approval',approvalId:''}),'not-requested');
    assert.equal(executionDispositionFromPolicy({policyDecision:'eligible-after-approval',approvalId:'approval:1',autonomyLevel:3}),'dispatch-approved');
    assert.equal(executionDispositionFromPolicy({policyDecision:'approval-required',autonomyLevel:5}),'await-approval');
    const change={id:'c1',source:'website',pointKey:'x',field:'website.check.indexable',scope:{},changeType:'regression',severity:'high',previousClaimId:'a',currentClaimId:'b',previousValue:null,currentValue:null,invalidatesVerification:false,requiresStrategyRecompile:true,requiresPolicyReevaluation:true,note:''};
    assert.equal(planContinuousAutopilot({enabled:false,changes:[change]}).decision,'observe-only');
    const enabled=planContinuousAutopilot({enabled:true,changes:[change]}); assert.equal(enabled.decision,'recompile'); assert.equal(enabled.shouldReevaluatePolicy,true);
  `);
});

test('v9.57 persistence, scheduler and product orchestration preserve policy-before-dispatch ordering',()=>{
  const schema=read('db/schema.ts'), boot=[read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), migration=read('drizzle/0042_continuous_autopilot.sql'), product=read('lib/product-data.ts'), worker=read('worker/index.ts');
  for(const source of [schema,boot,migration]){ assert.match(source,/continuous_autopilot_enabled/); assert.match(source,/continuous_autopilot_runs/); }
  const start=product.indexOf('export async function runContinuousAutopilotForMonitoringRun');
  const end=product.indexOf('export async function getBusinessMonitoringState',start);
  const segment=product.slice(start,end);
  const iCompile=segment.indexOf('compileNextBestAction');
  const iConnector=segment.indexOf('refreshConnectorCapabilityFramework');
  const iPolicy=segment.indexOf('evaluateCurrentActionPolicy');
  const iWorkflow=segment.indexOf('enqueueCurrentActionWorkflow');
  const iDispatch=segment.indexOf('dispatchExecutionWorkflow');
  assert.ok(iCompile>=0 && iConnector>iCompile && iPolicy>iConnector && iWorkflow>iPolicy && iDispatch>iWorkflow);
  assert.doesNotMatch(segment,/decideCurrentActionApproval\(/);
  assert.match(worker,/processDueContinuousMonitoring\(\{ limit: 5 \}\)/);
  assert.match(worker,/async scheduled/);
});

test('v9.57 first-party GBP observer uses the selected location and canonical aggregate state',()=>{
  const connections=read('lib/google-business-profile-connections.ts'), product=read('lib/product-data.ts');
  assert.match(connections,/observeGoogleBusinessProfileLocationState/);
  assert.match(connections,/phoneNumbers/); assert.match(connections,/regularHours/); assert.match(connections,/specialHours/); assert.match(connections,/serviceArea/);
  assert.match(product,/field: "business\.profile\.location\.state"/);
  assert.match(product,/field: "business\.profile\.review\.summary"/);
  assert.match(product,/syncWorkspaceGoogleBusinessProfileReviews/);
  assert.match(product,/syncWorkspaceMeasurements\(ownerEmail, actor, "business-profile"/);
});

test('v9.57 Digital Twin schema 18 and webhook/event vocabulary expose autopilot without claiming causality',()=>{
  const canonical=read('lib/canonical-evidence.ts'), contract=read('lib/public-api-contract.ts'), events=read('growth-os-core/packages/event-system/runtime.mjs');
  assert.match(canonical,/continuousAutopilot: \{ schemaVersion: 18 \}/);
  assert.match(canonical,/marketMemory: \{ schemaVersion: 19 \}/);
  assert.match(canonical,/schemaVersion: 19/);
  assert.match(canonical,/latestResolvedFact\(resolved, "monitoring\.autopilot"\)/);
  for(const event of ['autopilot.reacted','autopilot.approval_required','autopilot.dispatched','autopilot.blocked']) { assert.match(contract,new RegExp(event.replaceAll('.','\\.'))); assert.match(events,new RegExp(event.replaceAll('.','\\.'))); }
  assert.match(read('lib/continuous-autopilot.ts'),/never creates approval, weakens policy, invents economics, or treats monitoring drift as causal proof/);
});

test('v9.57 phone UI makes autopilot explicit opt-in and displays latest policy-governed reaction',()=>{
  const app=read('app/growth-os-app.tsx');
  assert.match(app,/Continuous Monitoring \+ Policy-Governed Autopilot · v9\.57/);
  assert.match(app,/name="continuousAutopilotEnabled"/);
  assert.match(app,/business-profile/); assert.match(app,/business-outcomes/);
  assert.match(app,/Monitoring never creates approval/);
  assert.match(app,/CONTINUOUS AUTOPILOT/);
});
