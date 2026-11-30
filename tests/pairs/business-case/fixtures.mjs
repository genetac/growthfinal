import '../../helpers/alias-loader.mjs';
import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from '../../helpers/d1-shim.mjs';
import {configureTestDb} from '../../helpers/stub-db.mjs';
import {testBindings} from '../../helpers/stub-workers-env.mjs';

const read=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');

/** A fresh D1 shim built from the full migration chain, including 0080. */
export function freshCaseDb(){
  const shim=createD1Shim({enforceD1Limits:true});
  for(const file of readdirSync(new URL('../../../drizzle/',import.meta.url)).filter(name=>name.endsWith('.sql')).sort())
    shim.exec(read('drizzle/'+file).replaceAll('--> statement-breakpoint',''));
  configureTestDb(shim);testBindings.DB=shim;
  return shim;
}

const at='2026-11-30T10:00:00.000Z';
export function addBusiness(shim,workspaceId,id,name='Example Dental'){
  shim.sqlite.prepare("INSERT INTO businesses (id,workspace_id,name,category,city,country,website,primary_goal,created_at,updated_at) VALUES (?,?,?,'dentist','Vilnius','Lithuania','https://example.test','grow',?,?)").run(id,workspaceId,name,at,at);
}
export function confirmIdentity(shim,workspaceId,businessId,requestId='rr_'+businessId,confirmedAt=at){
  shim.sqlite.prepare("INSERT OR REPLACE INTO research_requests (id,workspace_id,query_json,identity_state,selected_business_id,confirmed_by,confirmed_at,created_by,created_at,updated_at) VALUES (?,?,'{}','confirmed',?,'owner@example.test',?,'owner@example.test',?,?)").run(requestId,workspaceId,businessId,confirmedAt,at,at);
}
let claim=0;
export function addEvidence(shim,workspaceId,businessId,field='website.title'){
  claim+=1;
  shim.sqlite.prepare("INSERT INTO evidence_claims (id,workspace_id,business_id,field,value_json,provenance,quality_state,provider,observed_at,confidence,payload_hash,created_at,updated_at) VALUES (?,?,?,?,'\"Example\"','observed','verified','fixture',?,0.9,?,?,?)").run('claim_'+claim,workspaceId,businessId,field,at,'hash_'+claim,at,at);
}
export const ctx=(workspaceId,over={})=>({workspaceId,actor:'worker@example.test',businessIds:null,canOperate:true,...over});
export const assessment={version:'GF-test-0123456789abcdef',sourceKind:'url',sourceLabel:'https://example.test',pages:3,direction:'visibility',features:[{id:'website',state:'needs-improvement',label:'Needs improvement'},{id:'appointments',state:'detected',label:'Evidence found'}]};
