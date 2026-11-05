// UE Bridge v0.1 (contracts/ue-bridge-v1.json): a Growthfinal installation keeps working on its own SQLite database and,
// when CONNECTED, delivers care findings to a live Universal Engine server through the outbox; the engine keeps one
// alert per finding, a person acknowledges and separately resolves it, an engine outage only delays delivery, duplicate
// delivery has no second effect, and two businesses stay isolated. The PHP twin queues the same events, and a generated
// PHP client's cron script delivers them over real HTTP.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {readdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {CashFlowStore} from '../../../client-runtime-adapters/modules/cash-flow/store.ts';
import {deliverUeOutbox,ueOutboxStatus} from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import {codec} from '../../../universal-engine/src/core.mjs';
import {SQLiteDriver,Store} from '../../../universal-engine/src/store.mjs';
import {Engine} from '../../../universal-engine/src/engine.mjs';
import {Bridge} from '../../../universal-engine/src/bridge.mjs';
import {createService} from '../../../universal-engine/src/http.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`;
/** A live UE HTTP server on loopback with one Growthfinal tenant and tokens scoped to two businesses. */
export async function startUe(){
 const clock={now:Date.parse(T('2027-05-01'))},store=new Store(new SQLiteDriver(),codec(randomBytes(32)),{clock:()=>clock.now});
 await store.initialize();await store.bootstrap('growthfinal','Growthfinal clients');
 const engine=new Engine(store),bridge=new Bridge(engine),issue=(actor,actions,businesses)=>engine.security.issue({tenant:'growthfinal',actor,grant:{actions,businesses},expiresAt:clock.now+30*86_400_000}).then(r=>r.token);
 const tokens={alphaInstall:await issue('install-alpha',['bridge.event'],['alpha']),betaInstall:await issue('install-beta',['bridge.event'],['beta']),
  alphaManager:await issue('mira',['data.read','alert.*'],['alpha']),betaManager:await issue('ben',['data.read','alert.*'],['beta'])};
 let server=null;
 const listen=async()=>{server=createService({engine,bridge});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;};
 const stop=async()=>{if(server){await new Promise(r=>server.close(r));server=null;}};
 return {clock,engine,bridge,tokens,listen,stop,close:async()=>{await stop();await store.close();}};
}
const call=async(url,token,path,body)=>{const r=await fetch(url+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};};
const connected=(url,token,business,installation)=>({GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:url,GROWTH_UE_TOKEN:token,GROWTH_UE_BUSINESS:business,GROWTH_UE_INSTALLATION:installation});
const withEnv=(env,fn)=>{const keys=['GROWTH_UE_MODE','GROWTH_UE_URL','GROWTH_UE_TOKEN','GROWTH_UE_BUSINESS','GROWTH_UE_INSTALLATION'],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 for(const k of keys){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}try{return fn();}finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}};
// The engine runs in this process, so the PHP cron must run asynchronously (a blocking call would starve the server).
const cronRun=(dir,env)=>promisify(execFile)('php',[join(dir,'almachaab-app','growth-schedule.php')],{cwd:join(dir,'almachaab-app'),encoding:'utf8',env:{...process.env,...env}}).then(r=>JSON.parse(r.stdout));
const breach=(store,name,now,opening=100000)=>store.createScenario({name,currency:'EUR',openingMinor:opening,asOf:'2027-05-01',horizon:'2027-05-31',minimumReserveMinor:200000},'ann',now);

