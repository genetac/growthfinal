import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setMessagingTransport} from '../../../client-runtime-adapters/modules/messaging/api.ts';

const env={TWILIO_ACCOUNT_SID:'AC_fixture',TWILIO_AUTH_TOKEN:'tw_secret',WHATSAPP_APP_SECRET:'wa_secret'};
const k=n=>'msg-bad-'+String(n).padStart(12,'0');
test('PHP messaging refuses bad settings, numbers, permissions and templates, forged callbacks and staff configuration as Node does',async()=>{
 const sms={provider:'twilio',sender:'ALMA',monthlyCapMinor:100,unitCostMinor:10,currency:'EUR'};
 const forgedRaw='MessageSid=SM1&MessageStatus=delivered',metaRaw='{"entry":[]}';
 const steps=[
  {as:'staff',body:{action:'configure',channel:'sms',config:sms,revision:0}},
  {as:'owner',body:{action:'configure',channel:'fax',config:sms,revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:{...sms,provider:'meta'},revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:{...sms,sender:'+123'},revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:{...sms,sender:'TOOLONGSENDERID'},revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:{...sms,currency:'eur'},revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:sms,revision:0}},
  {as:'owner',body:{action:'configure',channel:'sms',config:sms,revision:0}},
  {as:'owner',body:{action:'provider-test',channel:'sms',to:'0600'}},
  {as:'owner',body:{action:'provider-test',channel:'whatsapp',to:'+37060000001'}},
  {as:'owner',body:{action:'provider-test',channel:'sms',to:'+37060000001'}},
  {as:'owner',body:{action:'activate',channel:'sms',active:true}},
  {as:'staff',body:{action:'enqueue',channel:'sms',phone:'+37060000002',purpose:'service',body:'x',requestKey:k(1)}},
  {as:'staff',body:{action:'permission',phone:'+37060000002',channel:'sms',purpose:'marketing',state:'granted',source:'Form'}},
  {as:'staff',body:{action:'permission',phone:'+37060000002',channel:'sms',purpose:'promo',state:'granted',source:'Form',wording:'x'}},
  {as:'staff',body:{action:'permission',phone:'+37060000002',channel:'sms',purpose:'service',state:'granted',source:''}},
  {as:'staff',body:{action:'resolve-uncertain',id:'missing',outcome:'sent',note:'x'}},
  {as:'staff',body:{action:'resolve-uncertain',id:'missing',outcome:'maybe',note:'x'}},
  {as:'staff',body:{action:'erase',phone:'+37060000002'}},
  {webhook:'POST',query:{provider:'twilio'},raw:forgedRaw,headers:{'x-twilio-signature':'forged'}},
  {webhook:'POST',query:{provider:'meta'},raw:metaRaw,headers:{'x-hub-signature-256':'sha256='+createHmac('sha256','wrong').update(metaRaw).digest('hex')}},
  {webhook:'POST',query:{provider:'meta'},raw:'not json',headers:{'x-hub-signature-256':'sha256='+createHmac('sha256',env.WHATSAPP_APP_SECRET).update('not json').digest('hex')}},
  {webhook:'POST',query:{provider:'smoke'},raw:''},
  {webhook:'GET',query:{'hub.mode':'subscribe','hub.verify_token':'','hub.challenge':'1'}},
  {as:'staff',query:{query:'outbox',state:'lost'}},
  {as:'staff',query:{query:'export',phone:'+37060000002'}},
 ];
 const {node,php}=await parity('messaging',steps,[],{env,transport:[{status:401,json:{message:'Authenticate'}}],setTransport:setMessagingTransport});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.slice(0,steps.length).map(r=>r.status),[403,400,400,400,400,400,200,409,400,404,200,409,409,400,400,400,404,400,403,403,403,400,400,403,400,403]);
 assert.equal(node[10].body.ok,false,'a failed live test never allows activation');
});
