import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MessagingStore,smsSegments} from '../../../client-runtime-adapters/modules/messaging/store.ts';
import {webhook,webhookGet} from '../../../client-runtime-adapters/modules/messaging/api.ts';
import {key,now} from '../../helpers/module-pack.mjs';
import {env,sms,wa,ok,twilioRequest,metaRequest,activeSms} from './helpers.mjs';
const fresh=()=>{const db=new DatabaseSync(':memory:'),s=new MessagingStore(db,'local');s.migrate();return {db,s};};
const ms=Date.parse(now);

test('a channel sends nothing until a live provider test passes with the current settings and the owner activates it',async()=>{
 const {s}=fresh();s.configure('sms',sms,0);
 assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000002',purpose:'service',body:'Hi',requestKey:key()},now),{code:'invalid_state'});
 await s.providerTest('sms','+37060000009',ok(),'recording','owner',now);assert.throws(()=>s.activate('sms',true),/live provider test/);
 await s.providerTest('sms','+37060000009',ok(),'live','owner',now);assert.deepEqual(s.activate('sms',true),{channel:'sms',active:true});
 assert.equal(s.configure('sms',sms,1).active,true,'saving identical settings keeps it active');
 assert.equal(s.configure('sms',{...sms,monthlyCapMinor:2000},2).active,false,'changed settings need a new test');
});

test('service messages send; marketing needs permission; delivery status applies once and never downgrades',async()=>{
 const {s}=fresh();await activeSms(s,now);const send=ok();
 s.enqueue({channel:'sms',phone:'+370 600 00002',purpose:'service',body:'Your table is ready',requestKey:key()},now);
 assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000003',purpose:'marketing',body:'Offer',requestKey:key()},now),{code:'forbidden'});
 s.recordPermission({phone:'+37060000003',channel:'sms',purpose:'marketing',state:'granted',source:'Signup form at the counter',wording:'Yes, text me offers'},'staff',now);
 s.enqueue({channel:'sms',phone:'+37060000003',purpose:'marketing',body:'Winter offer',requestKey:key()},now);
 assert.deepEqual(await s.dispatch(send,now),{sent:2});assert.equal(send.sent[0].to,'+37060000002');
 const delivered=await webhook(twilioRequest({MessageSid:'SM1',MessageStatus:'delivered'}),s,env,ms);assert.equal((await delivered.json()).state,'delivered');
 assert.deepEqual(await (await webhook(twilioRequest({MessageSid:'SM1',MessageStatus:'delivered'}),s,env,ms)).json(),{duplicate:true});
 assert.equal((await (await webhook(twilioRequest({MessageSid:'SM1',MessageStatus:'failed'}),s,env,ms)).json()).applied,false,'delivered is never downgraded');
});

test('STOP suppresses the channel and queued messages; START lifts suppression but marketing needs new permission',async()=>{
 const {s}=fresh();await activeSms(s,now);
 s.recordPermission({phone:'+37060000004',channel:'sms',purpose:'marketing',state:'granted',source:'web',wording:'Yes'},'staff',now);
 const q=s.enqueue({channel:'sms',phone:'+37060000004',purpose:'marketing',body:'Offer',requestKey:key()},now);
 assert.equal((await (await webhook(twilioRequest({MessageSid:'SMin1',From:'+37060000004',Body:' STOP '}),s,env,ms)).json()).suppressed,true);
 assert.equal(s.outbox().find(m=>m.id===q.id).state,'suppressed');
 assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000004',purpose:'service',body:'Receipt',requestKey:key()},now),/opted out/);
 await webhook(twilioRequest({MessageSid:'SMin2',From:'+37060000004',Body:'START'}),s,env,ms);
 assert.ok(s.enqueue({channel:'sms',phone:'+37060000004',purpose:'service',body:'Receipt',requestKey:key()},now).id);
 assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000004',purpose:'marketing',body:'Offer',requestKey:key()},now),/No current marketing permission/);
 assert.deepEqual(s.inboundLog().map(i=>i.body),['START',' STOP ']);
});

test('segments and the monthly cap bound spend; an unknown outcome stays uncertain until staff resolve it',async()=>{
 assert.deepEqual([smsSegments('a'.repeat(160)),smsSegments('a'.repeat(161)),smsSegments('ą'.repeat(70)),smsSegments('ą'.repeat(71))],[1,2,1,2]);
 const {s}=fresh();s.configure('sms',{...sms,unitCostMinor:8,monthlyCapMinor:24},0);await s.providerTest('sms','+37060000009',ok(),'live','owner',now);s.activate('sms',true);
 assert.equal(s.enqueue({channel:'sms',phone:'+37060000005',purpose:'service',body:'a'.repeat(161),requestKey:key()},now).costMinor,16);
 s.enqueue({channel:'sms',phone:'+37060000005',purpose:'service',body:'b',requestKey:key()},now);
 assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000005',purpose:'service',body:'c',requestKey:key()},now),{code:'over_budget'});
 assert.deepEqual(await s.dispatch(async()=>{throw Error('socket hang up');},now),{uncertain:2});
 assert.deepEqual(await s.dispatch(ok(),now),{},'uncertain messages are never retried automatically');
 const u=s.outbox('uncertain')[0];assert.deepEqual(s.resolveUncertain(u.id,'sent','Twilio log shows delivered','owner',now),{state:'sent'});
});

test('WhatsApp needs a template outside the 24-hour window; a signed inbound message opens it; Meta handshake checks the token',async()=>{
 const {s}=fresh();s.configure('whatsapp',wa,0);await s.providerTest('whatsapp','+37060000009',ok(),'live','owner',now);s.activate('whatsapp',true);
 assert.throws(()=>s.enqueue({channel:'whatsapp',phone:'+37060000006',purpose:'service',body:'Hello',requestKey:key()},now),/approved template/);
 assert.throws(()=>s.enqueue({channel:'whatsapp',phone:'+37060000006',purpose:'service',template:'winter_offer',requestKey:key()},now),/approved for marketing/);
 assert.ok(s.enqueue({channel:'whatsapp',phone:'+37060000006',purpose:'service',template:'booking_reminder',requestKey:key()},now).id);
 const r=await webhook(metaRequest({entry:[{changes:[{value:{messages:[{id:'wamid.1',from:'37060000006',text:{body:'Can I move my booking?'}}]}}]}]}),s,env,ms);assert.equal(r.status,200);
 assert.ok(s.enqueue({channel:'whatsapp',phone:'+37060000006',purpose:'service',body:'Yes, which day?',requestKey:key()},now).id,'inside the service window');
 const hs=await webhookGet(new Request('https://client.test/api/messaging/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345'),env);assert.equal(await hs.text(),'12345');
 assert.equal((await webhookGet(new Request('https://client.test/api/messaging/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1'),env)).status,403);
});
