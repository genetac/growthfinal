// The approval screen's limits: who may decide, in which workspace, on which input, how often and when.
import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {
  createApprovalFixture,ask,list,decide,decision,row,decisionEvents,as,port,policy,hostModule,testBindings,ORIGIN,
  OWNER,ADMIN,DENTAL_ADMIN,MEMBER,VIEWER,BETA_OWNER,BAKERY,DENTAL,WHOLE_ALPHA,GARAGE,
} from './fixture.mjs';

test('members, viewers and admins outside the business cannot decide, and a refusal changes nothing', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  const whole=await ask(f,WHOLE_ALPHA,{page:'footer'});
  for(const [email,target,message] of [
    [MEMBER,bakery,/Only the workspace owner or an admin can decide engine approvals\./],
    [VIEWER,bakery,/Only the workspace owner or an admin can decide engine approvals\./],
    [DENTAL_ADMIN,bakery,/outside the businesses you are assigned to/],
    [DENTAL_ADMIN,whole,/outside the businesses you are assigned to/],
  ]){
    as(email);
    for(const verdict of ['approved','rejected']){
      const refused=await decide(decision(target,verdict));
      assert.equal(refused.status,403,email+' '+verdict);
      assert.match(refused.body.error,message);
    }
  }
  assert.equal(row(f,bakery.approvalId).status,'pending');
  assert.equal(row(f,whole.approvalId).status,'pending');
  assert.deepEqual(decisionEvents(f),[]);
});

test('a decision is bound to the workspace the person is working in', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  const garage=await ask(f,GARAGE,{page:'home'});
  // owner@beta.test owns ws-beta and is also an admin of ws-alpha. Working in ws-beta, the alpha request is not there.
  as(BETA_OWNER);
  assert.deepEqual((await list()).body.open.map((item)=>item.approvalId),[garage.approvalId]);
  const elsewhere=await decide(decision(bakery,'approved'));
  assert.equal(elsewhere.status,404);
  assert.match(elsewhere.body.error,/not in your workspace/);
  assert.equal(row(f,bakery.approvalId).status,'pending');
  // Working in ws-alpha, the same person decides it there as an admin.
  const alpha={'x-growth-os-workspace-id':'ws-alpha'};
  assert.deepEqual((await list(alpha)).body.open.map((item)=>item.approvalId),[bakery.approvalId]);
  const decided=await decide(decision(bakery,'approved'),{headers:alpha});
  assert.equal(decided.status,200);
  assert.equal(row(f,bakery.approvalId).decided_by,BETA_OWNER);
  // The alpha owner cannot reach the beta request, which stays undecided.
  as(OWNER);
  const foreign=await decide(decision(garage,'rejected'));
  assert.equal(foreign.status,404);
  assert.equal(row(f,garage.approvalId).status,'pending');
  assert.deepEqual(decisionEvents(f,'ws-beta'),[]);
  // A workspace the person has no place in is refused outright.
  as(MEMBER);
  const outsider=await list({'x-growth-os-workspace-id':'ws-beta'});
  assert.equal(outsider.status,403);
  assert.match(outsider.body.error,/not available to the signed-in user/);
});

test('a decision applies once, to the reviewed input, before the request expires', async (t) => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  as(OWNER);
  const changed=await decide({...decision(bakery,'approved'),inputDigest:await port.digestOf({page:'home',text:'changed'})});
  assert.equal(changed.status,409);
  assert.match(changed.body.error,/does not match the one you reviewed/);
  assert.equal(row(f,bakery.approvalId).status,'pending');

  // Two decisions at the same moment: exactly one is recorded.
  const both=await Promise.all([decide(decision(bakery,'approved')),decide(decision(bakery,'rejected'))]);
  assert.deepEqual(both.map((result)=>result.status).sort(),[200,409]);
  const winner=both.find((result)=>result.status===200).body.decided.status;
  assert.match(both.find((result)=>result.status===409).body.error,/already decided|at the same time/);
  assert.equal(row(f,bakery.approvalId).status,winner);
  assert.equal(decisionEvents(f).length,1);

  // A decision is final.
  const late=await decide(decision(bakery,winner==='approved'?'rejected':'approved'));
  assert.equal(late.status,409);
  assert.match(late.body.error,/already decided/);
  assert.equal(row(f,bakery.approvalId).status,winner);

  // A request that expires undecided can no longer be decided; the screen lists it as expired.
  const soon=await ask(f,DENTAL,{page:'team'},{ttlMs:60_000});
  mock.timers.enable({apis:['Date'],now:Date.now()});
  t.after(()=>mock.timers.reset());
  mock.timers.tick(61_000);
  const expired=await decide(decision(soon,'approved'));
  assert.equal(expired.status,409);
  assert.match(expired.body.error,/expired/);
  assert.equal(row(f,soon.approvalId).status,'pending');
  const after=(await list()).body;
  assert.deepEqual(after.open,[]);
  const shown=after.recent.find((item)=>item.approvalId===soon.approvalId);
  assert.deepEqual([shown.status,shown.expired,shown.canDecide,shown.decidedBy],['expired',true,false,'']);
  assert.equal(decisionEvents(f).length,1);
});

