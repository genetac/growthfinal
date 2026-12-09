/**
 * Fixture for the engine approval screen pair.
 *
 * It reuses the engine host pair's fixture: two workspaces on the full migration chain, an engine API
 * credential in each, and people with roles in "ws-alpha" (owner@alpha.test, admin@alpha.test for every
 * business, dental-admin@alpha.test for Alpha Dental only, member@alpha.test). This file adds a viewer
 * for Alpha Bakery and makes the owner of "ws-beta" an admin of "ws-alpha" too.
 *
 * People act the way local mode identifies them: GROWTH_OS_LOCAL_OWNER_EMAIL names who is signed in,
 * and every request goes to the real route module (app/api/engine-approvals/route.ts) as same-origin
 * JSON from http://localhost. The engine asks through the host with its credential, as R1 does.
 */
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {createFixture,scopeFor,nodeFor,planOf,commands,port,activity,STAMP} from '../engine-host-port/fixtures.mjs';
import {testBindings} from '../../helpers/stub-workers-env.mjs';

testBindings.GROWTH_OS_LOCAL='true';
testBindings.GROWTH_OS_REQUIRE_AUTH='false';

export {commands,port,activity,scopeFor,testBindings};
export const route=await import('../../../app/api/engine-approvals/route.ts');
export const lib=await import('../../../lib/engine-approvals.ts');
export const policy=await import('../../../lib/request-auth-policy.ts');
export const hostModule=await import('../../../lib/engine-host.ts');

export const ORIGIN='http://localhost';
export const OWNER='owner@alpha.test',ADMIN='admin@alpha.test',DENTAL_ADMIN='dental-admin@alpha.test',MEMBER='member@alpha.test',VIEWER='viewer@alpha.test',BETA_OWNER='owner@beta.test';
export const BAKERY={workspaceId:'ws-alpha',businessId:'biz_bakery'};
export const DENTAL={workspaceId:'ws-alpha',businessId:'biz_dental'};
export const WHOLE_ALPHA={workspaceId:'ws-alpha'};
export const GARAGE={workspaceId:'ws-beta',businessId:'biz_garage'};

/** Signs a person in, the way local mode does. */
export const as=(email)=>{testBindings.GROWTH_OS_LOCAL_OWNER_EMAIL=email;};

export async function createApprovalFixture(){
  const f=await createFixture();
  const sql=f.shim.sqlite;
  sql.prepare("INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES ('wm_viewer','ws-alpha',?,'viewer','[\"biz_bakery\"]','active',?,?)").run(VIEWER,STAMP,STAMP);
  sql.prepare("INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES ('wm_beta_owner','ws-alpha',?,'admin','[\"*\"]','active',?,?)").run(BETA_OWNER,STAMP,STAMP);
  as(OWNER);
  return f;
}

/** The engine asks for approval of `command` on `input` in `ref`, through the host with its credential. */
export async function ask(f,ref,input,{who=ref.workspaceId==='ws-beta'?'beta':'alpha',command=commands.write,ttlMs=3_600_000}={}){
  const scope=await scopeFor(f,who,ref);
  const inputDigest=await port.digestOf(input);
  const record=await f.host.requestApproval(scope,command,inputDigest,new Date(f.now().getTime()+ttlMs).toISOString());
  return {approvalId:record.approvalId,inputDigest,input,scope,command};
}

/** The engine queues a one-node plan that runs `command` on `input` under the given approval. */
export async function queue(f,asked,{input=asked.input,key='run-'+asked.approvalId}={}){
  const node=await nodeFor(asked.command,input,{approvalId:asked.approvalId});
  return f.host.enqueueWorkflow(asked.scope,await planOf([node]),key);
}

export function request(method='GET',{body,raw,headers={}}={}){
  const init={method,headers:method==='GET'?{...headers}:{'content-type':'application/json',origin:ORIGIN,'sec-fetch-site':'same-origin',...headers}};
  if(method!=='GET')init.body=raw??JSON.stringify(body);
  return new Request(ORIGIN+'/api/engine-approvals',init);
}

export async function list(headers={}){
  const response=await route.GET(request('GET',{headers}));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}

export async function decide(body,options={}){
  const response=await route.POST(request('POST',{body,...options}));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}

/** The decision a person makes on what the screen showed them. */
export const decision=(asked,verdict,note)=>({approvalId:asked.approvalId,decision:verdict,inputDigest:asked.inputDigest,...(note===undefined?{}:{note})});

export function row(f,approvalId){
  return {...f.shim.sqlite.prepare('SELECT status,decided_by,decision_note,decided_at FROM engine_command_approvals WHERE id=?').get(approvalId)};
}

export function decisionEvents(f,workspaceId='ws-alpha'){
  return activity(f,workspaceId).filter((event)=>/^engine\.approval\.(approved|rejected)$/.test(event.action));
}

// The panel compiled the way the app's client bundle sees it, rendered on the server.
const require=createRequire(import.meta.url);
const panelSource=readFileSync(new URL('../../../app/admin/engine-approvals-panel.tsx',import.meta.url),'utf8');
const panelModule={exports:{}};
new Function('module','exports','require',ts.transpileModule(panelSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(panelModule,panelModule.exports,require);
export const renderPanel=(props)=>renderToStaticMarkup(React.createElement(panelModule.exports.EngineApprovalsPanel,props));

export const source=(path)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
