/**
 * Fixtures for the studio pair. The planner and the AI hint parser are pure, so most tests call them directly.
 * The endpoint tests run the real route module (app/api/studio/route.ts) against a fresh D1 with the full
 * migration chain, in local mode, as same-origin JSON from http://localhost. No AI route is configured, so
 * nothing reaches a provider, and no test touches the network.
 */
import {readFileSync} from 'node:fs';
import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';

export const studio=await import('../../../lib/studio-intelligence.ts');
export const agent=await import('../../../lib/studio-agent.ts');
export const catalog=await import('../../../lib/solution-catalog.ts');
export const welcome=await import('../../../lib/welcome-catalog.ts');
export const atlas=await import('../../../lib/atlas-workspace.ts');
export const types=await import('../../../lib/lead-finder-types.ts');
export const route=await import('../../../app/api/studio/route.ts');
export const policy=await import('../../../lib/request-auth-policy.ts');

export const ORIGIN='http://localhost';
export const OWNER='owner@studio.test',VIEWER='viewer@studio.test';
export const STAMP='2026-12-10T09:00:00.000Z';

/** The planner, the way the page calls it. */
export const plan=(message,selection=[],industry=null,hint)=>studio.planStudioMessage(message,{selection,industry},hint);
export const ids=(lines)=>lines.map(line=>line.id);
export const title=(id)=>catalog.solutions.find(row=>row.id===id).title;
export const offer=(id)=>welcome.welcomeProposalOffers.find(row=>row.key===id);

/** A fresh database in local mode, with the owner signed in. */
export function freshEnv(){
  const shim=migratedD1();
  testBindings.GROWTH_OS_LOCAL='true';
  testBindings.GROWTH_OS_REQUIRE_AUTH='false';
  as(OWNER);
  return shim;
}
/** Signs a person in, the way local mode does. */
export const as=(email)=>{testBindings.GROWTH_OS_LOCAL_OWNER_EMAIL=email;};

/** VIEWER becomes a read-only member of OWNER's workspace (created here if it does not exist yet). */
export function addViewer(shim){
  let workspace=shim.sqlite.prepare('SELECT id FROM workspaces WHERE owner_email=?').get(OWNER);
  if(!workspace){
    shim.sqlite.prepare("INSERT INTO workspaces (id,owner_email,name,plan,scan_credits,created_at,updated_at) VALUES ('ws-studio',?,'Studio test','trial',20,?,?)").run(OWNER,STAMP,STAMP);
    workspace={id:'ws-studio'};
  }
  shim.sqlite.prepare("INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES ('wm_viewer',?,?,'viewer','[\"*\"]','active',?,?)").run(workspace.id,VIEWER,STAMP,STAMP);
}

/** Row counts of every table, to show a request stored nothing. */
export function tableCounts(shim){
  const tables=shim.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name);
  return Object.fromEntries(tables.map(name=>[name,shim.sqlite.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n]));
}

export function request(body,{raw,headers={}}={}){
  return new Request(ORIGIN+'/api/studio',{method:'POST',headers:{'content-type':'application/json',origin:ORIGIN,'sec-fetch-site':'same-origin',...headers},body:raw??JSON.stringify(body)});
}
export async function ask(body,options){
  const response=await route.POST(request(body,options));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}

export const source=(path)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
