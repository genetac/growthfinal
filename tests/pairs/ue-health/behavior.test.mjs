// UE installation health. After each cron run a CONNECTED installation sends a health snapshot (counts and times only) to
// the engine; the engine keeps the latest per installation and shows five separate dimensions: UE service, provider API,
// resources, application and data integrity. A healthy report shows as healthy, a report that stops arriving turns STALE,
// a backlog or dead letters show DEGRADED, an installation that never reported is UNKNOWN, and Node and PHP send the same
// snapshot. A generated PHP client sends its report from its cron script over real HTTP.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawnSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {ueOutboxSchema} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {reportUeHealth,ueHealthPayload} from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`;
const env=(url,token,installation='gf-alpha-node')=>({GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:url,GROWTH_UE_TOKEN:token,GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:installation});
/** A client database with the kernel's outbox and the workflow care tables, filled with synthetic rows. */
function clientDb(path=':memory:'){
 const db=new DatabaseSync(path);db.exec(ueOutboxSchema);
 db.exec("CREATE TABLE growth_care_checks(tenant_id TEXT,module TEXT,record_id TEXT,rule TEXT,result TEXT,reason TEXT,at TEXT);CREATE TABLE growth_care_findings(tenant_id TEXT,module TEXT,record_id TEXT,rule TEXT,state TEXT)");
 return db;
}
const outbox=(db,status,created)=>db.prepare("INSERT INTO growth_ue_outbox(tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at) VALUES('local',?,'care.finding.opened',1,'alpha','gf','{}',?,0,?,?)").run(randomUUID(),status,created,created);
const health=async(url,token,business='alpha')=>(await ueCall(url,token,'/v1/health?business='+business)).body;
const dim=(h,id)=>h.dimensions.find(d=>d.id===id);

