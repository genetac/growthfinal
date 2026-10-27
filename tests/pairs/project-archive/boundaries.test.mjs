import test from 'node:test';import assert from 'node:assert/strict';import {key,objects,shim,owner,workspaceId,command,ops,req} from '../../helpers/project-map-fixture.mjs';const {GET,POST}=await import('../../../app/api/project-archive/route.ts');import {requestAuthPolicy} from '../../../lib/request-auth-policy.ts';
const url='http://localhost/api/project-archive?'+new URLSearchParams({projectKey:key}),bytes=new Uint8Array([0x50,0x4b,3,4,1]);
function post(extra={},body=bytes){return new Request(url,{method:'POST',headers:{'content-type':'application/octet-stream','x-project-archive-name':'sample.zip','x-project-archive-rights':'confirmed',...extra},body});}
test('rights, same-origin, bounded size, signature and write-once behavior fail closed',async()=>{
 assert.equal(requestAuthPolicy(post()),'workspace');assert.equal((await POST(post({'x-project-archive-rights':''}))).status,400);assert.equal((await POST(post({origin:'https://other.example'}))).status,403);assert.equal((await POST(post({'content-length':String(9*1024*1024)}))).status,413);assert.equal((await POST(post({},new Uint8Array([1,2,3])))).status,400);assert.equal(objects.size,0);
 assert.equal((await POST(post())).status,200);assert.equal((await POST(post({},new Uint8Array([0x50,0x4b,3,4,9])))).status,400);assert.equal(objects.size,1);
 const item=[...objects.values()][0];item.meta.expiresAt=new Date(Date.now()-1000).toISOString();assert.equal((await (await GET(new Request(url))).json()).available,false);assert.equal((await GET(new Request(url+'&download=1'))).status,404);
});
test('a view-only delegate cannot upload or download a source archive',async()=>{
 const email='archive-viewer@example.invalid',at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[]','active','fixture',?,?)").run('archive-viewer',workspaceId,email,at,at);await command('grant',{email,capabilities:['view-project','log-contact']});process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=email;
 try{assert.equal((await ops.getProjectOperationsState(req(key))).selected.permissions.view,true);assert.equal((await GET(new Request(url))).status,403);assert.equal((await POST(post())).status,403);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
});

import {testBindings} from '../../helpers/stub-workers-env.mjs';
test('missing private storage is reported without accepting an upload',async()=>{const old=testBindings.BUCKET;testBindings.BUCKET=undefined;try{const status=await (await GET(new Request(url))).json();assert.equal(status.configured,false);assert.equal((await POST(post())).status,400);}finally{testBindings.BUCKET=old;}});
import {workerWorld} from './worker-fixture.mjs';
test('the Worker retains the normal limit for other routes and caps archive uploads at 8 MiB',async()=>{
 const {worker,requests}=workerWorld(),env={GROWTH_OS_DEPLOYMENT_MODE:'sites',GROWTH_OS_REQUIRE_AUTH:'true'},auth={'oai-authenticated-user-email':'verified@example.test','oai-authenticated-user-id':'site-subject'};
 const large=new Request('https://hosted.example/api/project-archive?projectKey=order%3Asample',{method:'POST',headers:{...auth,'content-type':'application/octet-stream','content-length':'8388609'},body:new Uint8Array([1])});assert.equal((await worker.fetch(large,env,{})).status,413);
 const json=new Request('https://hosted.example/api/project-operations',{method:'POST',headers:{...auth,'content-type':'application/json','content-length':'524289'},body:'{}'});assert.equal((await worker.fetch(json,env,{})).status,413);assert.equal(requests.length,0);
});