test('malformed or cross-site decisions are refused before anything is changed', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  as(OWNER);
  const valid=decision(bakery,'approved');
  const cases=[
    [{...valid,decision:'maybe'},{},400,/approved or rejected/],
    [{...valid,decision:undefined},{},400,/approved or rejected/],
    [{...valid,approvalId:''},{},400,/Choose an approval request/],
    [{...valid,approvalId:'../'+bakery.approvalId},{},400,/Choose an approval request/],
    [{...valid,inputDigest:'abc'},{},400,/input digest/],
    [{...valid,note:42},{},400,/note must be text/],
    [{...valid,note:'x'.repeat(501)},{},400,/at most 500 characters/],
    [null,{raw:'{"approvalId":'},400,/as JSON/],
    [null,{raw:'[]'},400,/Send the approval, the decision and the input digest/],
    [null,{raw:'null'},400,/Send the approval, the decision and the input digest/],
    [null,{raw:JSON.stringify({...valid,note:'x'.repeat(9_000)})},413,/exceeds the allowed size/],
    [valid,{headers:{'content-type':'text/plain'}},415,/application\/json/],
    [valid,{headers:{origin:'https://elsewhere.example'}},403,/from its own window/],
    [valid,{headers:{'sec-fetch-site':'cross-site'}},403,/from its own window/],
    [{...valid,approvalId:'eap_00000000-0000-4000-8000-000000000000'},{},404,/not in your workspace/],
  ];
  for(const [body,options,status,message] of cases){
    const refused=await decide(body,options);
    const label=JSON.stringify([body,options]).slice(0,120);
    assert.equal(refused.status,status,label);
    assert.match(refused.body.error,message,label);
    assert.equal(refused.cache,'no-store');
  }
  assert.equal(row(f,bakery.approvalId).status,'pending');
  assert.deepEqual(decisionEvents(f),[]);
});

test('the decider is the signed-in person: fields in the request and the engine\'s credential decide nothing', async () => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  as(ADMIN);
  const decided=await decide({...decision(bakery,'approved'),decidedBy:'api:pak_alpha-member',actor:OWNER,role:'owner',workspaceId:'ws-beta',businessId:'biz_garage'});
  assert.equal(decided.status,200);
  assert.equal(decided.body.decided.decidedBy,ADMIN);
  assert.equal(row(f,bakery.approvalId).decided_by,ADMIN);
  assert.deepEqual(decisionEvents(f).map((event)=>event.actor),[ADMIN]);
  // The host refuses the requesting credential as a decider, and the Worker lets only a person's
  // workspace identity reach this route. No engine route under /api/v1 decides.
  const dental=await ask(f,DENTAL,{page:'team'});
  await assert.rejects(f.host.decideApproval(dental.approvalId,'approved','api:pak_alpha-member'),(error)=>error.code==='scope_denied');
  for(const method of ['GET','POST'])
    assert.equal(policy.requestAuthPolicy(new Request(ORIGIN+'/api/engine-approvals',{method})),'workspace');
  for(const path of ['/api/v1/engine/approvals/'+dental.approvalId+'/decide','/api/v1/engine/approvals/'+dental.approvalId+'/approve'])
    assert.equal(policy.requestAuthPolicy(new Request(ORIGIN+path,{method:'POST'})),'workspace');
  assert.equal(row(f,dental.approvalId).status,'pending');
});

test('without a signed-in person nothing is listed or decided, and failures are reported without internal detail', async (t) => {
  const f=await createApprovalFixture();
  const bakery=await ask(f,BAKERY,{page:'home'});
  testBindings.GROWTH_OS_REQUIRE_AUTH='true';
  try{
    const listed=await list();
    assert.equal(listed.status,403);
    assert.match(listed.body.error,/Authentication is required/);
    const refused=await decide(decision(bakery,'approved'));
    assert.equal(refused.status,403);
    assert.match(refused.body.error,/Authentication is required/);
  }finally{
    testBindings.GROWTH_OS_REQUIRE_AUTH='false';
  }
  assert.equal(row(f,bakery.approvalId).status,'pending');

  as(OWNER);
  const logged=t.mock.method(console,'error',()=>{});
  t.mock.method(hostModule.GrowthfinalEngineHost.prototype,'decideApproval',async()=>{throw new Error('D1_ERROR: internal detail');});
  const failed=await decide(decision(bakery,'approved'));
  assert.equal(failed.status,500);
  assert.doesNotMatch(failed.body.error,/D1_ERROR|internal detail/);
  assert.match(failed.body.error,/Reload to see the current state/);
  assert.equal(logged.mock.callCount(),1);
  assert.equal(row(f,bakery.approvalId).status,'pending');
  assert.deepEqual(decisionEvents(f),[]);

  // A database without migration 0082 gets a message that says what to apply, not the database error.
  f.shim.sqlite.exec('DROP TABLE engine_command_approvals');
  const unmigrated=await list();
  assert.equal(unmigrated.status,503);
  assert.equal(unmigrated.body.error,'This database does not have the engine tables yet. Apply the database migrations (0082_engine_host); for a local database, run npm run local:migrate.');
  assert.equal(logged.mock.callCount(),2);
});