test('health dimensions: separate, honest about unknowns, healthy then stale, degraded on backlog or dead letters',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 // Before anything reports, nothing is shown as healthy.
 let h=await health(url,ue.tokens.alphaManager);
 assert.deepEqual(h.dimensions.map(d=>d.id),['ue-service','provider-api','resources','application','data-integrity']);
 assert.equal(h.state,undefined,'there is no single overall state');
 assert.deepEqual(dim(h,'ue-service').components.map(c=>[c.name,c.state]),[['API','HEALTHY'],['control database','HEALTHY'],['job processing','UNKNOWN'],['secrets','UNKNOWN']]);
 assert.equal(dim(h,'ue-service').state,'UNKNOWN');
 assert.equal(dim(h,'provider-api').state,'NOT_CONFIGURED');assert.equal(dim(h,'resources').state,'NOT_CONFIGURED');
 assert.equal(dim(h,'application').state,'NOT_CONFIGURED');assert.equal(dim(h,'data-integrity').state,'UNKNOWN');
 // A healthy Node installation: a care check ran 5 minutes ago, one finding is open, nothing waits.
 const db=clientDb();t.after(()=>db.close());
 db.prepare("INSERT INTO growth_care_checks VALUES('local','cash-flow','r1','cash_reserve','fail','x',?)").run(T('2027-05-01','09:55'));
 db.prepare("INSERT INTO growth_care_findings VALUES('local','cash-flow','r1','cash_reserve','open')").run();
 outbox(db,'acknowledged',T('2027-05-01','09:55'));
 const sent=await reportUeHealth(db,{scheduled:{results:[{module:'cash-flow',result:{}},{module:'crm',skipped:'off'}]},delivery:{attempted:1}},{env:env(url,ue.tokens.alphaInstall),now:()=>T('2027-05-01')});
 assert.equal(sent.sent,true,JSON.stringify(sent));
 h=await health(url,ue.tokens.alphaManager);
 let i=dim(h,'application').installations.find(x=>x.id==='gf-alpha-node');
 assert.equal(i.state,'HEALTHY');assert.equal(i.runtime,'node');assert.equal(dim(h,'application').state,'HEALTHY');
 assert.deepEqual(i.components.map(c=>[c.name,c.state]),[['bridge delivery','HEALTHY'],['scheduled jobs','HEALTHY'],['care checks','HEALTHY']]);
 assert.match(i.components[2].detail,/1 module\(s\) checked; 1 open finding/);
 // An installation that sent a care finding but never a health report is UNKNOWN, and the dimension is not healthy.
 const id=randomUUID(),rec=randomUUID();
 await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:id,input:{eventId:id,eventType:'care.finding.opened',schemaVersion:1,businessId:'alpha',installationId:'gf-alpha-old',source:{application:'growthfinal',moduleId:'cash-flow',runtime:'php'},entity:{type:'care-finding',id:rec+':cash_reserve'},occurredAt:T('2027-05-01'),correlationId:id,classification:'internal',payload:{recordId:rec,rule:'cash_reserve',reason:'r',openedAt:T('2027-05-01')}}});
 h=await health(url,ue.tokens.alphaManager);
 assert.equal(dim(h,'application').installations.find(x=>x.id==='gf-alpha-old').state,'UNKNOWN');assert.equal(dim(h,'application').state,'UNKNOWN');
 // No report for 91 minutes: STALE, with the old details kept and labelled.
 ue.clock.now+=91*60_000;
 h=await health(url,ue.tokens.alphaManager);i=dim(h,'application').installations.find(x=>x.id==='gf-alpha-node');
 assert.equal(i.state,'STALE');assert.match(i.staleReason,/No report since/);
 // A fresh report with dead letters and an hour-old backlog: DEGRADED, with each reason shown.
 outbox(db,'dead',T('2027-05-01','10:30'));outbox(db,'retry',T('2027-05-01','10:00'));
 assert.equal((await reportUeHealth(db,{scheduled:{results:[{module:'cash-flow',error:'disk full at /home/x'}]},delivery:{attempted:0}},{env:env(url,ue.tokens.alphaInstall),now:()=>T('2027-05-01','11:31')})).sent,true);
 h=await health(url,ue.tokens.alphaManager);i=dim(h,'application').installations.find(x=>x.id==='gf-alpha-node');
 assert.equal(i.state,'DEGRADED');
 assert.match(i.components[0].detail,/1 event\(s\) could not be delivered/);assert.match(i.components[1].detail,/1 of 1 scheduled job\(s\) failed/);
 assert.doesNotMatch(JSON.stringify(h),/disk full|\/home\/x/,'error text never leaves the installation');
 // A report older than the stored one is ignored.
 const late=await reportUeHealth(db,{scheduled:{results:[]},delivery:{}},{env:env(url,ue.tokens.alphaInstall),now:()=>T('2027-05-01','11:00')});
 assert.equal(late.sent,true);
 assert.equal(dim(await health(url,ue.tokens.alphaManager),'application').installations.find(x=>x.id==='gf-alpha-node').reportedAt,T('2027-05-01','11:31'));
 // UE service: a job that waits past 15 minutes shows the worker may be stopped. Resources reflect each connection's last check.
 await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.configure',key:'route-h',input:{email:['owner@alpha.test'],enabled:true,expected:0}});
 const id2=randomUUID(),rec2=randomUUID();
 await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:id2,input:{eventId:id2,eventType:'care.finding.opened',schemaVersion:1,businessId:'alpha',installationId:'gf-alpha-node',source:{application:'growthfinal',moduleId:'cash-flow',runtime:'node'},entity:{type:'care-finding',id:rec2+':cash_reserve'},occurredAt:T('2027-05-01','11:31'),correlationId:id2,classification:'internal',payload:{recordId:rec2,rule:'cash_reserve',reason:'r',openedAt:T('2027-05-01','11:31')}}});
 assert.equal(dim(await health(url,ue.tokens.alphaManager),'ue-service').components[2].state,'HEALTHY');
 ue.clock.now+=16*60_000;
 const svc=dim(await health(url,ue.tokens.alphaManager),'ue-service');
 assert.equal(svc.state,'DEGRADED');assert.match(svc.components[2].detail,/worker may be stopped/);
 // Synthetic connection records (no real database): one verified now, one failed, one verified two days ago, one untested.
 const ops=(await ue.engine.security.issue({tenant:'growthfinal',actor:'operator',grant:{actions:['connection.create'],businesses:['alpha']},expiresAt:ue.clock.now+86_400_000})).token;
 for(const [cid,status,testedAt,health] of [['pg-main','verified',ue.clock.now,{healthy:true}],['pg-old','verified',ue.clock.now-2*86_400_000,{healthy:true}],['r2-assets','failed',ue.clock.now,{healthy:false,reason:'tls_failed'}],['pg-new','untested',null,undefined]])
  await ue.engine.execute(ops,'connection.create','alpha','conn-'+cid,{cid},async()=>({changes:[{type:'connection',id:cid,expected:0,data:{provider:cid.startsWith('r2')?'r2':'postgresql',ownership:'customer',status,testedAt,...(health?{health}:{})}}],result:{}}));
 const res=dim(await health(url,ue.tokens.alphaManager),'resources');
 assert.deepEqual(Object.fromEntries(res.resources.map(r=>[r.id,r.state])),{'pg-main':'HEALTHY','pg-new':'UNKNOWN','pg-old':'STALE','r2-assets':'UNAVAILABLE'});
 assert.equal(res.state,'UNAVAILABLE');assert.equal(res.resources.find(r=>r.id==='r2-assets').reason,'tls_failed');
 assert.deepEqual(Object.keys(res.resources[0]).sort(),['checkedMs','id','ownership','provider','state'],'no configuration or secret reference is shown');
});

