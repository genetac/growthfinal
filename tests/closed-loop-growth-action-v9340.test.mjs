import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const moduleUrl = (file) => pathToFileURL(path.join(root, file)).href;
const runModuleScript = (script) => {
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
};

test('v9.34 persists implementation, cost and measurement as protected GrowthAction fields', () => {
  const schema = read('db/schema.ts');
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  const migration = read('drizzle/0029_closed_loop_growth_action.sql');
  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /implementation_json/);
    assert.match(source, /cost_json/);
    assert.match(source, /measurement_plan_json/);
  }
  const lock = read('lib/ai-strategy-augmentation.ts');
  for (const field of ['implementation', 'cost', 'measurementPlan']) {
    assert.match(lock, new RegExp(`"${field}"`));
  }
  const product = read('lib/product-data.ts');
  assert.match(product, /implementationJson: JSON\.stringify\(action\.implementation\)/);
  assert.match(product, /costJson: JSON\.stringify\(action\.cost\)/);
  assert.match(product, /measurementPlanJson: JSON\.stringify\(action\.measurementPlan\)/);
});

test('v9.34 compiles an approved immutable release into one exact executable Next Best Action', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compileDeterministicOpportunities } from ${JSON.stringify(moduleUrl('lib/opportunity-compiler.ts'))};
    const fact={key:'managed',field:'managed-site.release.state',scope:{releaseId:'rel_2'},value:{releaseId:'rel_2',managedSiteId:'site_1',websiteRevisionId:'rev_2',releaseNumber:2,status:'approved',publicPath:'/managed/acme/',previousActiveReleaseId:'rel_1'},claimId:'claim_1',provider:'growth-os-managed-site-state',provenance:'first-party-measured',qualityState:'verified',confidence:100,observedAt:'2026-08-16T00:00:00.000Z',conflicted:false,competingClaimIds:[]};
    const business={id:'b1',workspaceId:'w1',name:'Acme',category:'Plumber',city:'Vilnius',country:'LT',website:'/managed/acme/',phone:'',address:'',primaryGoal:'Leads',status:'ready',isDemo:false,visibilityScore:0,websiteScore:0,localScore:0,authorityScore:0,createdAt:'',updatedAt:''};
    const bundle=await compileDeterministicOpportunities({business,resolved:{managed:fact},generatedAt:'2026-08-16T00:00:00.000Z'});
    const action=bundle.nextBestAction;
    assert.equal(action.actionType,'website.release.activate');
    assert.equal(action.executionConnector,'growth-os-managed-site');
    assert.equal(action.implementation.releaseId,'rel_2');
    assert.equal(action.implementation.websiteRevisionId,'rev_2');
    assert.equal(action.cost.amount,0);
    assert.equal(action.cost.providerCost,0);
    assert.equal(action.reversible,true);
    assert.equal(action.rollback.targetReleaseId,'rel_1');
    assert.equal(action.measurementPlan.method,'privacy-analytics-window-comparison');
    assert.deepEqual(action.dependencies,['managed-site.release:rel_2:approved']);
    assert.equal(action.status,'ready');
  `;
  runModuleScript(script);
});

test('v9.34 does not claim reversibility when no concrete rollback target exists', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compileDeterministicOpportunities } from ${JSON.stringify(moduleUrl('lib/opportunity-compiler.ts'))};
    const fact={key:'managed',field:'managed-site.release.state',scope:{releaseId:'rel_1'},value:{releaseId:'rel_1',managedSiteId:'site_1',websiteRevisionId:'rev_1',releaseNumber:1,status:'approved',publicPath:'/managed/acme/',previousActiveReleaseId:''},claimId:'claim_1',provider:'growth-os-managed-site-state',provenance:'first-party-measured',qualityState:'verified',confidence:100,observedAt:'2026-08-16T00:00:00.000Z',conflicted:false,competingClaimIds:[]};
    const business={id:'b1',workspaceId:'w1',name:'Acme',category:'Plumber',city:'Vilnius',country:'LT',website:'',phone:'',address:'',primaryGoal:'Leads'};
    const action=(await compileDeterministicOpportunities({business,resolved:{managed:fact},generatedAt:'2026-08-16T00:00:00.000Z'})).nextBestAction;
    assert.equal(action.reversible,false);
    assert.deepEqual(action.rollback,{});
  `;
  runModuleScript(script);
});

