import {freshCaseDb,addBusiness,confirmIdentity,addEvidence,ctx,assessment} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim=freshCaseDb();
const {getBusinessCase,runBusinessCaseCommand,parseBusinessCaseCommand,BusinessCaseError}=await import('../../../lib/business-case.ts');
const W='ws-a',OTHER='ws-b';
addBusiness(shim,W,'b1');addBusiness(shim,W,'b2','Second');addBusiness(shim,OTHER,'b9','Elsewhere');
confirmIdentity(shim,W,'b1');addEvidence(shim,W,'b1');
const refused=async(promise,status,code)=>{await assert.rejects(promise,error=>error instanceof BusinessCaseError&&error.status===status&&(!code||error.code===code));};
const stateOf=(view,id)=>view.stages.find(row=>row.id===id).state;

test('a stale revision is refused and leaves no receipt',async()=>{
  await runBusinessCaseCommand(ctx(W),{command:'open',businessId:'b1'});
  await runBusinessCaseCommand(ctx(W),{command:'save-selection',businessId:'b1',revision:1,selection:{explicit:['crm'],existing:[]}});
  await refused(runBusinessCaseCommand(ctx(W),{command:'save-selection',businessId:'b1',revision:1,selection:{explicit:['website'],existing:[]}}),409,'conflict');
  await refused(runBusinessCaseCommand(ctx(W),{command:'record-proposal',businessId:'b1',revision:1}),409,'conflict');
  const view=await getBusinessCase(ctx(W),'b1');
  assert.equal(view.case.revision,2);assert.deepEqual(view.case.selection.explicit,['crm']);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM business_case_events WHERE case_id=?').get(view.case.id).n,2);
  await runBusinessCaseCommand(ctx(W),{command:'open',businessId:'b1'});
  assert.equal((await getBusinessCase(ctx(W),'b1')).case.revision,2,'opening twice is a no-op');
});

test('a case never reaches another workspace or a business outside the member scope',async()=>{
  await refused(getBusinessCase(ctx(W),'b9'),404,'not-found');
  await refused(runBusinessCaseCommand(ctx(W),{command:'open',businessId:'b9'}),404);
  await refused(getBusinessCase(ctx(OTHER),'b1'),404);
  await refused(getBusinessCase(ctx(W,{businessIds:['b2']}),'b1'),403,'forbidden');
  await refused(runBusinessCaseCommand(ctx(W,{canOperate:false}),{command:'open',businessId:'b2'}),403,'forbidden');
  assert.equal((await getBusinessCase(ctx(W,{canOperate:false}),'b1')).canOperate,false,'a viewer can still read');
});

test('changed evidence, identity or selection marks recorded results stale',async()=>{
  let view=await getBusinessCase(ctx(W),'b1');
  view=await runBusinessCaseCommand(ctx(W),{command:'record-assessment',businessId:'b1',revision:view.case.revision,assessment});
  view=await runBusinessCaseCommand(ctx(W),{command:'record-proposal',businessId:'b1',revision:view.case.revision});
  assert.equal(stateOf(view,'assess'),'done');assert.equal(stateOf(view,'propose'),'done');
  addEvidence(shim,W,'b1','website.phone');
  view=await getBusinessCase(ctx(W),'b1');
  assert.equal(stateOf(view,'assess'),'stale');assert.equal(stateOf(view,'propose'),'stale');assert.equal(view.current,'assess');
  view=await runBusinessCaseCommand(ctx(W),{command:'record-assessment',businessId:'b1',revision:view.case.revision,assessment});
  view=await runBusinessCaseCommand(ctx(W),{command:'record-proposal',businessId:'b1',revision:view.case.revision});
  view=await runBusinessCaseCommand(ctx(W),{command:'save-selection',businessId:'b1',revision:view.case.revision,selection:{explicit:['crm'],existing:['website']}});
  assert.equal(stateOf(view,'propose'),'stale','marking an existing system changes the proposal');
  assert.match(view.stages.find(row=>row.id==='propose').why,/selection changed/);
  confirmIdentity(shim,W,'b1','rr_reconfirmed','2026-12-01T09:00:00.000Z');
  view=await getBusinessCase(ctx(W),'b1');
  assert.equal(stateOf(view,'assess'),'stale');assert.match(view.stages.find(row=>row.id==='assess').why,/identity changed/);
});

test('recording needs a confirmed identity and a selection; input is validated strictly',async()=>{
  await runBusinessCaseCommand(ctx(W),{command:'open',businessId:'b2'});
  await refused(runBusinessCaseCommand(ctx(W),{command:'record-assessment',businessId:'b2',revision:1,assessment}),409,'identity-unconfirmed');
  confirmIdentity(shim,W,'b2');
  await refused(runBusinessCaseCommand(ctx(W),{command:'record-proposal',businessId:'b2',revision:1}),409,'empty-selection');
  const bad=[
    {command:'delete',businessId:'b2'},
    {command:'open',businessId:'b2',extra:1},
    {command:'open',businessId:'../b2'},
    {command:'save-selection',businessId:'b2',revision:1,selection:{explicit:['crm','made-up'],existing:[]}},
    {command:'save-selection',businessId:'b2',revision:1,selection:{explicit:Array(62).fill('crm'),existing:[]}},
    {command:'save-selection',businessId:'b2',revision:'1',selection:{explicit:[],existing:[]}},
    {command:'save-selection',businessId:'b2',revision:1,selection:{explicit:[],existing:[]},runtime:'python'},
    {command:'save-selection',businessId:'b2',revision:1,selection:{explicit:[],existing:[]},attribution:'customer'},
    {command:'record-assessment',businessId:'b2',revision:1,assessment:{...assessment,pages:-1}},
    {command:'record-assessment',businessId:'b2',revision:1,assessment:{...assessment,features:Array(62).fill(assessment.features[0])}},
  ];
  for(const input of bad)assert.throws(()=>parseBusinessCaseCommand(input),BusinessCaseError,JSON.stringify(input).slice(0,80));
  assert.equal(parseBusinessCaseCommand({command:'save-selection',businessId:'b2',revision:1,selection:{explicit:['crm'],existing:['crm','website']}}).selection.existing.join(),'website','an area cannot be both chosen and existing');
});

test('the route authorizes before reading and bounds the request',()=>{
  const route=readFileSync(new URL('../../../app/api/business-cases/route.ts',import.meta.url),'utf8');
  assert.match(route,/assertRequestPermission\(request,'read',businessId\)/);
  assert.match(route,/assertWorkspaceMutation\(request\)/);
  assert.match(route,/readBoundedText\(request,32_768/);
  assert.match(route,/'Cache-Control':'private, no-store'/);
  const migration=readFileSync(new URL('../../../drizzle/0080_business_cases.sql',import.meta.url),'utf8');
  assert.match(migration,/business_case_business_idx` ON `business_cases` \(`workspace_id`,`business_id`\)/);
  assert.match(migration,/business_case_event_revision_idx` ON `business_case_events` \(`case_id`,`revision`\)/);
});
