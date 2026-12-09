// The approval screen: people decide the engine's approval requests in Growth OS
// (lib/engine-approvals.ts, /api/engine-approvals, /admin?view=approvals).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createApprovalFixture,ask,queue,list,decide,decision,row,decisionEvents,as,renderPanel,source,
  OWNER,ADMIN,DENTAL_ADMIN,MEMBER,VIEWER,BAKERY,DENTAL,WHOLE_ALPHA,
} from './fixture.mjs';

test('the owner sees the engine\'s open requests, approves one with a note, and the engine can queue exactly that input', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home',text:'Fresh bread daily'},{ttlMs:2*3_600_000});
  const dental=await ask(f,DENTAL,{page:'team'},{ttlMs:3_600_000});
  const whole=await ask(f,WHOLE_ALPHA,{page:'footer'},{ttlMs:3*3_600_000});

  as(OWNER);
  const before=await list();
  assert.equal(before.status,200);
  assert.equal(before.cache,'no-store');
  assert.deepEqual(before.body.viewer,{email:OWNER,role:'owner',canApprove:true,businessScope:'all'});
  // Soonest expiry first.
  assert.deepEqual(before.body.open.map((item)=>item.approvalId),[dental.approvalId,bakery.approvalId,whole.approvalId]);
  assert.equal(before.body.openTotal,3);
  assert.deepEqual(before.body.recent,[]);
  const shown=before.body.open[1];
  assert.match(shown.requestedAt,/^\d{4}-\d\d-\d\dT/);
  assert.ok(Date.parse(shown.expiresAt)>Date.parse(shown.requestedAt));
  assert.deepEqual({...shown,requestedAt:undefined,expiresAt:undefined},{
    approvalId:bakery.approvalId,status:'pending',expired:false,commandId:'web.page.update',commandVersion:'1.0.0',
    risk:'writes-data',permissions:['operate'],inputDigest:bakery.inputDigest,business:{id:'biz_bakery',name:'Alpha Bakery'},
    project:null,requestedBy:{actorId:'api:pak_alpha-member',credentialName:'Engine test pak_alpha-member'},
    decidedBy:'',decisionNote:'',decidedAt:null,expiresAt:undefined,requestedAt:undefined,canDecide:true,
  });
  assert.equal(before.body.open[2].business,null);
  assert.equal(before.body.boundary,'A decision runs nothing and cannot be changed. The engine can later run an approved command through its own credential, on exactly the input shown, in the same scope and before the approval expires.');

  const approved=await decide(decision(bakery,'approved','  Checked the page text.  '));
  assert.equal(approved.status,200);
  assert.deepEqual(approved.body.decided,{approvalId:bakery.approvalId,status:'approved',decidedBy:OWNER});
  assert.deepEqual(approved.body.state.open.map((item)=>item.approvalId),[dental.approvalId,whole.approvalId]);
  const recorded=approved.body.state.recent[0];
  assert.deepEqual([recorded.approvalId,recorded.status,recorded.expired,recorded.decidedBy,recorded.decisionNote,recorded.canDecide],
    [bakery.approvalId,'approved',false,OWNER,'Checked the page text.',false]);
  assert.match(recorded.decidedAt,/^\d{4}-\d\d-\d\dT/);
  assert.deepEqual({...row(f,bakery.approvalId),decided_at:undefined},{status:'approved',decided_by:OWNER,decision_note:'Checked the page text.',decided_at:undefined});
  const events=decisionEvents(f);
  assert.deepEqual(events.map((event)=>[event.actor,event.action]),[[OWNER,'engine.approval.approved']]);
  assert.equal(JSON.stringify(events[0].detail).includes(bakery.approvalId),true);

  // The engine can now queue the command on the reviewed input, and only on that input.
  assert.equal((await queue(f,bakery)).state,'queued');
  await assert.rejects(queue(f,bakery,{input:{page:'home',text:'Something else'},key:'run-other-input'}),(error)=>error.code==='scope_denied');
});

test('an admin for every business rejects a request, and the engine can neither queue it nor reopen it', async () => {
  const f=await createApprovalFixture();
  const dental=await ask(f,DENTAL,{page:'team'});
  as(ADMIN);
  const rejected=await decide(decision(dental,'rejected','The team page is being rewritten.'));
  assert.equal(rejected.status,200);
  assert.deepEqual(rejected.body.decided,{approvalId:dental.approvalId,status:'rejected',decidedBy:ADMIN});
  assert.deepEqual({...row(f,dental.approvalId),decided_at:undefined},{status:'rejected',decided_by:ADMIN,decision_note:'The team page is being rewritten.',decided_at:undefined});
  assert.deepEqual(decisionEvents(f).map((event)=>[event.actor,event.action]),[[ADMIN,'engine.approval.rejected']]);
  await assert.rejects(queue(f,dental),(error)=>error.code==='scope_denied');
  // Asking again for the same input returns the rejection, not a new request.
  const again=await f.host.requestApproval(dental.scope,dental.command,dental.inputDigest,new Date(f.now().getTime()+3_600_000).toISOString());
  assert.deepEqual([again.approvalId,again.status,again.decidedBy],[dental.approvalId,'rejected',ADMIN]);
});

