import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setMessagingTransport} from '../../../client-runtime-adapters/modules/messaging/api.ts';

const env={TWILIO_ACCOUNT_SID:'AC_fixture',TWILIO_AUTH_TOKEN:'tw_secret',WHATSAPP_TOKEN:'wa_token',WHATSAPP_APP_SECRET:'wa_secret',WHATSAPP_VERIFY_TOKEN:'verify-me'};
const k=n=>'msg-key-'+String(n).padStart(12,'0');
const twilio=params=>{const url='https://client.test/api/messaging/webhook?provider=twilio',raw=new URLSearchParams(params).toString(),sig=createHmac('sha1',env.TWILIO_AUTH_TOKEN).update(url+Object.keys(params).sort().map(p=>p+params[p]).join('')).digest('base64');
 return {webhook:'POST',query:{provider:'twilio'},raw,headers:{'content-type':'application/x-www-form-urlencoded','x-twilio-signature':sig}};};
test('PHP messaging tests the live provider before activation, checks permission and caps, dispatches with uncertain outcomes and applies signed callbacks like Node',async()=>{
 const sms={provider:'twilio',sender:'+37060000099',monthlyCapMinor:30,unitCostMinor:10,currency:'EUR'};
 const wa={provider:'meta',sender:'1098765',monthlyCapMinor:500,unitCostMinor:5,currency:'EUR',templates:[{name:'booking_reminder',language:'lt',purpose:'service'},{name:'autumn_offer',language:'lt',purpose:'marketing'}]};
 const meta={entry:[{changes:[{value:{messages:[{id:'wamid.1',from:'37060000002',text:{body:'Labas'}}]}}]}]};
 const metaRaw=JSON.stringify(meta);
 const steps=[
  {as:'owner',body:{action:'configure',channel:'sms',config:sms,revision:0}},
  {as:'owner',body:{action:'activate',channel:'sms',active:true}},
  {as:'owner',body:{action:'provider-test',channel:'sms',to:'+37060000001'}},
  {as:'owner',body:{action:'activate',channel:'sms',active:true}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+370 600 00002',purpose:'service',body:'Your table is ready at 19:00.',requestKey:k(1)}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'marketing',body:'Autumn offer',requestKey:k(2)}},
  {as:'staff',body:{action:'permission',phone:'+37060000002',channel:'sms',purpose:'marketing',state:'granted',source:'Signup form',wording:'Yes, send me offers by SMS'}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'marketing',body:'Autumn offer: brunch -20% this week ąčę',requestKey:k(3)}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000003',purpose:'service',body:'x'.repeat(200),requestKey:k(4)}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000003',purpose:'service',body:'Reminder',requestKey:k(5)}},
  {as:'staff',body:{action:'dispatch'}},
  {as:'staff',body:{action:'dispatch'}},
  twilio({MessageSid:'SM1',MessageStatus:'delivered'}),
  twilio({MessageSid:'SM1',MessageStatus:'delivered'}),
  twilio({MessageSid:'SM1',MessageStatus:'failed'}),
  twilio({MessageSid:'SM9',From:'+37060000002',Body:' STOP '}),
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'x',requestKey:k(6)}},
  {as:'staff',query:{query:'outbox'}},
  {as:'staff',body:{action:'resolve-uncertain',id:'$9.id',outcome:'sent',note:'Seen in the Twilio log'}},
  {as:'owner',body:{action:'configure',channel:'whatsapp',config:wa,revision:0}},
  {as:'owner',body:{action:'provider-test',channel:'whatsapp',to:'+37060000001'}},
  {as:'owner',body:{action:'activate',channel:'whatsapp',active:true}},
  {as:'staff',body:{action:'enqueue',channel:'whatsapp',phone:'+37060000002',purpose:'service',body:'Hi',requestKey:k(7)}},
  {webhook:'POST',query:{provider:'meta'},raw:metaRaw,headers:{'content-type':'application/json','x-hub-signature-256':'sha256='+createHmac('sha256',env.WHATSAPP_APP_SECRET).update(metaRaw).digest('hex')}},
  {as:'staff',body:{action:'enqueue',channel:'whatsapp',phone:'+37060000002',purpose:'service',body:'Hi',requestKey:k(8)}},
  {as:'staff',body:{action:'enqueue',channel:'whatsapp',phone:'+37060000004',purpose:'service',template:'booking_reminder',requestKey:k(9)}},
  {as:'staff',body:{action:'dispatch'}},
  {webhook:'GET',query:{'hub.mode':'subscribe','hub.verify_token':'verify-me','hub.challenge':'12345'}},
  {webhook:'GET',query:{'hub.mode':'subscribe','hub.verify_token':'wrong','hub.challenge':'12345'}},
  {as:'staff',query:{query:'status'}},
  {as:'owner',query:{query:'export',phone:'+37060000002'}},
  {as:'owner',body:{action:'erase',phone:'+37060000002'}},
  {as:'staff',query:{query:'inbound'}},
 ];
 const transport=[{status:201,json:{sid:'SMtest'}},{status:201,json:{sid:'SM1'}},{status:500,json:{message:'Upstream'}},{timeout:true},
  {status:200,json:{messages:[{id:'wamid.test'}]}},{status:200,json:{messages:[{id:'wamid.out1'}]}},{status:200,json:{messages:[{id:'wamid.out2'}]}}];
 const {node,php}=await parity('messaging',steps,['SELECT channel,phone,purpose,state,segments,cost_minor,provider_id,attempts,error FROM msg_outbox ORDER BY created_at','SELECT phone,suppressed_sms,suppressed_whatsapp FROM msg_recipients ORDER BY phone',"UPDATE msg_events SET kind='x'"],{env,transport,setTransport:setMessagingTransport,mask:['spentThisMonthMinor']});
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[1].body.code,'invalid_state','no activation before a live test');assert.equal(node[3].body.active,true);
 assert.equal(node[5].body.code,'forbidden','marketing needs permission');assert.equal(node[7].body.segments,1);assert.equal(node[8].body.code,'over_budget','two segments would pass the monthly cap');assert.equal(node[9].body.segments,1);assert.equal(node[18].body.state,'sent');
 // Revision 2026-11-04 (audit P0-4): an ambiguous 5xx is uncertain like a timeout and is never retried automatically.
 assert.deepEqual(node[10].body,{sent:1,uncertain:2});assert.equal(Object.keys(node[11].body).length,0,'nothing is re-sent');
 assert.equal(node[12].body.applied,true);assert.equal(node[13].body.duplicate,true);assert.equal(node[14].body.applied,false,'delivered is never downgraded');assert.equal(node[15].body.suppressed,true);
 assert.equal(node[16].body.code,'forbidden','an opted-out number gets nothing');assert.equal(node[22].body.code,'invalid_message','WhatsApp free text needs a recent customer message');assert.equal(node[24].status,200);
 assert.equal(node[27].body.text,'12345');assert.equal(node[28].status,403);
 const calls=node[node.length-1].transportCalls;assert.equal(calls.length,7);assert.equal(JSON.stringify(node[node.length-1]),JSON.stringify(php[php.length-1]),'byte-identical Twilio and Meta requests');
 assert.match(String(php[steps.length+2].sqlError),/append_only/);
});