test('Node and PHP send the same snapshot, and a generated PHP client reports from its cron script',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ue-health-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'client.db'),db=clientDb(file);
 db.prepare("INSERT INTO growth_care_checks VALUES('local','cash-flow','r1','a','fail','x',?),('local','invoices','r2','b','pass','y',?)").run(T('2027-05-01','09:00'),T('2027-05-01','09:30'));
 db.prepare("INSERT INTO growth_care_findings VALUES('local','cash-flow','r1','a','open'),('local','cash-flow','r3','a','closed')").run();
 outbox(db,'pending',T('2027-05-01','09:40'));outbox(db,'retry',T('2027-05-01','09:20'));outbox(db,'dead',T('2027-05-01','08:00'));
 const input={scheduled:{results:[{module:'cash-flow',result:{}},{module:'crm',skipped:'off'},{module:'invoices',error:'boom'}]},delivery:{error:'UE down'}};
 const calls=[],fetcher=async(u,init)=>{calls.push({url:u,auth:init.headers.authorization,body:JSON.parse(init.body)});return {status:200,json:async()=>({})};};
 const e=env('https://ue.example.test','ue1.dGVzdA.0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG','gf-alpha');
 const node=await reportUeHealth(db,input,{env:e,fetcher,now:()=>T('2027-05-01')});db.close();
 const r=spawnSync('php',['tests/helpers/php-ue-health.php'],{input:JSON.stringify({env:e,db:file,...input,now:T('2027-05-01')}),encoding:'utf8'});
 assert.equal(r.status,0,r.stderr+r.stdout);const php=JSON.parse(r.stdout);
 assert.equal(node.sent,true);assert.equal(php.result.sent,true);
 const strip=c=>{const {eventId,correlationId,source,...rest}=c.body.input;return {url:c.url,auth:c.auth,key:typeof c.body.key,operation:c.body.operation,business:c.body.business,source:{...source,runtime:'*'},...rest};};
 assert.deepEqual(strip(php.calls[0]),strip(calls[0]));
 assert.equal(calls[0].body.input.source.runtime,'node');assert.equal(php.calls[0].body.input.source.runtime,'php');
 assert.deepEqual(calls[0].body.input.payload,{reportedAt:T('2027-05-01'),scheduled:{jobs:3,failed:1,skipped:1},outbox:{pending:1,leased:0,retry:1,dead:1},oldestPendingAt:T('2027-05-01','09:20'),deliveryFailed:true,care:{lastCheckAt:T('2027-05-01','09:30'),modules:2,openFindings:1}});
 assert.equal(calls[0].body.key,calls[0].body.input.eventId);
 // End to end: a generated PHP client in CONNECTED mode sends its report from cron to a live engine.
 const ue=await startUe({now:new Date().toISOString()});t.after(()=>ue.close());const url=await ue.listen();
 const kitEnv=env(url,ue.tokens.alphaInstall,'gf-alpha-php');
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs');
 const k=await servePhpClient(t,['cash-flow'],kitEnv);
 const cron=await promisify(execFile)('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8',env:{...process.env,...kitEnv}}).then(x=>JSON.parse(x.stdout));
 assert.equal(cron.ueHealth.sent,true,JSON.stringify(cron.ueHealth));
 const i=dim(await health(url,ue.tokens.alphaManager),'application').installations.find(x=>x.id==='gf-alpha-php');
 assert.equal(i.runtime,'php');assert.equal(i.components[1].state,'HEALTHY','the cash-flow care check ran');
});
