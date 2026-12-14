import {freshCaseDb,addBusiness,confirmIdentity,addEvidence,ctx,assessment} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim=freshCaseDb();
const {getBusinessCase,runBusinessCaseCommand,listBusinessCases}=await import('../../../lib/business-case.ts');
const {deriveCaseStages}=await import('../../../lib/business-case-model.ts');
const W='ws-case',B='biz-1';
addBusiness(shim,W,B);
const state=view=>Object.fromEntries(view.stages.map(row=>[row.id,row.state]));

test('the stage machine advances only on persisted records',async()=>{
  let view=await getBusinessCase(ctx(W),B);
  assert.equal(view.case,null,'reading creates nothing');
  assert.deepEqual(state(view),{discover:'done',confirm:'needs-you',research:'not-started',assess:'not-started',propose:'not-started',build:'not-started'});
  assert.equal(view.current,'confirm');assert.equal(view.next.view,'analysis');
  view=await runBusinessCaseCommand(ctx(W),{command:'open',businessId:B});
  assert.equal(view.case.revision,1);assert.equal(view.events[0].command,'open');
  confirmIdentity(shim,W,B);
  view=await getBusinessCase(ctx(W),B);
  assert.equal(state(view).confirm,'done');assert.equal(view.current,'research');
  addEvidence(shim,W,B);
  view=await getBusinessCase(ctx(W),B);
  assert.equal(state(view).research,'done');assert.equal(view.current,'assess');
  view=await runBusinessCaseCommand(ctx(W),{command:'record-assessment',businessId:B,revision:1,assessment});
  assert.equal(state(view).assess,'done');assert.equal(view.case.revision,2);
  view=await runBusinessCaseCommand(ctx(W),{command:'save-selection',businessId:B,revision:2,selection:{explicit:['appointments','crm'],existing:[]},runtime:'php',direction:'visibility'});
  assert.equal(state(view).propose,'needs-you','a selection alone is not a proposal');
  view=await runBusinessCaseCommand(ctx(W),{command:'record-proposal',businessId:B,revision:3,attribution:'creator'});
  assert.equal(state(view).propose,'done');assert.equal(state(view).build,'needs-you');assert.equal(view.current,'build');
  assert.deepEqual(view.events.map(e=>e.command),['record-proposal','save-selection','record-assessment','open']);
  assert.equal(view.events[0].attribution,'creator');
});

test('reloading restores the case, its selection and its recorded artifacts',async()=>{
  const view=await getBusinessCase(ctx(W),B);
  assert.deepEqual(view.case.selection,{explicit:['appointments','crm'],existing:[]});
  assert.equal(view.case.runtime,'php');assert.equal(view.case.direction,'visibility');
  for(const id of [view.case.assessment.artifactId,view.case.proposal.artifactId]){
    const row=shim.sqlite.prepare('SELECT artifact_type,business_id,workspace_id,output_json FROM analysis_artifacts WHERE id=?').get(id);
    assert.ok(row,'artifact persisted');assert.equal(row.business_id,B);assert.equal(row.workspace_id,W);
  }
  const proposal=JSON.parse(shim.sqlite.prepare('SELECT output_json FROM analysis_artifacts WHERE id=?').get(view.case.proposal.artifactId).output_json);
  assert.deepEqual(proposal.explicit,['appointments','crm']);assert.equal(proposal.price.currency,'EUR');assert.equal(proposal.build.runtime,'php');
  assert.deepEqual((await listBusinessCases(ctx(W))).map(row=>[row.businessId,row.chosen]),[[B,2]]);
});

test('details only completes assessment without claiming a scan',()=>{
  const facts={businessExists:true,identityRef:'rr@t',evidenceClaims:1,evidenceHash:'h',research:'none',direction:'details-only',selectionKey:'k',explicitCount:0,
    assessment:{artifactId:'',evidenceHash:'',identityRef:''},proposal:{artifactId:'',evidenceHash:'',identityRef:'',selectionKey:''}};
  const assess=deriveCaseStages(facts).stages.find(row=>row.id==='assess');
  assert.equal(assess.state,'done');assert.match(assess.why,/no website was scanned/);
});

test('the Case bar and the module workspace read the persisted case',()=>{
  const source=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
  assert.match(source('app/ui/business-case-client.ts'),/\/api\/business-cases\?businessId=/);
  assert.match(source('app/ui/case-bar.tsx'),/fetchBusinessCase/);
  assert.match(source('app/commercial-workspace.tsx'),/<CaseBar /,'Admin shows the Case bar for the business in focus');
  const workspace=source('app/module-system-workspace.tsx');
  assert.match(workspace,/save-selection/);assert.match(workspace,/record-assessment/);assert.match(workspace,/record-proposal/);
});
