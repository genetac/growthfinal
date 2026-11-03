import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {MessagingStore} from '../../../client-runtime-adapters/modules/messaging/store.ts';
import {api,webhook,providerSend} from '../../../client-runtime-adapters/modules/messaging/api.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';
import {env,sms,ok,twilioRequest,metaRequest,activeSms} from './helpers.mjs';
const ms=Date.parse(now);

test('forged callbacks, bad numbers, missing consent wording, withdrawn consent at send time and edits are refused',async()=>{
 const db=new DatabaseSync(':memory:'),s=new MessagingStore(db,'local');s.migrate();await activeSms(s,now);
 assert.equal((await webhook(twilioRequest({MessageSid:'SMx',From:'+37060000007',Body:'STOP'},'wrong-token'),s,env,ms)).status,403);
 assert.equal((await webhook(metaRequest({entry:[]},'wrong'),s,env,ms)).status,403);
 assert.equal((await webhook(new Request('https://client.test/api/messaging/webhook?provider=other',{method:'POST',body:'x'}),s,env,ms)).status,400);
 assert.equal(db.prepare('SELECT count(*) n FROM msg_inbound').get().n,0,'nothing from a forged callback is stored');
 for(const phone of ['060000000','+0123','not a number'])assert.throws(()=>s.enqueue({channel:'sms',phone,purpose:'service',body:'x',requestKey:key()},now),{code:'invalid_recipient'});
 assert.throws(()=>s.recordPermission({phone:'+37060000007',channel:'sms',purpose:'marketing',state:'granted',source:'web'},'staff',now),{code:'invalid_permission'},'marketing permission needs the agreed wording');
 s.recordPermission({phone:'+37060000007',channel:'sms',purpose:'marketing',state:'granted',source:'web',wording:'Yes'},'staff',now);
 s.enqueue({channel:'sms',phone:'+37060000007',purpose:'marketing',body:'Offer',requestKey:key()},now);
 s.recordPermission({phone:'+37060000007',channel:'sms',purpose:'marketing',state:'withdrawn',source:'Phone call'},'staff',now);
 const send=ok();assert.deepEqual(await s.dispatch(send,now),{suppressed:1},'consent is re-checked at send time');assert.equal(send.sent.length,0);
 s.activate('sms',false);assert.throws(()=>s.enqueue({channel:'sms',phone:'+37060000008',purpose:'service',body:'x',requestKey:key()},now),{code:'invalid_state'});
 await webhook(twilioRequest({MessageSid:'SMy',MessageStatus:'sent'}),s,env,ms);
 for(const sql of ['UPDATE msg_permissions SET state=\'granted\'','DELETE FROM msg_tests','DELETE FROM msg_events'])assert.throws(()=>db.exec(sql),/append_only/,sql);
 const other=new MessagingStore(db,'b');other.migrate();assert.deepEqual(other.outbox(),[]);assert.throws(()=>other.enqueue({channel:'sms',phone:'+37060000008',purpose:'service',body:'x',requestKey:key()},now),{code:'unavailable'});
});

test('provider adapters map HTTP results to definite or retryable failures and staff cannot configure or activate',async t=>{
 const calls=[];const fake=status=>async(url,init)=>{calls.push({url,init});return {ok:status<300,status,json:async()=>status<300?{sid:'SM9',messages:[{id:'wamid.9'}]}:{message:'Invalid To',error:{message:'Bad'}}};};
 assert.deepEqual(await providerSend(env,fake(201))({channel:'sms',to:'+37060000001',sender:'+37060000002',body:'Hi'},sms),{ok:true,providerId:'SM9'});
 assert.match(calls[0].url,/Accounts\/ACtest\/Messages\.json$/);assert.match(calls[0].init.headers.authorization,/^Basic /);assert.match(calls[0].init.body,/To=%2B37060000001/);
 assert.equal((await providerSend(env,fake(400))({channel:'sms',to:'+3706',sender:'x',body:'x'},sms)).definite,true);
 assert.equal((await providerSend(env,fake(503))({channel:'sms',to:'+3706',sender:'x',body:'x'},sms)).definite,false);
 assert.equal((await providerSend({},fake(201))({channel:'sms',to:'+3706',sender:'x',body:'x'},sms)).definite,true,'missing credentials never send');
 const w=await providerSend(env,fake(200))({channel:'whatsapp',to:'+37060000001',sender:'123',template:{name:'t',language:'lt'}},sms);assert.deepEqual(w,{ok:true,providerId:'wamid.9'});assert.match(calls.at(-1).url,/graph\.facebook\.com\/v20\.0\/123\/messages/);
 const f=packFixture(t,(db,x)=>new MessagingStore(db,x),api),staff=f.admin({owner:false});
 for(const b of [{action:'configure',channel:'sms',config:sms,revision:0},{action:'activate',channel:'sms',active:true},{action:'provider-test',channel:'sms',to:'+37060000009'},{action:'erase',phone:'+37060000009'}])assert.equal((await f.call(staff,b)).status,403,b.action);
});
