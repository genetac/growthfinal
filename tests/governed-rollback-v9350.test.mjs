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

test('v9.35 locks rollback source workflow/action and both releases against caller substitution', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { deriveLockedExecutionInput } from ${JSON.stringify(moduleUrl('lib/closed-loop-action.ts'))};
    const implementation={schemaVersion:1,kind:'managed-site-release-rollback',sourceWorkflowId:'wf_source',sourceActionId:'act_source',sourceActionContractHash:'hash_source',sourceReleaseId:'rel_bad',targetReleaseId:'rel_good',targetWebsiteRevisionId:'rev_good'};
    const derived=deriveLockedExecutionInput({actionType:'website.release.rollback',implementation,callerInput:{}});
    assert.deepEqual(derived,{sourceWorkflowId:'wf_source',sourceActionId:'act_source',sourceActionContractHash:'hash_source',sourceReleaseId:'rel_bad',targetReleaseId:'rel_good',targetWebsiteRevisionId:'rev_good'});
    for (const [key,value] of [['sourceWorkflowId','wf_other'],['sourceActionId','act_other'],['sourceReleaseId','rel_other'],['targetReleaseId','rel_other'],['targetWebsiteRevisionId','rev_other']]) {
      assert.throws(()=>deriveLockedExecutionInput({actionType:'website.release.rollback',implementation,callerInput:{[key]:value}}),/cannot replace/i);
    }
  `;
  runModuleScript(script);
});

test('v9.35 rollback readiness blocks stale sources and recognizes only the exact idempotent replay', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { evaluateManagedRollbackReadiness } from ${JSON.stringify(moduleUrl('lib/closed-loop-action.ts'))};
    const implementation={schemaVersion:1,kind:'managed-site-release-rollback',sourceReleaseId:'rel_bad',targetReleaseId:'rel_good'};
    const releases=[{id:'rel_bad',websiteRevisionId:'rev_bad',rollbackOfReleaseId:''},{id:'rel_good',websiteRevisionId:'rev_good',rollbackOfReleaseId:''}];
    let state=evaluateManagedRollbackReadiness({implementation,activeReleaseId:'rel_bad',releases});
    assert.equal(state.ready,true); assert.equal(state.idempotentReplay,false);
    state=evaluateManagedRollbackReadiness({implementation,activeReleaseId:'rel_other',releases:[...releases,{id:'rel_other',websiteRevisionId:'rev_other',rollbackOfReleaseId:''}]});
    assert.equal(state.ready,false); assert.match(state.blocker,/no longer active/i);
    state=evaluateManagedRollbackReadiness({implementation,activeReleaseId:'rel_restore',releases:[...releases,{id:'rel_restore',websiteRevisionId:'rev_good',rollbackOfReleaseId:'rel_bad'}]});
    assert.equal(state.ready,true); assert.equal(state.idempotentReplay,true);
    state=evaluateManagedRollbackReadiness({implementation,activeReleaseId:'rel_wrong_lineage',releases:[...releases,{id:'rel_wrong_lineage',websiteRevisionId:'rev_good',rollbackOfReleaseId:'rel_other'}]});
    assert.equal(state.ready,false); assert.equal(state.idempotentReplay,false);
  `;
  runModuleScript(script);
});

