// Expansion batch 2 refusals and edges, request by request the same on Node and PHP: choice and list fields, time-aware
// record checks, each pack's own refusals, guards and erasure; generated kits carry the five packs, and a generated PHP
// client's cron script runs their care checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,n=T('2027-02-01');
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const create=(record,actor='ann',now=n)=>S(actor,now,{action:'create-record',record});
const run=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i];};

test('field kinds, time-aware checks and pack refusals behave alike',async()=>{
 const sec={title:'Phishing mail',data:{assetId:'Mailbox',sourceId:'Staff report',severity:'medium',ownerId:'olga'},config:{assetCriticality:'low'}};
 const s=await run('security-events',[
  create(sec),create({...sec,data:{...sec.data,severity:'urgent'}}),create({...sec,config:{}}),
  S('ann',n,{action:'add-evidence',recordId:'$0.id',kind:'measurement',description:'Headers',content:'Mail headers checked',observedAt:n,validUntil:T('2027-12-31')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$3.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'triage',revision:1,evidenceIds:['$3.id'],input:{confirmedSeverity:'low',confirmedIncident:'no'}}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'triage',revision:1,evidenceIds:['$3.id'],input:{confirmedSeverity:'low',confirmedIncident:false}}),
  S('ann',n,{action:'add-evidence',recordId:'$0.id',kind:'checklist',description:'Review',content:'No click happened',observedAt:n,validUntil:T('2027-12-31')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$7.id',revision:1}),
  S('bob',n,{action:'add-evidence',recordId:'$0.id',kind:'approval',description:'Agree',content:'False positive agreed',observedAt:n,validUntil:T('2027-12-31')}),
  S('cat',n,{action:'verify-evidence',evidenceId:'$9.id',revision:1}),
  S('bob',n,{action:'act',recordId:'$0.id',workflowAction:'dismiss',revision:2,evidenceIds:['$7.id'],input:{reason:'Not an incident'}}),
  S('bob',n,{action:'act',recordId:'$0.id',workflowAction:'dismiss',revision:2,evidenceIds:['$7.id','$9.id'],input:{reason:'Not an incident'}}),
  create({...sec,title:'Second'},'ann',n),
  S('scheduler',T('2027-02-02','11:00'),{action:'care-check'}),
  {as:'owner',now:n,body:{action:'erase',recordId:'$0.id'}},
  {as:'staff',now:n,query:{query:'record',id:'$0.id'}},
 ]);
 assert.equal(s(1).body.code,'invalid_record');assert.equal(s(2).body.code,'invalid_config');assert.equal(s(5).body.code,'invalid_input');
 assert.equal(s(11).body.code,'invalid_evidence','dismissal needs a checklist and an approval');assert.equal(s(12).body.state,'dismissed');assert.equal(s(12).body.facts.disposition.reviewedBy,'bob');
 assert.deepEqual(s(14).body,{checked:2,opened:1,closed:0,open:1},'the untriaged medium finding is past 24 hours');
 assert.deepEqual(s(15).body,{erased:true});assert.equal(s(16).body.code,'not_found');
 const comp={title:'Hygiene licence',data:{jurisdiction:'Food authority',ownerId:'olga',reviewDate:'2027-12-01'},config:{requiredEvidenceKinds:['document'],expiresAt:T('2027-06-01'),ruleVersionRef:'Food Act'}};
 const c=await run('compliance-workspace',[create({...comp,config:{...comp.config,expiresAt:T('2027-01-01')}}),create({...comp,config:{...comp.config,requiredEvidenceKinds:['approval']}}),create({...comp,config:{...comp.config,requiredEvidenceKinds:['document','document']}}),create({...comp,config:{...comp.config,requiredEvidenceKinds:[]}})]);
 assert.deepEqual([0,1,2,3].map(i=>c(i).body.code),['invalid_config','invalid_config','invalid_config','invalid_config']);
 const con={title:'Lease',data:{partyRef:'Landlord',effectiveDate:'2027-02-01',expiryDate:'2027-01-31',noticeDays:90,ownerId:'olga'},config:{requiredSignatories:['Landlord']}};
 const k=await run('contract-lifecycle',[create(con),create({...con,data:{...con.data,expiryDate:'2028-01-31',noticeDays:400}}),create({...con,data:{...con.data,expiryDate:'2028-01-31'}}),
  S('ann',n,{action:'act',recordId:'$2.id',workflowAction:'expire',revision:1}),S('ann',n,{action:'act',recordId:'$2.id',workflowAction:'record-renewal',revision:1,input:{newContractId:'$2.id'}})]);
 assert.equal(k(0).body.code,'invalid_record');assert.equal(k(1).body.code,'invalid_record');assert.equal(k(3).body.code,'invalid_state');assert.equal(k(4).body.code,'invalid_state');
 const dis={title:'Chargeback',data:{providerRef:'PayPal PP-1',currency:'EUR',amountMinor:500,deadline:'2027-02-10',ownerId:'olga'},config:{deadlineAt:'2027-02-11T01:00:00.000Z',schemeRef:'Item not received'}};
 const d=await run('dispute-casework',[create(dis),create({...dis,data:{...dis.data,amountMinor:0},config:{...dis.config,deadlineAt:'2027-02-10T22:00:00.000Z'}}),create({...dis,config:{...dis.config,deadlineAt:'2027-02-10T22:00:00.000Z'}})]);
 assert.equal(d(0).body.code,'invalid_config','the exact deadline must be on the recorded date');assert.equal(d(1).body.code,'invalid_record');assert.equal(d(2).status,200);
 const plan={title:'Payroll',data:{ownerId:'olga',criticality:'high',reviewDate:'2027-12-01'},config:{targetRtoMinutes:120,targetRpoMinutes:0}};
 const p=await run('continuity',[create(plan),create({...plan,config:{...plan.config,dependencyRefs:['Bank','Bank']}}),create({...plan,data:{...plan.data,criticality:'vital'}}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'schedule-drill',revision:1,input:{plannedAt:T('2027-03-01')}}),{as:'staff',now:n,query:{query:'record',id:'$0.id'}}]);
 assert.equal(p(0).status,200,'dependencies may be empty');assert.equal(p(1).body.code,'invalid_config');assert.equal(p(2).body.code,'invalid_record');
 assert.equal(p(3).body.code,'invalid_state','a drill is scheduled only after the plan is documented');assert.equal(Object.keys(p(4).body.workflow.config.dependencyRefs).length,0);
});

