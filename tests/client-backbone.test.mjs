import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {compileClientBackbone,parseBackboneProfile,backboneModules} from '../lib/client-backbone.ts';

const restaurant=JSON.parse(readFileSync(new URL('../examples/client-backbone/restaurant.json',import.meta.url)));
const general=JSON.parse(readFileSync(new URL('../examples/client-backbone/general.json',import.meta.url)));
test('restaurant selection closes dependencies and keeps every connection and execution unverified',()=>{
  const plan=compileClientBackbone({...restaurant,modules:['loyalty','email']});
  for(const id of ['business','admin','content','media','seo','accounts','loyalty','email'])assert.ok(plan.modules.some(row=>row.id===id),id);
  for(const id of ['menu','pickup','locations'])assert.ok(!plan.modules.some(row=>row.id===id),id);
  assert.deepEqual(plan.blockers,[]);assert.equal(plan.status,'ready-for-adapter-implementation');
  assert.deepEqual(plan.verification,{basis:'static-source-inspection',runtimeExecuted:false,providersVerified:false,deployed:false});
  assert.ok(plan.connections.every(row=>row.state==='not-verified'&&row.scope===restaurant.clientId));
  assert.match(plan.boundary,/Selecting modules does not/);
});
test('PHP blocks missing implementations instead of exporting enabled payment, social or SSE bindings',()=>{
  const plan=compileClientBackbone({...restaurant,runtime:'php',modules:['payments','social-login','live-updates','ratings']});
  assert.equal(plan.status,'adapter-work-required');assert.deepEqual(plan.blockers.map(row=>row.moduleId).sort(),['live-updates','payments','ratings','social-login']);
  assert.ok(!plan.designBindings.some(row=>['payments','social-login','live-updates','ratings'].includes(row.moduleId)));
  assert.ok(!plan.connections.some(row=>row.id.startsWith('payments.')||row.id.startsWith('social.')));
  assert.match(plan.modules.find(row=>row.id==='content').support.note,/rebuild/);
  const node=compileClientBackbone({...restaurant,modules:['payments','social-login','live-updates','ratings']});assert.equal(node.blockers.length,0);assert.equal(node.modules.find(row=>row.id==='live-updates').support.status,'limited');
});
test('general business templates do not silently inherit restaurant workflows or claim appointment support',()=>{
  const plan=compileClientBackbone(general);assert.ok(!plan.modules.some(row=>['pickup','menu','reservations','loyalty'].includes(row.id)));
  const unsupported=compileClientBackbone({...general,modules:['reservations','payments']});assert.ok(unsupported.blockers.some(row=>row.code==='vertical-adapter-required'&&row.moduleId==='reservations'));
  assert.ok(!unsupported.designBindings.some(row=>row.moduleId==='reservations'));
  assert.throws(()=>compileClientBackbone({...general,vertical:'dentist'}),/adapters/);
});
test('module order is deterministic, dependency closure is complete, and input is unchanged',()=>{
  const before=JSON.stringify(restaurant),a=compileClientBackbone(restaurant),b=compileClientBackbone({...restaurant,modules:[...restaurant.modules].reverse()});
  assert.deepEqual(a,b);assert.equal(JSON.stringify(restaurant),before);
  for(const definition of backboneModules){const plan=compileClientBackbone({...restaurant,modules:[definition.id]});const indexes=new Map(plan.modules.map((row,i)=>[row.id,i]));for(const row of plan.modules)for(const dep of row.dependencies)assert.ok(indexes.get(dep)<indexes.get(row.id));}
});
test('profile intake rejects unknown fields and credentials without reflecting their values',()=>{
  for(const bad of [{...restaurant,apiKey:'DO_NOT_ECHO_PRIVATE'}, {...restaurant,market:{...restaurant.market,password:'DO_NOT_ECHO_PRIVATE'}},JSON.parse(JSON.stringify(restaurant).replace('"schemaVersion":1','"schemaVersion":1,"__proto__":{}'))]){
    assert.throws(()=>parseBackboneProfile(bad),error=>/unsupported field/.test(error.message)&&!error.message.includes('DO_NOT_ECHO_PRIVATE'));
  }
  assert.throws(()=>parseBackboneProfile({...restaurant,modules:['not-a-module']}),/supported/);
  assert.throws(()=>parseBackboneProfile({...restaurant,modules:['email','email']}),/unique/);
});
test('invalid or credential-bearing origins, locale and time zone cannot enter a reusable profile',()=>{
  for(const origin of ['javascript:alert(1)','https://user:secret@example.com/','https://example.com/path','https://example.com/?key=secret','http://remote.example'])assert.throws(()=>parseBackboneProfile({...restaurant,origin}),/Origin/);
  assert.equal(parseBackboneProfile({...restaurant,origin:'http://localhost:4173/'}).origin,'http://localhost:4173');
  assert.throws(()=>parseBackboneProfile({...restaurant,market:{...restaurant.market,timeZone:'Madeup/Clock'}}),/time zone/);
  assert.throws(()=>parseBackboneProfile({...restaurant,market:{...restaurant.market,currency:'eur'}}),/currency/);
  const blank=compileClientBackbone({...restaurant,origin:'',market:{city:'',country:'',locale:'',timeZone:'',currency:''}});assert.equal(blank.status,'needs-client-inputs');assert.equal(blank.missingInputs.length,6);
});
test('automation contract does not present proposed durable events or disabled marketing email as running features',()=>{
  const plan=compileClientBackbone({...restaurant,modules:['crm','payments']});assert.equal(plan.automation.state,'durable-client-outbox');assert.match(plan.automation.delivery,/durable notification and signed-outcome jobs/);
  assert.match(plan.modules.find(row=>row.id==='crm').support.note,/email is off until the owner switches it on/);assert.ok(plan.automation.proposedEvents.includes('payment.verified'));
  const loyaltyPlan=compileClientBackbone({...restaurant,modules:['loyalty']});
  assert.equal(loyaltyPlan.adminSections.find(row=>row.moduleId==='loyalty').permission,'owner');assert.equal(loyaltyPlan.adminSections.find(row=>row.moduleId==='accounts').permission,'customers');
  assert.equal(plan.contracts.contentWrite.conflictStatus,409);assert.ok(plan.contracts.documents.blockTypes.includes('business'));
});
test('CLI compiles a profile without launching dependencies and refuses to overwrite an existing file',()=>{
  const dir=mkdtempSync(join(tmpdir(),'backbone-'));
  try {
    const profile=join(dir,'profile.json'),output=join(dir,'plan.json');writeFileSync(profile,JSON.stringify(restaurant));
    const cli=fileURLToPath(new URL('../scripts/plan-client-backbone.mjs',import.meta.url)),run=(...args)=>spawnSync(process.execPath,['--experimental-strip-types',cli,...args],{encoding:'utf8'});
    let result=run('--profile',profile,'--out',output);assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(readFileSync(output)).profile.clientId,restaurant.clientId);
    writeFileSync(output,'preserve existing');result=run('--profile',profile,'--out',output);assert.equal(result.status,1);assert.equal(readFileSync(output,'utf8'),'preserve existing');
    writeFileSync(profile,JSON.stringify({...restaurant,apiKey:'DO_NOT_ECHO_PRIVATE'}));result=run('--profile',profile);assert.equal(result.status,1);assert.ok(!(result.stdout+result.stderr).includes('DO_NOT_ECHO_PRIVATE'));
  }finally{rmSync(dir,{recursive:true,force:true});}
});