test('v9.35 compiler creates a separate non-reversible rollback action for explicit operator intent', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compileDeterministicOpportunities } from ${JSON.stringify(moduleUrl('lib/opportunity-compiler.ts'))};
    const observedAt='2026-08-16T12:00:00.000Z';
    const fact=(key,field,scope,value)=>({key,field,scope,value,claimId:'claim_'+key,provider:field==='execution.workflow'?'growth-os-workflow-orchestrator':'growth-os-managed-site-state',provenance:field==='execution.workflow'?'calculated':'first-party-measured',qualityState:'verified',confidence:100,observedAt,conflicted:false,competingClaimIds:[]});
    const snapshot={id:'act_source',actionType:'website.release.activate',reversible:true,implementation:{schemaVersion:1,kind:'managed-site-release-activation',releaseId:'rel_bad'},rollback:{actionType:'website.release.rollback',connectorId:'growth-os-managed-site',targetReleaseId:'rel_good'}};
    const resolved={
      workflow:fact('workflow','execution.workflow',{workflowId:'wf_source'},{id:'wf_source',workflowId:'wf_source',actionId:'act_source',actionType:'website.release.activate',actionContractHash:'hash_source',state:'rollback-requested',actionSnapshot:snapshot}),
      source:fact('source','managed-site.release.state',{releaseId:'rel_bad'},{releaseId:'rel_bad',managedSiteId:'site_1',websiteRevisionId:'rev_bad',status:'active',publicPath:'/managed/acme/',rollbackOfReleaseId:''}),
      target:fact('target','managed-site.release.state',{releaseId:'rel_good'},{releaseId:'rel_good',managedSiteId:'site_1',websiteRevisionId:'rev_good',status:'superseded',publicPath:'/managed/acme/',rollbackOfReleaseId:''}),
    };
    const business={id:'b1',workspaceId:'w1',name:'Acme',category:'Plumber',city:'Vilnius',country:'LT',website:'/managed/acme/',phone:'',address:'',primaryGoal:'Leads'};
    const bundle=await compileDeterministicOpportunities({business,resolved,generatedAt:observedAt});
    const action=bundle.nextBestAction;
    assert.equal(action.actionType,'website.release.rollback');
    assert.equal(action.executionConnector,'growth-os-managed-site');
    assert.equal(action.approvalPolicy,'human-approval-required-v9.35');
    assert.equal(action.reversible,false); assert.deepEqual(action.rollback,{});
    assert.equal(action.implementation.sourceWorkflowId,'wf_source');
    assert.equal(action.implementation.sourceActionId,'act_source');
    assert.equal(action.implementation.sourceReleaseId,'rel_bad');
    assert.equal(action.implementation.targetReleaseId,'rel_good');
    assert.equal(action.implementation.targetWebsiteRevisionId,'rev_good');
    assert.deepEqual(action.measurementPlan,{});
  `;
  runModuleScript(script);
});

test('v9.35 failed verification proposes rollback only while the exact bad source release is freshly observed active', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { compileDeterministicOpportunities } from ${JSON.stringify(moduleUrl('lib/opportunity-compiler.ts'))};
    const observedAt='2026-08-16T12:00:00.000Z';
    const fact=(key,field,scope,value,provider='growth-os-managed-site-state')=>({key,field,scope,value,claimId:'claim_'+key,provider,provenance:field.startsWith('managed-site')?'first-party-measured':'calculated',qualityState:'verified',confidence:100,observedAt,conflicted:false,competingClaimIds:[]});
    const snapshot={id:'act_source',actionType:'website.release.activate',reversible:true,implementation:{schemaVersion:1,kind:'managed-site-release-activation',releaseId:'rel_bad'},rollback:{actionType:'website.release.rollback',connectorId:'growth-os-managed-site',targetReleaseId:'rel_good'}};
    const workflow=fact('workflow','execution.workflow',{workflowId:'wf_source'},{id:'wf_source',actionId:'act_source',actionType:'website.release.activate',actionContractHash:'hash_source',state:'succeeded',actionSnapshot:snapshot},'growth-os-workflow-orchestrator');
    const source=fact('source','managed-site.release.state',{releaseId:'rel_bad'},{releaseId:'rel_bad',managedSiteId:'site_1',websiteRevisionId:'rev_bad',status:'active',publicPath:'/managed/acme/',rollbackOfReleaseId:''});
    const target=fact('target','managed-site.release.state',{releaseId:'rel_good'},{releaseId:'rel_good',managedSiteId:'site_1',websiteRevisionId:'rev_good',status:'superseded',publicPath:'/managed/acme/',rollbackOfReleaseId:''});
    const receipt=(activeReleaseId)=>fact('receipt','verification.receipt',{workflowId:'wf_source'},{id:'receipt_1',workflowId:'wf_source',actionId:'act_source',status:'failed',observedPostcondition:{site:{activeReleaseId}}},'growth-os-verification-engine');
    const business={id:'b1',workspaceId:'w1',name:'Acme',category:'Plumber',city:'Vilnius',country:'LT',website:'/managed/acme/',phone:'',address:'',primaryGoal:'Leads'};
    let bundle=await compileDeterministicOpportunities({business,resolved:{workflow,source,target,receipt:receipt('rel_bad')},generatedAt:observedAt});
    assert.equal(bundle.nextBestAction?.actionType,'website.release.rollback');
    bundle=await compileDeterministicOpportunities({business,resolved:{workflow,source,target,receipt:receipt('rel_good')},generatedAt:observedAt});
    assert.notEqual(bundle.nextBestAction?.actionType,'website.release.rollback');
    const restored=fact('restored','managed-site.release.state',{releaseId:'rel_restore'},{releaseId:'rel_restore',managedSiteId:'site_1',websiteRevisionId:'rev_good',status:'active',publicPath:'/managed/acme/',rollbackOfReleaseId:'rel_bad'});
    bundle=await compileDeterministicOpportunities({business,resolved:{workflow,source,target,restored,receipt:receipt('rel_bad')},generatedAt:observedAt});
    assert.notEqual(bundle.nextBestAction?.actionType,'website.release.rollback');
  `;
  runModuleScript(script);
});