test('generated kits carry the five packs, and a generated PHP client runs their care checks from cron',async t=>{
 const ids=['security-events','compliance-workspace','contract-lifecycle','dispute-casework','continuity'];
 const node=build('node',ids),php=build('php',ids);
 for(const id of ids){
  assert.ok(node.output.has(`src/lib/growth-${id}-store.ts`)&&node.output.has(`src/app/api/admin/${id}/route.ts`),id+' node');
  const c=JSON.parse(php.text(`almachaab-app/growth-modules/${id}/contract.json`));assert.equal(c.workflow.id,id);assert.equal(c.records.kind,'workflow-records');assert.equal(c.commands.export===undefined,true);assert.equal(c.queries.export.owner,true);
 }
 const sev=JSON.parse(php.text('almachaab-app/growth-modules/security-events/contract.json')).ui.forms[0].fields.find(f=>f.name==='record.data.severity');
 assert.deepEqual(sev.options,['critical','high','medium','low'],'choice fields become selects');
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs'),{execFileSync}=await import('node:child_process'),{join}=await import('node:path');
 const k=await servePhpClient(t,ids);
 const made=await k.call('/api/admin/dispute-casework',{method:'POST',body:{action:'create-record',record:{title:'Urgent chargeback',data:{providerRef:'Stripe dp_9',currency:'EUR',amountMinor:900,deadline:new Date(Date.now()+86_400_000).toISOString().slice(0,10),ownerId:'olga'},config:{deadlineAt:new Date(Date.now()+86_400_000).toISOString().slice(0,10)+'T12:00:00.000Z',schemeRef:'Fraud'}}}});
 assert.equal(made.status,200,JSON.stringify(made.body));
 for(const id of ids)assert.equal((await k.call(`/api/admin/${id}?query=ui`)).status,200,id);
 const cron=JSON.parse(execFileSync('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8'}));
 assert.deepEqual(cron.results.filter(r=>ids.includes(r.module)).map(r=>r.module).sort(),[...ids].sort());
 assert.deepEqual(cron.results.find(r=>r.module==='dispute-casework').result,{checked:1,opened:1,closed:0,open:1},JSON.stringify(cron));
});
