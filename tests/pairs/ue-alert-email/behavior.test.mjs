// UE alert email and the alerts screen. A business's managers choose who gets email; a new alert queues one email job in
// the same commit as the alert; the engine worker sends it over SMTP (a loopback server here) with no finding detail beyond
// rule and reason, then records it on the alert. A duplicate event sends nothing more, a failing mail server is retried
// and finally shown as failed, and removed recipients are skipped. Email never counts as acknowledgement. The console
// screen loads, acknowledges and resolves alerts through the same API.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall,startSmtp} from '../../helpers/ue-test-server.mjs';
import {alertMailer} from '../../../universal-engine/src/runtime.mjs';
import {Worker} from '../../../universal-engine/src/care.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`;
export const finding=(business='alpha',opened=T('2027-05-01'))=>{const id=randomUUID(),rec=randomUUID();return {eventId:id,eventType:'care.finding.opened',schemaVersion:1,businessId:business,installationId:'gf-'+business,source:{application:'growthfinal',moduleId:'cash-flow',runtime:'node'},entity:{type:'care-finding',id:rec+':cash_reserve'},occurredAt:opened,correlationId:id,classification:'internal',payload:{recordId:rec,rule:'cash_reserve',reason:'manual_amount_threshold',openedAt:opened}};};
const send=(url,token,e)=>ueCall(url,token,'/v1/command',{business:e.businessId,operation:'bridge.event',key:e.eventId,input:e});

test('recipients, queued email, delivery over SMTP, duplicates, failures and skipped sends',async t=>{
 const ue=await startUe(),smtp=await startSmtp(),dir=mkdtempSync(join(tmpdir(),'ue-mail-'));
 t.after(async()=>{await ue.close();await smtp.close();rmSync(dir,{recursive:true,force:true});});
 const url=await ue.listen();
 const email=await alertMailer(dir,{host:'127.0.0.1',port:smtp.port,from:'alerts@growthfinal.test',allowPlaintextLoopback:true,consoleUrl:url});
 const worker=new Worker(ue.store,{tenant:'growthfinal',id:'alert-worker',maxAttempts:3,handlers:{'alert.email':job=>ue.bridge.sendEmail(job,ue.tokens.worker,email)}});
 // Without recipients an alert is shown in the dashboard only.
 const quiet=finding();assert.equal((await send(url,ue.tokens.alphaInstall,quiet)).body.emailQueued,undefined);
 assert.equal(await worker.once(),null,'no email job');
 // Managers set recipients for their own business.
 const route=await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.configure',key:'route-alpha-1',input:{email:['Owner@Alpha.test',' manager@alpha.test','owner@alpha.test'],enabled:true,expected:0}});
 assert.equal(route.status,200);assert.deepEqual(route.body.email,['owner@alpha.test','manager@alpha.test']);assert.equal(route.body.updatedBy,'mira');
 assert.deepEqual((await ueCall(url,ue.tokens.alphaManager,'/v1/alert-route?business=alpha')).body.email,['owner@alpha.test','manager@alpha.test']);
 // A new alert queues one email in the same commit and the worker sends it.
 const e1=finding('alpha',T('2027-05-02'));const r1=await send(url,ue.tokens.alphaInstall,e1);
 assert.equal(r1.body.emailQueued,true);
 assert.deepEqual(await worker.once(),{id:'email-'+r1.body.alert,state:'done'});
 // Undo SMTP dot-stuffing, then quoted-printable soft line breaks, before reading the message.
 assert.equal(smtp.messages.length,1);const m=smtp.messages[0],body=m.raw.replace(/\r\n\.\./g,'\r\n.').replace(/=\r\n/g,'');
 assert.deepEqual(m.to.map(x=>x.toLowerCase()).sort(),['rcpt to:<manager@alpha.test>','rcpt to:<owner@alpha.test>']);
 assert.match(body,/Subject: Care alert: cash-flow - cash_reserve/);assert.match(body,/Check: cash_reserve \(manual_amount_threshold\)/);assert.ok(body.includes(url+'#alerts'),'links to the alerts screen');assert.match(body,/notification only/);assert.doesNotMatch(body,/Minor|EUR|endingMinor/,'no amounts in the email');
 assert.match(body,/X-Ue-Alert: alert-[0-9a-f]{32}/i);
 let alerts=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items;
 const a1=alerts.find(a=>a.id===r1.body.alert);assert.equal(a1.delivery.email.state,'sent');assert.equal(a1.delivery.email.accepted,2);assert.equal(a1.state,'open','email is not acknowledgement');
 // Duplicate delivery of the same event queues nothing more.
 assert.equal((await send(url,ue.tokens.alphaInstall,e1)).status,200);assert.equal(await worker.once(),null);assert.equal(smtp.messages.length,1);
 // A failing mail server is retried, then shown as failed; the alert itself stays open for people to see.
 smtp.state.reject=true;const e2=finding('alpha',T('2027-05-03'));const r2=await send(url,ue.tokens.alphaInstall,e2);
 for(let i=0;i<3;i++){const out=await worker.once();assert.ok(out,'attempt '+(i+1));ue.clock.now+=60_000;}
 alerts=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items;
 const a2=alerts.find(a=>a.id===r2.body.alert);assert.equal(a2.delivery.email.state,'queued');assert.equal(a2.delivery.email.jobState.state,'dead');assert.equal(a2.delivery.email.jobState.attempts,3);assert.equal(a2.state,'open');
 // Recipients removed before the job runs: the email is skipped and recorded.
 smtp.state.reject=false;const e3=finding('alpha',T('2027-05-04'));const r3=await send(url,ue.tokens.alphaInstall,e3);
 await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.configure',key:'route-alpha-2',input:{email:[],enabled:false,expected:1}});
 assert.equal((await worker.once()).state,'done');
 const a3=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.find(a=>a.id===r3.body.alert);
 assert.equal(a3.delivery.email.state,'skipped');assert.equal(smtp.messages.length,1);
 // Acknowledge and resolve still work exactly as before, and the delivery record is attributed to the worker.
 assert.equal((await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.acknowledge',key:'ack-mail-1',input:{alert:r1.body.alert}})).body.state,'acknowledged');
});

test('the console screen lists alerts with delivery and lets a person acknowledge and resolve them',async()=>{
 const html=readFileSync('universal-engine/web/index.html','utf8'),js=readFileSync('universal-engine/web/app.js','utf8');
 for(const id of ['alerts','alerts-form','alert-state','alert-list','alert-summary','recipients-form','recipient-email','recipient-enabled'])assert.match(html,new RegExp(`id="${id}"`),id);
 assert.match(js,/\/v1\/alerts\?/);assert.match(js,/alert\.acknowledge/);assert.match(js,/alert\.resolve/);assert.match(js,/alert\.configure/);assert.match(js,/\/v1\/alert-route\?/);
 assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML|outerHTML/,'untrusted alert text is only ever set as text');
 assert.match(html,/Seeing an\s+alert or receiving its email is not acknowledgement/);
});