test('local first, connected delivery, alert acknowledgement and resolution, outage recovery, duplicates and two-business isolation',async t=>{
 const ue=await startUe();t.after(()=>ue.close());let url=await ue.listen();
 const alphaDb=new DatabaseSync(':memory:'),betaDb=new DatabaseSync(':memory:'),alpha=new CashFlowStore(alphaDb,'local'),beta=new CashFlowStore(betaDb,'local');alpha.migrate();beta.migrate();
 const alphaEnv=()=>connected(url,ue.tokens.alphaInstall,'alpha','gf-alpha'),betaEnv=()=>connected(url,ue.tokens.betaInstall,'beta','gf-beta');
 // 1. LOCAL: care works and nothing is queued.
 breach(alpha,'Local only',T('2027-05-01'));
 assert.equal(withEnv({},()=>alpha.careCheck('scheduler',T('2027-05-02'))).opened,1);
 assert.equal(ueOutboxStatus(alphaDb).outbox.pending,0,'LOCAL mode queues nothing');
 // 2. CONNECTED: the finding and its outbox event commit together; UE is not needed for that.
 const s2=breach(alpha,'May plan',T('2027-05-02'));
 assert.equal(withEnv(alphaEnv(),()=>alpha.careCheck('scheduler',T('2027-05-03'))).opened,1);
 assert.equal(ueOutboxStatus(alphaDb).outbox.pending,1);
 let sends=0;const counting=(u,i)=>{sends++;return fetch(u,i);};
 const due=()=>T('2027-05-03','10:01');
 const [r1,r2]=await Promise.all([deliverUeOutbox(alphaDb,{env:alphaEnv(),fetcher:counting,now:due}),deliverUeOutbox(alphaDb,{env:alphaEnv(),fetcher:counting,now:due})]);
 assert.equal(r1.acknowledged+r2.acknowledged,1);assert.equal(sends,1,'the lease stops a second sender');
 // 3. One alert, delivered to the business owners' dashboard, then acknowledged and resolved separately.
 let list=await call(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha');
 assert.equal(list.status,200);assert.equal(list.body.items.length,1);
 const alert=list.body.items[0];assert.equal(alert.state,'open');assert.equal(alert.module,'cash-flow');assert.equal(alert.rule,'cash_reserve');assert.equal(alert.recordId,s2.id);assert.equal(alert.delivery.channel,'dashboard');
 assert.equal((await call(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.resolve',key:'resolve-too-early',input:{alert:alert.id,note:'x'}})).status,409,'acknowledge before resolving');
 const ack=await call(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.acknowledge',key:'ack-alpha-1',input:{alert:alert.id,note:'Looking at the oven purchase'}});
 assert.equal(ack.status,200);assert.equal(ack.body.by,'mira');
 // 4. Outage: local work continues, delivery waits and then recovers with the same event ID.
 await ue.stop();
 breach(alpha,'June plan',T('2027-05-03'));
 assert.equal(withEnv(alphaEnv(),()=>alpha.careCheck('scheduler',T('2027-05-04'))).opened,1,'local care continues while UE is down');
 const down=await deliverUeOutbox(alphaDb,{env:alphaEnv(),now:()=>T('2027-05-04','10:05')});
 assert.equal(down.retry,1);assert.equal(ueOutboxStatus(alphaDb).outbox.retry,1);
 assert.equal((await deliverUeOutbox(alphaDb,{env:alphaEnv(),now:()=>T('2027-05-04','10:05')})).attempted,0,'backoff holds the retry');
 url=await ue.listen();
 const back=await deliverUeOutbox(alphaDb,{env:alphaEnv(),now:()=>T('2027-05-04','10:10')});
 assert.equal(back.acknowledged,1);assert.equal((await call(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.length,2);
 // 5. Duplicate delivery of the same event has no second effect.
 const row=alphaDb.prepare("SELECT event_id,envelope_json FROM growth_ue_outbox WHERE status='acknowledged' ORDER BY created_at LIMIT 1").get();
 const replay=await call(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:row.event_id,input:JSON.parse(row.envelope_json)});
 assert.equal(replay.status,200);assert.equal(replay.body.created,true,'the first result is returned again');assert.equal((await call(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.length,2);
 // 6. The finding closes locally; the alert records it and the person resolves it.
 const flows=alpha.detail(s2.id,T('2027-05-05'));void flows;
 alpha.saveFlow(s2.id,{label:'Deposit',economicEventId:'dep-1',date:'2027-05-10',direction:'in',kind:'committed',quality:'fresh',amountMinor:150000},0,'ann',T('2027-05-05'));
 assert.equal(withEnv(alphaEnv(),()=>alpha.careCheck('scheduler',T('2027-05-06'))).closed,1);
 assert.equal((await deliverUeOutbox(alphaDb,{env:alphaEnv(),now:()=>T('2027-05-06','10:01')})).acknowledged,1);
 const closed=(await call(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.find(a=>a.id===alert.id);
 assert.equal(closed.findingState,'closed');assert.equal(closed.state,'acknowledged','a passing check does not resolve the alert for the person');
 const resolved=await call(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.resolve',key:'resolve-alpha-1',input:{alert:alert.id,note:'Deposit confirmed by the bank'}});
 assert.equal(resolved.body.state,'resolved');assert.equal(resolved.body.findingState,'closed');
 // 7. Two businesses: each installation and manager only reaches its own business.
 breach(beta,'Beta plan',T('2027-05-02'));withEnv(betaEnv(),()=>beta.careCheck('scheduler',T('2027-05-03')));
 assert.equal((await deliverUeOutbox(betaDb,{env:betaEnv(),now:()=>T('2027-05-03','10:01')})).acknowledged,1);
 assert.equal((await call(url,ue.tokens.betaManager,'/v1/alerts?business=beta')).body.items.length,1);
 assert.equal((await call(url,ue.tokens.betaManager,'/v1/alerts?business=alpha')).status,403,'Beta cannot read Alpha alerts');
 assert.equal((await call(url,ue.tokens.betaManager,'/v1/command',{business:'alpha',operation:'alert.acknowledge',key:'ack-cross-1',input:{alert:alert.id}})).status,403);
 const spoof=JSON.parse(row.envelope_json);spoof.eventId='00000000-0000-4000-8000-000000000001';
 assert.equal((await call(url,ue.tokens.betaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:spoof.eventId,input:spoof})).status,403,'a Beta installation cannot write Alpha events');
 // 8. UE_MANAGED is refused; the local database stays authoritative and nothing is sent.
 const managed=await deliverUeOutbox(alphaDb,{env:{...alphaEnv(),GROWTH_UE_MODE:'UE_MANAGED'}});
 assert.equal(managed.mode,'LOCAL');assert.match(managed.problem,/accepted migration/);assert.equal(managed.attempted,0);
});

test('the PHP twin queues the same events as Node, in the same transaction as the finding',async()=>{
 const env={GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:'https://ue.example.test',GROWTH_UE_TOKEN:'ue1.dGVzdA.0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:'gf-alpha'};
 const S=(now,body)=>({as:'staff',actor:'ann',now,body});
 const steps=[S(T('2027-05-01'),{action:'create-scenario',scenario:{name:'P',currency:'EUR',openingMinor:100000,asOf:'2027-05-01',horizon:'2027-05-31',minimumReserveMinor:200000}}),
  S(T('2027-05-02'),{action:'care-check'}),
  S(T('2027-05-02'),{action:'save-flow',scenarioId:'$0.id',flow:{label:'Deposit',economicEventId:'d',date:'2027-05-10',direction:'in',kind:'committed',quality:'fresh',amountMinor:150000},revision:0}),
  S(T('2027-05-03'),{action:'care-check'})];
 const sql=["SELECT event_type,schema_version,business_id,installation_id,status,attempts,json_extract(envelope_json,'$.source.moduleId') module,json_extract(envelope_json,'$.payload.rule') rule,json_extract(envelope_json,'$.payload.recordId') record,json_extract(envelope_json,'$.classification') class,json_extract(envelope_json,'$.entity.type') entity FROM growth_ue_outbox ORDER BY created_at"];
 const {node,php}=await parity('cash-flow',steps,sql,{env});
 assert.equal(firstDifference(node,php),null,JSON.stringify(firstDifference(node,php))?.slice(0,1500));
 const rows=node[steps.length].sql;
 assert.deepEqual(rows.map(r=>[r.event_type,r.status,r.rule,r.module,r.business_id,r.entity]),[['care.finding.opened','pending','cash_reserve','cash-flow','alpha','care-finding'],['care.finding.closed','pending','cash_reserve','cash-flow','alpha','care-finding']]);
 const local=await parity('cash-flow',steps,['SELECT count(*) n FROM growth_ue_outbox'],{});
 assert.equal(firstDifference(local.node,local.php),null);assert.equal(local.node[steps.length].sql[0].n,0,'LOCAL queues nothing on either runtime');
});

test('a generated PHP client in CONNECTED mode delivers its care finding to a live engine from its cron script',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 const env={GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:url,GROWTH_UE_TOKEN:ue.tokens.alphaInstall,GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:'gf-alpha-php'};
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs');
 const k=await servePhpClient(t,['cash-flow'],env),day=n=>new Date(Date.now()+n*86_400_000).toISOString().slice(0,10);
 const s=await k.call('/api/admin/cash-flow',{method:'POST',body:{action:'create-scenario',scenario:{name:'Kit',currency:'EUR',openingMinor:1000,asOf:day(-1),horizon:day(20),minimumReserveMinor:5000}}});
 assert.equal(s.status,200,JSON.stringify(s.body));
 const cron=await cronRun(k.dir,env);
 assert.deepEqual(cron.results.find(r=>r.module==='cash-flow').result,{checked:1,opened:1,closed:0,open:1});
 const lastError=()=>{const f=readdirSync(k.dir,{recursive:true}).find(n=>String(n).endsWith('engagement.db'));const d=new DatabaseSync(join(k.dir,String(f)),{readOnly:true});try{return JSON.stringify(d.prepare('SELECT status,last_error FROM growth_ue_outbox').all());}finally{d.close();}};
 assert.equal(cron.ue.mode,'CONNECTED');assert.equal(cron.ue.acknowledged,1,JSON.stringify(cron.ue)+' '+lastError());
 const alerts=await call(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha');
 assert.equal(alerts.body.items.length,1);assert.equal(alerts.body.items[0].runtime,'php');assert.equal(alerts.body.items[0].installationId,'gf-alpha-php');
 const again=await cronRun(k.dir,env);
 assert.equal(again.ue.attempted,0,'nothing is sent twice');
});
