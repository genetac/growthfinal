import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';

const env={STRIPE_WEBHOOK_SECRET:'whsec_kit',WHATSAPP_VERIFY_TOKEN:'verify-kit',WHATSAPP_APP_SECRET:'wa_kit'};
test('the served PHP kit refuses forged, stale and oversized callbacks, wrong handshakes and callbacks for packs that were not selected',async t=>{
 const k=await servePhpClient(t,['payment-requests','messaging'],env);
 const raw=JSON.stringify({id:'evt_x',type:'checkout.session.completed',data:{object:{}}}),now=Math.floor(Date.now()/1000);
 const sign=(secret,ts)=>`t=${ts},v1=${createHmac('sha256',secret).update(ts+'.'+raw).digest('hex')}`;
 const post=(path,body,headers)=>k.call(path,{method:'POST',owner:false,body,headers:{'content-type':'application/json',...headers}});
 assert.equal((await post('/api/payment-requests/webhook',raw,{'stripe-signature':sign('wrong',now)})).status,400,'a forged signature is refused');
 assert.equal((await post('/api/payment-requests/webhook',raw,{'stripe-signature':sign(env.STRIPE_WEBHOOK_SECRET,now-900)})).status,400,'a stale signature is refused');
 assert.equal((await post('/api/payment-requests/webhook',raw,{})).status,400);
 assert.equal((await post('/api/messaging/webhook?provider=meta',raw,{'x-hub-signature-256':'sha256=00'})).status,403);
 assert.equal((await post('/api/messaging/webhook?provider=carrier-pigeon',raw,{})).status,400);
 assert.equal((await fetch(k.origin+'/api/messaging/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1')).status,403);
 assert.equal((await post('/api/automations/webhook?rule=r1',raw,{})).status,404,'a pack that was not selected has no callback route');
 assert.equal((await fetch(k.origin+'/api/payment-requests/webhook')).status,405,'payments accept callbacks by POST only');
 const big=await post('/api/payment-requests/webhook','x'.repeat(300_000),{'stripe-signature':sign(env.STRIPE_WEBHOOK_SECRET,now)});assert.ok([400,413].includes(big.status),'an oversized body is never applied: '+big.status);
 assert.equal((await k.call('/api/admin/payment-requests?query=list')).body.payments.length,0,'nothing was applied');
});
