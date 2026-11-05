// UE alert escalation and webhook. A business routes alerts to an operator-defined webhook target and sets an escalation
// window. A new alert queues the email, a signed webhook and a delayed escalation check in one commit. If nobody
// acknowledges in time, the alert escalates once: the escalation email and an "alert.escalated" webhook go out and are
// recorded. An alert acknowledged in time does not escalate. A failing receiver is retried and then shown as failed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall,startSmtp,startHookReceiver} from '../../helpers/ue-test-server.mjs';
import {alertMailer} from '../../../universal-engine/src/runtime.mjs';
import {NetworkPolicy} from '../../../universal-engine/src/network.mjs';
import {Worker} from '../../../universal-engine/src/care.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,SECRET='s'.repeat(24)+'-webhook-signing-secret';
const finding=(opened)=>{const id=randomUUID(),rec=randomUUID();return {eventId:id,eventType:'care.finding.opened',schemaVersion:1,businessId:'alpha',installationId:'gf-alpha',source:{application:'growthfinal',moduleId:'dispute-casework',runtime:'php'},entity:{type:'care-finding',id:rec+':deadline_near'},occurredAt:opened,correlationId:id,classification:'internal',payload:{recordId:rec,rule:'deadline_near',reason:'response_deadline',openedAt:opened}};};
const drain=async w=>{const out=[];for(let i=0;i<20;i++){const r=await w.once();if(!r)break;out.push(r);}return out;};

test('webhook and escalation: queued together, sent and signed, escalated once when nobody acknowledges, skipped when acknowledged',async t=>{
 const ue=await startUe({webhookTargets:{'ops-relay':{businesses:['alpha'],label:'Operations relay'}}}),smtp=await startSmtp(),hook=await startHookReceiver(),dir=mkdtempSync(join(tmpdir(),'ue-esc-'));
 t.after(async()=>{await ue.close();await smtp.close();await hook.close();rmSync(dir,{recursive:true,force:true});});
 const url=await ue.listen();
 const email=await alertMailer(dir,{host:'127.0.0.1',port:smtp.port,from:'alerts@growthfinal.test',allowPlaintextLoopback:true,consoleUrl:url});
 const webhooks={targets:{'ops-relay':{url:hook.url,secret:SECRET,businesses:['alpha']}},network:new NetworkPolicy({allowHosts:['127.0.0.1'],allowLoopbackForTests:true}),consoleUrl:url};
 const worker=new Worker(ue.store,{tenant:'growthfinal',id:'alert-worker',maxAttempts:3,handlers:{
  'alert.email':job=>ue.bridge.sendEmail(job,ue.tokens.worker,email),'alert.webhook':job=>ue.bridge.sendWebhook(job,ue.tokens.worker,webhooks),'alert.escalate':job=>ue.bridge.escalate(job,ue.tokens.worker)}});
 // The business sees its granted targets only.
 assert.deepEqual((await ueCall(url,ue.tokens.alphaManager,'/v1/alert-route?business=alpha')).body.webhookTargets,[{id:'ops-relay',label:'Operations relay'}]);
 assert.equal((await ueCall(url,ue.tokens.betaManager,'/v1/alert-route?business=beta')).body.webhookTargets,undefined);
 const cfg=await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.configure',key:'route-esc-1',input:{email:['owner@alpha.test'],enabled:true,expected:0,webhook:'ops-relay',escalateAfterMinutes:30,escalationEmail:['director@alpha.test']}});
 assert.equal(cfg.status,200,JSON.stringify(cfg.body));assert.equal(cfg.body.escalateAfterMinutes,30);
 // A new alert: email and webhook now, escalation check in 30 minutes.
 const e1=finding(T('2027-05-01'));const r1=(await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:e1.eventId,input:e1})).body;
 assert.equal((await drain(worker)).length,2,'email and webhook now; the escalation is not due');
 assert.equal(smtp.messages.length,1);assert.equal(hook.calls.length,1);
 const call=hook.calls[0],payload=JSON.parse(call.body);
 assert.equal(call.headers['x-ue-signature'],'sha256='+createHmac('sha256',SECRET).update(call.headers['x-ue-timestamp']+'.').update(call.body).digest('hex'),'the receiver can verify the signature');
 assert.equal(payload.type,'alert.opened');assert.equal(payload.alert,r1.alert);assert.equal(payload.rule,'deadline_near');assert.equal(payload.link,url+'#alerts');assert.doesNotMatch(call.body,/Minor|EUR/);
 let a=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items[0];
 assert.equal(a.delivery.webhook.state,'sent');assert.equal(a.escalation.state,'scheduled');assert.equal(a.escalation.dueMs,Date.parse(T('2027-05-01'))+30*60_000);
 // A second alert that a person acknowledges in time.
 const e2=finding(T('2027-05-01','10:05'));ue.clock.now+=5*60_000;
 const r2=(await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:e2.eventId,input:e2})).body;
 await drain(worker);
 assert.equal((await ueCall(url,ue.tokens.alphaManager,'/v1/command',{business:'alpha',operation:'alert.acknowledge',key:'ack-esc-2',input:{alert:r2.alert}})).body.state,'acknowledged');
 // Thirty-six minutes later: the first escalates once, the second does not.
 ue.clock.now+=31*60_000;
 const ran=await drain(worker);assert.ok(ran.length>=3,JSON.stringify(ran));
 assert.equal(smtp.messages.length,3,'one escalation email added (plus the second alert\'s first email)');
 const esc=smtp.messages.at(-1);assert.match(esc.raw,/Escalated: care alert not acknowledged/);assert.match(esc.to.join(),/director@alpha\.test/);assert.match(esc.raw.replace(/=\r\n/g,''),/after 3[0-9] minutes/);
 assert.equal(hook.calls.filter(c=>JSON.parse(c.body).type==='alert.escalated').length,1);
 const items=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items;
 a=items.find(x=>x.id===r1.alert);assert.equal(a.escalation.state,'escalated');assert.equal(a.escalation.email.state,'sent');assert.equal(a.escalation.webhook.state,'sent');assert.equal(a.state,'open','escalation is not acknowledgement');
 const b=items.find(x=>x.id===r2.alert);assert.equal(b.escalation.state,'not-needed');assert.equal(b.escalation.email,undefined);
 assert.equal((await drain(worker)).length,0,'escalation happens once');
 // A failing receiver is retried and then shown as failed.
 hook.state.status=500;const e3=finding(T('2027-05-01','11:00'));
 const r3=(await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:e3.eventId,input:e3})).body;
 for(let i=0;i<4;i++){await worker.once();ue.clock.now+=60_000;}
 const c=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.find(x=>x.id===r3.alert);
 assert.equal(c.delivery.webhook.jobState.state,'dead');assert.equal(c.delivery.webhook.jobState.attempts,3);
});
