import test from 'node:test';import assert from 'node:assert/strict';
import * as f from '../../helpers/project-map-fixture.mjs';import {sample} from '../module-layer-evidence/helpers.mjs';
const data=extra=>sample({observedAt:new Date(Date.now()-1000).toISOString(),...extra});

test('intended runtime and provider evidence require a confirmed business',async()=>{
 await assert.rejects(f.command('module-layer-check',data({kind:'intended-runtime'})),/Confirm the exact business/);
 await assert.rejects(f.command('module-layer-check',data({kind:'provider',providerReference:'receipt'})),/Confirm the exact business/);
});
test('different command content and stale revisions are rejected',async()=>{
 const before=await f.detail(),input=data(),id='layer-project:duplicate-0001';await f.command('module-layer-check',input,id,before.revision);
 await assert.rejects(f.command('module-layer-check',{...input,actual:'different content'},id,before.revision),/different content/);
 await assert.rejects(f.command('module-layer-check',input,'layer-project:stale-0000001',before.revision),/changed in another session/);
});
test('required authentication denies an unauthenticated caller',async()=>{
 const prior=process.env.GROWTH_OS_REQUIRE_AUTH;process.env.GROWTH_OS_REQUIRE_AUTH='true';try{await assert.rejects(f.command('module-layer-check',data()),/Authentication is required/);}finally{process.env.GROWTH_OS_REQUIRE_AUTH=prior;}
});
test('a verified view-only member cannot append a layer observation',async()=>{
 const email='viewer@example.test',at=new Date().toISOString();
 f.shim.sqlite.prepare('INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run('viewer',f.workspaceId,email,'viewer','[]','active',at,at);
 f.shim.sqlite.prepare('INSERT INTO delivery_project_grants (id,workspace_id,project_key,member_email,capabilities_json,updated_by,updated_at) VALUES (?,?,?,?,?,?,?)').run('viewer-grant',f.workspaceId,f.key,email,JSON.stringify(['view-project']),f.owner,at);
 const priorNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),priorMode=process.env.GROWTH_OS_DEPLOYMENT_MODE,priorAuth=process.env.GROWTH_OS_REQUIRE_AUTH;
 Object.defineProperty(globalThis,'navigator',{value:{userAgent:'Cloudflare-Workers'},configurable:true});process.env.GROWTH_OS_DEPLOYMENT_MODE='sites';process.env.GROWTH_OS_REQUIRE_AUTH='true';
 try{
  const request=new Request('http://localhost/api/project-operations',{headers:{'oai-authenticated-user-id':'viewer-subject','oai-authenticated-user-email':email,'x-growth-os-workspace-id':f.workspaceId}});
  await assert.rejects(f.ops.mutateProject(request,{projectKey:f.key,operation:'module-layer-check',data:data(),commandId:'layer-project:viewer-00001',revision:0}),error=>error.status===403);
 }finally{if(priorNavigator)Object.defineProperty(globalThis,'navigator',priorNavigator);else delete globalThis.navigator;if(priorMode===undefined)delete process.env.GROWTH_OS_DEPLOYMENT_MODE;else process.env.GROWTH_OS_DEPLOYMENT_MODE=priorMode;process.env.GROWTH_OS_REQUIRE_AUTH=priorAuth;}
});
