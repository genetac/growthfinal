// UE credential expiry reminders. Registering or rotating an installation token schedules a reminder 14 days before it
// expires and a check at expiry. If the token is still current then, a credential alert opens and is routed like any alert
// (email, escalation). Rotating or revoking marks open reminder alerts closed, and checks for replaced tokens do nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall,startSmtp} from '../../helpers/ue-test-server.mjs';
import {alertMailer} from '../../../universal-engine/src/runtime.mjs';
import {Worker} from '../../../universal-engine/src/care.mjs';

const DAY=86_400_000;
const drain=async w=>{const out=[];for(let i=0;i<40;i++){const r=await w.once();if(!r)break;out.push(r);}return out;};

test('reminders open routed credential alerts for current tokens and settle on rotation or revocation',async t=>{
 const ue=await startUe(),smtp=await startSmtp(),dir=mkdtempSync(join(tmpdir(),'ue-exp-'));
 t.after(async()=>{await ue.close();await smtp.close();rmSync(dir,{recursive:true,force:true});});
 const url=await ue.listen(),start=ue.clock.now;
 // Staff tokens in the shared helper last 30 days; this test spans months, so it issues long-lived ones as it goes.
 const staff=async(actions)=>(await ue.engine.security.issue({tenant:'growthfinal',actor:'ada',grant:{actions,businesses:['alpha']},expiresAt:ue.clock.now+89*DAY})).token;
 let A=await staff(['data.read','installation.*','alert.*']),W=await staff(['alert.delivery']);
 const renew=async()=>{A=await staff(['data.read','installation.*','alert.*']);W=await staff(['alert.delivery']);};
 const worker=new Worker(ue.store,{tenant:'growthfinal',id:'w',maxAttempts:3,handlers:{
  'alert.email':j=>ue.bridge.sendEmail(j,W,email),'alert.escalate':j=>ue.bridge.escalate(j,W),'installation.expiry':j=>ue.bridge.credentialCheck(j,W)}});
 const email=await alertMailer(dir,{host:'127.0.0.1',port:smtp.port,from:'alerts@growthfinal.test',allowPlaintextLoopback:true,consoleUrl:url});
 const cmd=(operation,input,key)=>ueCall(url,A,'/v1/command',{business:'alpha',operation,key,input});
 const alerts=async()=>(await ueCall(url,A,'/v1/alerts?business=alpha')).body.items;
 assert.equal((await cmd('alert.configure',{email:['owner@alpha.test'],enabled:true,expected:0},'route')).status,200);
 // Register a 60-day token: nothing is due for 46 days.
 const reg=await cmd('installation.register',{installation:'gf-shop',label:'Main shop site',runtime:'php',days:60},'reg');
 assert.equal(reg.status,200);
 await drain(worker);assert.equal((await alerts()).length,0);
 ue.clock.now=start+45*DAY;await renew();await drain(worker);assert.equal((await alerts()).length,0,'not yet');
 // Day 46: the reminder opens a credential alert and emails the owners.
 ue.clock.now=start+46*DAY+1000;
 await drain(worker);
 let items=await alerts();assert.equal(items.length,1);
 const remind=items[0];
 assert.equal(remind.kind,'credential');assert.equal(remind.module,'installation-credential');assert.equal(remind.rule,'token_expiring');
 assert.match(remind.reason,new RegExp('The token of Main shop site expires at '+new Date(reg.body.expiresMs).toISOString().replace(/[.]/g,'\\.')));
 assert.equal(remind.delivery.email.state,'sent');
 assert.match(smtp.messages[0].raw.replace(/\r\n /g,' '),/Credential alert - gf-shop - token_expiring/);
 assert.equal((await drain(worker)).length,0,'one reminder');
 // Not rotated by expiry: a second, separate alert.
 ue.clock.now=reg.body.expiresMs+1000;await drain(worker);
 items=await alerts();assert.equal(items.length,2);
 const expired=items.find(x=>x.rule==='token_expired');assert.match(expired.reason,/can no longer send events/);
 // Rotation settles both: closed with a reason, still open for people to acknowledge.
 const rot=await cmd('installation.rotate',{installation:'gf-shop',days:30},'rot');assert.equal(rot.status,200);
 items=await alerts();
 for(const a of items){assert.equal(a.state,'open');assert.equal(a.findingState,'closed');assert.equal(a.closedReason,'the token was rotated');}
 // The new token gets its own reminder (16 days after rotation for a 30-day token).
 ue.clock.now+=15*DAY;await drain(worker);assert.equal((await alerts()).length,2);
 ue.clock.now+=DAY+1000;await drain(worker);
 items=await alerts();assert.equal(items.length,3);assert.equal(items.filter(a=>a.findingState==='open').length,1);
 // Revocation settles that one.
 assert.equal((await cmd('installation.revoke',{installation:'gf-shop',reason:'Retired.'},'rev')).status,200);
 items=await alerts();assert.ok(items.every(a=>a.findingState==='closed'));
 assert.equal(items.filter(a=>a.closedReason==='the installation was revoked').length,1);
 // Its expiry check later does nothing.
 ue.clock.now+=20*DAY;await renew();
 await drain(worker);assert.equal((await alerts()).length,3);
});

test('a token rotated before its reminder raises nothing; a short-lived token is reminded at once',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen(),start=ue.clock.now;
 const worker=new Worker(ue.store,{tenant:'growthfinal',id:'w',handlers:{'installation.expiry':j=>ue.bridge.credentialCheck(j,ue.tokens.worker)}});
 const cmd=(operation,input,key)=>ueCall(url,ue.tokens.alphaAdmin,'/v1/command',{business:'alpha',operation,key,input});
 const count=async()=>(await ue.store.read('growthfinal',"SELECT count(*) n FROM ue_entities WHERE tenant=? AND type='ue-alert'",['growthfinal'])).n;
 await cmd('installation.register',{installation:'gf-a',label:'A',runtime:'node',days:20},'reg-a');
 ue.clock.now=start+2*DAY;await cmd('installation.rotate',{installation:'gf-a',days:90},'rot-a');
 ue.clock.now=start+21*DAY;
 const ran=await drain(worker);
 assert.equal(ran.length,2,'both checks for the replaced token ran');assert.equal(Number(await count()),0,'and raised nothing');
 // A 5-day token is already within the reminder window.
 await cmd('installation.register',{installation:'gf-b',label:'B',runtime:'php',days:5},'reg-b');
 await drain(worker);assert.equal(Number(await count()),1);
});