test('people see the requests of their own businesses; only the owner and covering admins may decide', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  const dental=await ask(f,DENTAL,{page:'team'},{ttlMs:1_800_000});
  const whole=await ask(f,WHOLE_ALPHA,{page:'footer'},{ttlMs:7_200_000});
  const view=async(email)=>{as(email);const result=await list();assert.equal(result.status,200,email);return result.body;};

  const dentalAdmin=await view(DENTAL_ADMIN);
  assert.deepEqual(dentalAdmin.viewer,{email:DENTAL_ADMIN,role:'admin',canApprove:true,businessScope:['biz_dental']});
  assert.deepEqual(dentalAdmin.open.map((item)=>[item.approvalId,item.canDecide]),[[dental.approvalId,true]]);
  assert.equal(dentalAdmin.openTotal,1);

  const member=await view(MEMBER);
  assert.deepEqual(member.viewer,{email:MEMBER,role:'member',canApprove:false,businessScope:'all'});
  assert.deepEqual(member.open.map((item)=>[item.approvalId,item.canDecide]),[[dental.approvalId,false],[bakery.approvalId,false],[whole.approvalId,false]]);

  const viewer=await view(VIEWER);
  assert.deepEqual(viewer.viewer,{email:VIEWER,role:'viewer',canApprove:false,businessScope:['biz_bakery']});
  assert.deepEqual(viewer.open.map((item)=>[item.approvalId,item.canDecide]),[[bakery.approvalId,false]]);

  assert.deepEqual((await view(ADMIN)).open.map((item)=>item.canDecide),[true,true,true]);

  // The admin limited to Alpha Dental decides that request, and its history shows only its own business.
  as(DENTAL_ADMIN);
  const decided=await decide(decision(dental,'approved'));
  assert.equal(decided.status,200);
  assert.equal(row(f,dental.approvalId).decided_by,DENTAL_ADMIN);
  assert.deepEqual(decided.body.state.recent.map((item)=>item.approvalId),[dental.approvalId]);
  assert.deepEqual(decided.body.state.open,[]);
});

test('the approval screen shows each open request with its decision controls, then the recent decisions', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  const dental=await ask(f,DENTAL,{page:'team'});
  as(OWNER);
  assert.equal((await decide(decision(dental,'rejected','Not this week.'))).status,200);
  const owner=(await list()).body;
  const html=renderPanel({state:owner});
  assert.match(html,/Decide what the engine may do\./);
  assert.match(html,/<strong>web\.page\.update<\/strong>/);
  assert.match(html,/<dt>Business<\/dt><dd>Alpha Bakery<\/dd>/);
  assert.match(html,/title="Declared risk: changes data">Writes data</);
  assert.match(html,/<dt>Declared permissions<\/dt><dd>operate<\/dd>/);
  assert.match(html,/Engine test pak_alpha-member<small>api:pak_alpha-member<\/small>/);
  assert.ok(html.includes(`title="${bakery.inputDigest}">${bakery.inputDigest.slice(0,16)}…</code>`));
  assert.match(html,/>Approve<\/button>/);
  assert.match(html,/>Reject<\/button>/);
  assert.match(html,/class="dw-badge dw-attention">Rejected<\/span>/);
  assert.match(html,/owner@alpha\.test, /);
  assert.match(html,/Note: Not this week\./);
  assert.ok(html.includes(owner.boundary));
  assert.doesNotMatch(html,/can decide them\./);

  as(VIEWER);
  const viewerHtml=renderPanel({state:(await list()).body});
  assert.match(viewerHtml,/You can see the requests for your businesses\. Only the workspace owner or an admin can decide them\./);
  assert.match(viewerHtml,/Only the workspace owner, or an admin with access to this business, can decide this request\./);
  assert.doesNotMatch(viewerHtml,/>Approve<\/button>|>Reject<\/button>|<textarea/);
  assert.doesNotMatch(viewerHtml,/Alpha Dental|Not this week/);

  assert.match(renderPanel({state:{...owner,open:[],openTotal:0}}),/Nothing is waiting for a decision/);
  assert.match(renderPanel({state:{...owner,openTotal:owner.open.length+5}}),/Showing the 1 requests that expire first, of 6\./);
  assert.match(renderPanel({state:null}),/Loading engine approvals/);
  const failed=renderPanel({state:null,error:'Sign in to this workspace.'});
  assert.match(failed,/role="alert">Sign in to this workspace\.</);
  assert.doesNotMatch(failed,/Loading engine approvals/);
});

test('the admin navigation opens the approval screen, which sends the reviewed digest with each decision', () => {
  const frame=source('app/ui/workspace-frame.tsx'),shell=source('app/commercial-workspace.tsx'),workspace=source('app/admin/engine-approvals-workspace.tsx');
  assert.match(frame,/export type WorkspaceView=[^;]*'approvals'/);
  assert.match(frame,/approvals:'Engine approvals'/);
  assert.match(frame,/\(\['settings','system','ai','approvals','offers','diagnostics'\] as WorkspaceView\[\]\)\.map\(item\)/);
  assert.match(shell,/requested==='approvals'\?requested:/);
  assert.match(shell,/\{view==='approvals'&&<EngineApprovalsWorkspace\/>\}/);
  assert.match(workspace,/fetch\("\/api\/engine-approvals", \{ cache: "no-store" \}\)/);
  assert.match(workspace,/approvalId: item\.approvalId, decision, inputDigest: item\.inputDigest/);
});
