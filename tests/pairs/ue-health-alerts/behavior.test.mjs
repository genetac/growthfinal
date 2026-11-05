// UE health alerts. A health report with problems opens one alert per incident, routed like care alerts (email, signed
// webhook, escalation); later reports with problems add nothing; a healthy report marks it "healthy again" while people
// still acknowledge and resolve it. When reports stop arriving, a scheduled check opens a missing-report alert, which the
// next report closes. Installation times are judged against the report's own time, so client clock skew raises nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall,startSmtp,startHookReceiver} from '../../helpers/ue-test-server.mjs';
import {alertMailer} from '../../../universal-engine/src/runtime.mjs';
import {NetworkPolicy} from '../../../universal-engine/src/network.mjs';
import {Worker} from '../../../universal-engine/src/care.mjs';
import {healthReport as report} from '../../helpers/ue-health-report.mjs';

const START=Date.parse('2027-05-01T10:00:00.000Z'),SECRET='h'.repeat(40);
const at=ms=>new Date(ms).toISOString();
const drain=async w=>{const out=[];for(let i=0;i<30;i++){const r=await w.once();if(!r)break;out.push(r);}return out;};

test('health incidents open one routed alert, close when healthy again, and a missing report raises its own alert',async t=>{
 const ue=await startUe({webhookTargets:{relay:{businesses:['alpha'],label:'Relay'}}}),smtp=await startSmtp(),hook=await startHookReceiver(),dir=mkdtempSync(join(tmpdir(),'ue-ha-'));
 t.after(async()=>{await ue.close();await smtp.close();await hook.close();rmSync(dir,{recursive:true,force:true});});
 const url=await ue.listen(),M=ue.tokens.alphaManager,I=ue.tokens.alphaInstall;
 const email=await alertMailer(dir,{host:'127.0.0.1',port:smtp.port,from:'alerts@growthfinal.test',allowPlaintextLoopback:true,consoleUrl:url});
 const webhooks={targets:{relay:{url:hook.url,secret:SECRET,businesses:['alpha']}},network:new NetworkPolicy({allowHosts:['127.0.0.1'],allowLoopbackForTests:true}),consoleUrl:url};
 const worker=new Worker(ue.store,{tenant:'growthfinal',id:'w',maxAttempts:3,handlers:{'alert.email':j=>ue.bridge.sendEmail(j,ue.tokens.worker,email),'alert.webhook':j=>ue.bridge.sendWebhook(j,ue.tokens.worker,webhooks),'alert.escalate':j=>ue.bridge.escalate(j,ue.tokens.worker),'health.stale':j=>ue.bridge.staleCheck(j,ue.tokens.worker)}});
 assert.equal((await ueCall(url,M,'/v1/command',{business:'alpha',operation:'alert.configure',key:'route',input:{email:['owner@alpha.test'],enabled:true,expected:0,webhook:'relay',escalateAfterMinutes:30,escalationEmail:['director@alpha.test']}})).status,200);
 const alerts=async()=>(await ueCall(url,M,'/v1/alerts?business=alpha')).body.items;
 // A healthy report raises nothing.
 assert.equal((await report(url,I,START)).body.incident,null);
 await drain(worker);assert.equal((await alerts()).length,0);assert.equal(smtp.messages.length,0);
 // Dead letters: one health alert, emailed and posted.
 ue.clock.now+=15*60_000;
 const bad=await report(url,I,ue.clock.now,{outbox:{pending:0,leased:0,retry:0,dead:2}});
 assert.ok(bad.body.alert,JSON.stringify(bad.body));
 await drain(worker);
 let a=(await alerts()).find(x=>x.id===bad.body.alert);
 assert.equal(a.kind,'health');assert.equal(a.module,'installation-health');assert.equal(a.rule,'bridge_delivery');assert.equal(a.recordId,null);
 assert.match(a.reason,/2 event\(s\) could not be delivered/);assert.equal(a.state,'open');assert.equal(a.delivery.email.state,'sent');assert.equal(a.delivery.webhook.state,'sent');
 assert.match(smtp.messages[0].raw.replace(/\r\n /g,' '),/Health alert - gf-alpha - bridge_delivery/);
 const posted=JSON.parse(hook.calls[0].body);assert.equal(posted.type,'alert.opened');assert.equal(posted.module,'installation-health');
 // Still degraded 15 minutes later: no second alert. The view shows the open incident.
 ue.clock.now+=15*60_000;
 assert.equal((await report(url,I,ue.clock.now,{outbox:{pending:0,leased:0,retry:0,dead:2},scheduled:{jobs:1,failed:1,skipped:0}})).body.alert,undefined);
 await drain(worker);assert.equal((await alerts()).length,1);assert.equal(smtp.messages.length,1);
 let view=(await ueCall(url,M,'/v1/health?business=alpha')).body.dimensions.find(d=>d.id==='application').installations[0];
 assert.equal(view.incident.alert,bad.body.alert);
 // Healthy again before the escalation window: the alert stays open for people, marked healthy again.
 ue.clock.now+=10*60_000;
 assert.equal((await report(url,I,ue.clock.now)).body.incident,null);
 a=(await alerts()).find(x=>x.id===bad.body.alert);
 assert.equal(a.state,'open');assert.equal(a.findingState,'closed');assert.match(a.closedReason,/healthy again/);
 view=(await ueCall(url,M,'/v1/health?business=alpha')).body.dimensions.find(d=>d.id==='application').installations[0];assert.equal(view.incident,undefined);
 // Nobody acknowledged it within 30 minutes of opening: it escalates like any alert. Then a person acknowledges and resolves it.
 ue.clock.now+=10*60_000;await drain(worker);
 a=(await alerts()).find(x=>x.id===bad.body.alert);assert.equal(a.escalation.state,'escalated');
 assert.match(smtp.messages.at(-1).raw.replace(/\r\n /g,' '),/Escalated: health alert not acknowledged - gf-alpha - bridge_delivery/);
 assert.equal((await ueCall(url,M,'/v1/command',{business:'alpha',operation:'alert.acknowledge',key:'ack-h',input:{alert:a.id}})).status,200);
 assert.equal((await ueCall(url,M,'/v1/command',{business:'alpha',operation:'alert.resolve',key:'res-h',input:{alert:a.id,note:'Requeued the two events after the credential fix.'}})).body.state,'resolved');
 // Reports stop: 90 minutes after the last one, the scheduled check opens a missing-report alert, once.
 const before=(await alerts()).length,last=ue.clock.now-10*60_000;
 ue.clock.now=last+91*60_000;await drain(worker);
 const stale=(await alerts()).filter(x=>x.rule==='report_stale');
 assert.equal(stale.length,1);assert.equal((await alerts()).length,before+1);
 assert.match(stale[0].reason,new RegExp('No health report since '+at(last).replace(/[.]/g,'\\.')));assert.equal(stale[0].delivery.email.state,'sent');
 assert.equal((await drain(worker)).filter(r=>r.kind==='health.stale').length,0,'no further check is due');
 // The next report closes it.
 const back=await report(url,I,ue.clock.now);assert.equal(back.body.incident,null);
 const closed=(await alerts()).find(x=>x.id===stale[0].id);assert.equal(closed.findingState,'closed');assert.match(closed.closedReason,/new health report arrived/);
 // A newer report before the check is due means the earlier check raises nothing.
 ue.clock.now+=60*60_000;await report(url,I,ue.clock.now);ue.clock.now+=60*60_000;
 const n=(await alerts()).length;await drain(worker);assert.equal((await alerts()).length,n,'the first check found a newer report; the second is not due yet');
});

test('installation times are judged against the report, so client clock skew raises nothing; unknowns raise nothing',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 // The client clock is six months behind the engine, but its own times are consistent: healthy.
 const skewed=START-180*86_400_000;
 assert.equal((await report(url,ue.tokens.alphaInstall,skewed)).body.incident,null);
 // Nothing scheduled ran and no care check exists yet: UNKNOWN, which is not an incident.
 assert.equal((await report(url,ue.tokens.alphaInstall,START,{scheduled:{jobs:0,failed:0,skipped:0},care:{lastCheckAt:null,modules:0,openFindings:0}},'gf-new')).body.incident,null);
 // Care checks that last ran three days before the report are a STALE component and open an incident.
 const old=await report(url,ue.tokens.alphaInstall,START+60_000,{care:{lastCheckAt:at(START-3*86_400_000),modules:2,openFindings:0}},'gf-quiet');
 assert.ok(old.body.alert);
 const a=(await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items;
 assert.equal(a.length,1);assert.equal(a[0].rule,'care_checks');assert.equal(a[0].installationId,'gf-quiet');
});
