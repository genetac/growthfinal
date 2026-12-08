import {createHttpFixture,call,refOf,samplePath,api,policy,port} from './http.mjs';
import {CONFORMANCE_CASES} from '../engine-host-port/conformance.mjs';
import {nodeFor,planOf,activity,commands,host} from '../engine-host-port/fixtures.mjs';
import {testBindings} from '../../helpers/stub-workers-env.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

// Secrets are never served over HTTP, so the two cases about secrets stay with the in-process host pair.
// The run and artifact isolation the first of them also checks is covered over HTTP in boundaries.test.mjs.
const NOT_OVER_HTTP=['keeps runs, artifacts and secrets inside their tenant','never resolves secrets from the process environment'];

test('every conformance case except the two about secrets runs over the interface',()=>{
  const names=CONFORMANCE_CASES.map(conformance=>conformance.name);
  assert.deepEqual(names.filter(name=>NOT_OVER_HTTP.includes(name)),NOT_OVER_HTTP,'both excluded cases still exist under these names');
  assert.equal(names.length-NOT_OVER_HTTP.length,11);
});

// The engine's own Host Integration Port suite, each case on a fresh host reached only through the routes.
for(const conformance of CONFORMANCE_CASES.filter(candidate=>!NOT_OVER_HTTP.includes(candidate.name)))
  test('conformance over HTTP: '+conformance.name,async()=>{
    const f=await createHttpFixture();
    try{await conformance.run(f);}finally{f.restoreClock();}
  });

test('the manifest names the interface, the host, the principal behind the credential, the routes and what is not served',async()=>{
  const f=await createHttpFixture();
  const previous=testBindings.GROWTH_OS_LOCAL;
  try{
    testBindings.GROWTH_OS_LOCAL='true';
    const local=await call(f.alpha,'GET','/api/v1/engine');
    assert.equal(local.status,200);
    assert.match(local.headers.get('x-request-id')||'',/^req/);
    const manifest=local.data;
    assert.equal(manifest.interface,api.ENGINE_HTTP_VERSION);
    assert.equal(manifest.host.version,host.ENGINE_HOST_VERSION);
    assert.equal(manifest.host.production,false);
    assert.equal(manifest.principal.actorId,'api:pak_alpha-member');
    assert.equal(manifest.principal.tenantId,'ws-alpha');
    assert.deepEqual(manifest.scopes,{read:'actions:read',write:'actions:execute'});
    assert.equal(manifest.limits.approvalTtlMs,host.MAX_APPROVAL_TTL_MS);
    assert.equal(manifest.limits.requestBytes,262_144);
    assert.equal(manifest.routes.length,12);
    assert.deepEqual(manifest.routes,JSON.parse(JSON.stringify(api.ENGINE_ROUTES)));
    assert.equal(manifest.notServed.length,3);
    // The deployment's binding decides production.
    testBindings.GROWTH_OS_LOCAL='false';
    assert.equal((await call(f.alpha,'GET','/api/v1/engine')).data.host.production,true);
  }finally{
    if(previous===undefined)delete testBindings.GROWTH_OS_LOCAL;else testBindings.GROWTH_OS_LOCAL=previous;
  }
});