test('v9.35 workflow state machine prevents reactivation and makes verified rollback terminal', () => {
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { assertWorkflowTransition } from ${JSON.stringify(moduleUrl('lib/workflow-orchestrator.ts'))};
    assert.doesNotThrow(()=>assertWorkflowTransition('succeeded','rollback-requested'));
    assert.doesNotThrow(()=>assertWorkflowTransition('succeeded','rolled-back'));
    assert.doesNotThrow(()=>assertWorkflowTransition('rollback-requested','rolled-back'));
    assert.throws(()=>assertWorkflowTransition('rollback-requested','queued'),/not allowed/i);
    assert.throws(()=>assertWorkflowTransition('rolled-back','queued'),/not allowed/i);
    assert.throws(()=>assertWorkflowTransition('rolled-back','cancelled'),/not allowed/i);
  `;
  runModuleScript(script);
  const product = read('lib/product-data.ts');
  assert.match(product, /\["waiting-human", "failed", "dead-letter"\]\.includes\(row\.state\)/);
  assert.doesNotMatch(product, /\["waiting-human", "failed", "dead-letter", "rollback-requested"\]/);
});

test('v9.35 execution is idempotent and independent verification proves exact rollback lineage', () => {
  const adapters = read('lib/execution-adapters.ts');
  assert.match(adapters, /requiredRefs: \["sourceWorkflowId", "sourceActionId", "sourceReleaseId", "targetReleaseId"\]/);
  assert.match(adapters, /Idempotent replay returns the prior rollback-created release/);
  const product = read('lib/product-data.ts');
  assert.match(product, /evaluateManagedRollbackReadiness/);
  assert.match(product, /readiness\.idempotentReplay/);
  assert.match(product, /managed-site-release-rollback-idempotent-replay/);
  assert.match(product, /String\(input\.sourceReleaseId \|\| ""\)/);
  assert.match(product, /rollbackReleaseId: rollbackRelease\.id/);
  const observer = read('lib/verification-observers.ts');
  assert.match(observer, /executionWorkflows/);
  assert.match(observer, /active\?\.rollbackOfReleaseId === sourceReleaseId/);
  assert.match(observer, /sourceWorkflow\.actionContractHash === sourceActionContractHash/);
  assert.match(observer, /active\?\.id === rollbackReleaseId/);
  assert.match(observer, /sourceRelease\.managedSiteId === target\.managedSiteId/);
});

test('v9.35 finalizes the source only after verified child rollback and emits durable lifecycle events', () => {
  const product = read('lib/product-data.ts');
  const start = product.indexOf('async function finalizeVerifiedRollbackSource');
  const end = product.indexOf('export async function verifyExecutionWorkflow', start);
  assert.ok(start >= 0 && end > start);
  const finalizer = product.slice(start, end);
  assert.match(finalizer, /verificationReceiptId/);
  assert.match(finalizer, /assertWorkflowTransition\(fromState, "rolled-back"\)/);
  assert.match(finalizer, /eventType: "workflow\.rolled_back"/);
  assert.match(finalizer, /sourceWorkflow\.actionContractHash/);
  assert.match(product, /evaluation\.status === "verified" && \["website\.release\.rollback", "website\.wordpress\.rollback"\]\.includes\(workflow\.actionType\)/);
  assert.match(product, /evaluation\.status === "failed" && workflow\.actionType === "website\.release\.activate"/);
  assert.match(product, /compileNextBestAction\(ownerEmail, actor, businessId\)/);
  const events = read('growth-os-core/packages/event-system/runtime.mjs');
  for (const event of ['workflow.rolled_back','verification.requested','verification.verified','verification.failed','verification.inconclusive']) {
    assert.match(events, new RegExp(event.replaceAll('.', '\\.')));
  }
});

test('v9.35 UI explains the separate governed rollback contract and disables inapplicable outcome measurement', () => {
  const app = read('app/growth-os-app.tsx');
  assert.match(app, /Governed Rollback v9\.35/);
  assert.match(app, /Exact rollback lock/);
  assert.match(app, /Request rollback · compile governed action/);
  assert.match(app, /No rollback executed yet/);
  assert.match(app, /measurement\?\.method !== "privacy-analytics-window-comparison"/);
  assert.doesNotMatch(app, /action: "rollback"/);
  const releaseRoute = read('app/api/site/releases/route.ts');
  assert.doesNotMatch(releaseRoute, /rollbackManagedSiteRelease/);
  assert.match(releaseRoute, /Direct rollback is disabled/);
});