test('v9.34 derives connector input from the action lock and rejects release substitution', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { deriveLockedExecutionInput } from ${JSON.stringify(moduleUrl('lib/closed-loop-action.ts'))};
    const implementation={schemaVersion:1,kind:'managed-site-release-activation',releaseId:'rel_locked'};
    assert.deepEqual(deriveLockedExecutionInput({actionType:'website.release.activate',implementation,callerInput:{}}),{releaseId:'rel_locked'});
    assert.throws(()=>deriveLockedExecutionInput({actionType:'website.release.activate',implementation,callerInput:{releaseId:'rel_other'}}),/cannot replace/i);
  `;
  runModuleScript(script);
  const product = read('lib/product-data.ts');
  assert.match(product, /deriveLockedExecutionInput/);
  assert.match(product, /actionSnapshotJson/);
});

test('v9.34 policy cannot substitute a different connector for the locked connector', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { defaultGrowthPolicyProfile, evaluatePolicyAuthorization } from ${JSON.stringify(moduleUrl('lib/policy-engine.ts'))};
    const policy={...defaultGrowthPolicyProfile(),autonomyLevel:3};
    const action={id:'a1',businessId:'b1',actionType:'website.release.activate',target:'/managed/acme/',objective:'deploy',reason:'approved',confidence:100,risk:.04,reversible:true,approvalPolicy:'human-approval-required-v9.34',executionConnector:'growth-os-managed-site',status:'ready',cost:{amount:0,currency:'EUR',providerCost:0}};
    const approval={id:'ap1',decision:'approved',actionId:'a1',actionContractHash:'hash1',actor:'owner',note:'approved',updatedAt:'2026-08-16T00:00:00Z'};
    const manual={actionId:'a1',actionType:action.actionType,connectorId:'manual-operator',connectorLabel:'Manual',capabilityIds:['manual.handoff'],state:'manual-only',blockers:[],reason:'manual'};
    const wrong={actionId:'a1',actionType:action.actionType,connectorId:'wordpress',connectorLabel:'WordPress',capabilityIds:[],state:'ready',blockers:[],reason:'wrong connector'};
    let decision=evaluatePolicyAuthorization({businessId:'b1',policyId:'p1',policy,action,actionContractHash:'hash1',connectorRunId:'c1',connectorStaleForCurrentAction:false,connectorMatches:[manual,wrong],approval,generatedAt:'2026-08-16T00:00:00Z',runId:'r1'});
    assert.equal(decision.state,'blocked');
    assert.equal(decision.connectorId,'');
    const exact={...wrong,connectorId:'growth-os-managed-site',connectorLabel:'Managed Site'};
    decision=evaluatePolicyAuthorization({businessId:'b1',policyId:'p1',policy,action,actionContractHash:'hash1',connectorRunId:'c1',connectorStaleForCurrentAction:false,connectorMatches:[manual,wrong,exact],approval,generatedAt:'2026-08-16T00:00:00Z',runId:'r2'});
    assert.equal(decision.state,'eligible-after-approval');
    assert.equal(decision.connectorId,'growth-os-managed-site');
  `;
  runModuleScript(script);
});

test('v9.34 delayed measurement refuses early conclusions and never claims causality', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { scheduleOutcomeMeasurement, evaluateOutcomeMeasurement } from ${JSON.stringify(moduleUrl('lib/closed-loop-action.ts'))};
    const schedule=scheduleOutcomeMeasurement({method:'privacy-analytics-window-comparison',metricNames:['page_view','cta_click'],primaryMetric:'cta_click',baselineWindowDays:1,outcomeWindowDays:1,minimumObservedEvents:1},'2026-08-10T00:00:00.000Z');
    const early=evaluateOutcomeMeasurement({scheduledMeasurement:schedule,events:[],observedAt:'2026-08-10T12:00:00.000Z'});
    assert.equal(early.status,'collecting');
    assert.equal(early.baseline,undefined);
    const measured=evaluateOutcomeMeasurement({scheduledMeasurement:schedule,events:[{eventName:'cta_click',occurredAt:'2026-08-09T12:00:00.000Z'},{eventName:'cta_click',occurredAt:'2026-08-10T12:00:00.000Z'},{eventName:'cta_click',occurredAt:'2026-08-10T13:00:00.000Z'}],observedAt:'2026-08-11T00:00:01.000Z'});
    assert.equal(measured.status,'observed');
    assert.equal(measured.baseline.cta_click,1);
    assert.equal(measured.outcome.cta_click,2);
    assert.equal(measured.direction,'improved');
    assert.match(measured.attribution,/does not prove/i);
  `;
  runModuleScript(script);
});

test('v9.34 release state, idempotent activation, verification and execution receipt are wired end to end', () => {
  const product = read('lib/product-data.ts');
  assert.match(product, /managedSiteReleaseStateClaim/);
  assert.match(product, /status: action === "approve" \? "approved" : "failed"/);
  assert.match(product, /managed-site-release-activation-idempotent-replay/);
  assert.match(product, /release\.status === "active" && site\.activeReleaseId === release\.id/);
  assert.match(product, /receiptKind: "growth-action-execution-receipt-v1"/);
  assert.match(product, /scheduleOutcomeMeasurement/);
  assert.match(product, /evaluateOutcomeMeasurement/);
  assert.match(product, /eventType: measurementEventType/);
  const observer = read('lib/verification-observers.ts');
  assert.match(observer, /site\.activeReleaseId === releaseId/);
  assert.match(observer, /release\?\.status === "active"/);
  assert.match(observer, /revision\?\.status === "deployed"/);
  const route = read('app/api/verifications/route.ts');
  assert.match(route, /measure-receipt/);
  assert.match(route, /measureVerificationReceipt/);
});

test('v9.34 UI exposes locked implementation, exact rollback and separate measurement receipt', () => {
  const app = read('app/growth-os-app.tsx');
  assert.match(app, /Closed-Loop Execution Receipts · v9\.34/);
  assert.match(app, /Locked implementation/);
  assert.match(app, /exact rollback locked/);
  assert.match(app, /Measure outcome window/);
  assert.match(app, /observed-after evidence only/i);
  const events = read('growth-os-core/packages/event-system/runtime.mjs');
  for (const event of ['measurement.collecting', 'measurement.observed', 'measurement.insufficient_data']) {
    assert.match(events, new RegExp(event.replaceAll('.', '\\.')));
  }
});