test('a write command goes through the interface end to end: approval, budget, run, event, artifact and cancel, each signed and recorded',async()=>{
  const f=await createHttpFixture();
  const ref=refOf(f.alpha.ref);
  const input={page:'/menu',title:'Seasonal menu'};
  const digest=await port.digestOf(input);
  const write=commands.write;
  const authorize=()=>call(f.alpha,'GET','/api/v1/engine/authorize',{query:{...ref,commandId:write.id,commandVersion:write.version,risk:write.risk,
    permissions:write.permissions.join(','),requiresApproval:'true',inputDigest:digest}});
  assert.equal((await authorize()).data.decision,'approval-required');

  // The engine asks; asking again returns the open request; a retried request gets the stored response.
  const ask={...ref,command:write,inputDigest:digest,expiresAt:new Date(Date.now()+3_600_000).toISOString()};
  const asked=await call(f.alpha,'POST','/api/v1/engine/approvals',{body:ask,idempotencyKey:'eng-approval-menu-1'});
  assert.equal(asked.status,200);
  assert.equal(asked.data.status,'pending');
  assert.equal(asked.data.requestedBy,'api:pak_alpha-member');
  const approvalId=asked.data.approvalId;
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/approvals',{body:ask})).data.approvalId,approvalId,'asking again returns the open request');
  const replay=await call(f.alpha,'POST','/api/v1/engine/approvals',{body:ask,idempotencyKey:'eng-approval-menu-1'});
  assert.equal(replay.headers.get('idempotent-replayed'),'true');
  assert.deepEqual(replay.json,asked.json);
  assert.equal((await call(f.alpha,'GET','/api/v1/engine/approvals/'+approvalId,{query:ref})).data.status,'pending');

  // People decide in Growth OS. The engine's credential has no route for it.
  await f.local.decideApproval(approvalId,'approved','owner@alpha.test','menu copy checked');
  const approved=(await call(f.alpha,'GET','/api/v1/engine/approvals/'+approvalId,{query:ref})).data;
  assert.equal(approved.status,'approved');
  assert.equal(approved.decidedBy,'owner@alpha.test');
  const allowed=(await authorize()).data;
  assert.equal(allowed.decision,'allow');
  assert.equal(allowed.approvalId,approvalId);

  const estimate={...ref,costUsd:0.4,commandId:write.id,reservationKey:'menu-update-1'};
  const reservation=(await call(f.alpha,'POST','/api/v1/engine/reservations',{body:estimate})).data;
  assert.equal(reservation.allowed,true);
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/reservations',{body:estimate})).data.reservationId,reservation.reservationId,'the reservation key makes a retry the same reservation');

  const plan=await planOf([
    await nodeFor(commands.read,{page:'/menu'},{nodeId:'n2',dependsOn:['n1']}),
    await nodeFor(write,input,{nodeId:'n1',approvalId}),
  ]);
  const queued=await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...ref,plan,idempotencyKey:'menu-update-1'}});
  assert.equal(queued.status,200);
  assert.equal(queued.data.state,'queued');
  assert.equal(queued.data.planDigest,plan.planDigest);
  const runId=queued.data.runId;
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...ref,plan,idempotencyKey:'menu-update-1'}})).data.runId,runId,'a retried enqueue returns the same run');
  const read=(await call(f.alpha,'GET','/api/v1/engine/runs/'+runId,{query:ref})).data;
  assert.equal(read.state,'queued');
  assert.deepEqual(read.results,[]);

  const event=await call(f.alpha,'POST','/api/v1/engine/events',{body:{...ref,type:'site.preview_ready',runId,data:{page:'/menu'}}});
  assert.equal(event.status,201);
  assert.match(event.data.hash,/^[0-9a-f]{64}$/);

  const content=JSON.stringify({brief:'Seasonal menu page',sections:['hero','menu']});
  const stored=await call(f.alpha,'POST','/api/v1/engine/artifacts',{body:{...ref,kind:'site.brief',mediaType:'application/json',content}});
  assert.equal(stored.status,201);
  assert.equal(stored.data.sha256,await port.sha256Hex(content));
  assert.equal(stored.data.size,Buffer.byteLength(content));
  const fetched=(await call(f.alpha,'GET','/api/v1/engine/artifacts/'+stored.data.artifactId,{query:ref})).data;
  assert.equal(fetched.content,content);
  assert.deepEqual(fetched.ref,stored.data);

  assert.equal((await call(f.alpha,'POST',`/api/v1/engine/runs/${runId}/cancel`,{body:ref})).data.state,'cancelled');
  assert.equal((await call(f.alpha,'POST',`/api/v1/engine/runs/${runId}/cancel`,{body:ref})).data.state,'cancelled','cancelling again changes nothing');

  const events=activity(f);
  assert.deepEqual(events.map(entry=>entry.action),['engine.approval.requested','engine.approval.approved','engine.run.queued','engine.site.preview_ready','engine.run.cancelled']);
  assert.deepEqual(events.map(entry=>entry.actor),['api:pak_alpha-member','owner@alpha.test','api:pak_alpha-member','api:pak_alpha-member','api:pak_alpha-member']);
  assert.equal(events[3].detail.runId,runId);

  // The public API audits every request, reads and replays included, with the credential and the business.
  const audit=f.shim.sqlite.prepare("SELECT method,path,outcome,status_code,credential_id,business_id FROM public_api_audit_events WHERE path LIKE '/api/v1/engine%' ORDER BY rowid").all();
  assert.equal(audit.length,17);
  assert.ok(audit.every(row=>row.credential_id==='pak_alpha-member'&&row.business_id==='biz_bakery'));
  assert.deepEqual(audit.filter(row=>row.outcome!=='succeeded').map(row=>[row.method,row.path,row.outcome]),[['POST','/api/v1/engine/approvals','idempotent_replay']]);
  assert.deepEqual([...new Set(audit.map(row=>row.status_code))].sort(),[200,201]);
});

test('the Worker passes exactly the engine routes to credential authentication, method by method',()=>{
  for(const route of api.ENGINE_ROUTES){
    const request=new Request('https://growth.test'+samplePath(route.path),{method:route.method});
    assert.equal(policy.requestAuthPolicy(request),'api-credential',`${route.method} ${route.path}`);
  }
});
