import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';

const env={STRIPE_WEBHOOK_SECRET:'whsec_kit',WHATSAPP_VERIFY_TOKEN:'verify-kit'};
const stripe=(event,secret=env.STRIPE_WEBHOOK_SECRET)=>{const raw=JSON.stringify(event),t=Math.floor(Date.now()/1000);return {method:'POST',owner:false,body:raw,headers:{'content-type':'application/json','stripe-signature':`t=${t},v1=${createHmac('sha256',secret).update(t+'.'+raw).digest('hex')}`}};};
test('a generated PHP client routes signed provider callbacks to the PHP twins through the real kit router',async t=>{
 const k=await servePhpClient(t,['payment-requests','messaging'],env);
 const routes=(await import('node:fs')).readFileSync(k.dir+'/almachaab-app/routes.php','utf8');
 const hookLine=routes.split(String.fromCharCode(10)).find(l=>l.includes("'GrowthModulesApi::webhook'"))??'';assert.ok(hookLine.includes('payment-requests')&&hookLine.includes('messaging'),'both webhook packs are routed: '+hookLine);assert.match(routes,/#\^\/api\/\(messaging\)\/webhook\$#', 'GrowthModulesApi::webhookGet'/);
 const created=await k.call('/api/admin/payment-requests',{method:'POST',body:{action:'create',amountMinor:4500,currency:'EUR',reference:'Order 7',requestKey:'kit-pay-0000000000001'}});
 assert.equal(created.status,200);
 const event={id:'evt_kit_1',type:'checkout.session.completed',data:{object:{payment_status:'paid',amount_total:4500,currency:'eur',metadata:{growth_intent_id:created.body.id,growth_tenant:'local'}}}};
 const first=await k.call('/api/payment-requests/webhook',stripe(event));assert.equal(first.status,200);assert.deepEqual(first.body,{duplicate:false,outcome:'applied'});
 assert.deepEqual((await k.call('/api/payment-requests/webhook',stripe(event))).body,{duplicate:true},'a replayed event is applied once');
 const detail=await k.call('/api/admin/payment-requests?query=detail&id='+created.body.id);assert.equal(detail.body.state,'succeeded');assert.equal(detail.body.records.length,1);
 // Meta's handshake uses dotted query keys, which PHP's $_GET would rewrite to hub_mode; the route reads the raw query string.
 const hello=await fetch(k.origin+'/api/messaging/webhook?hub.mode=subscribe&hub.verify_token=verify-kit&hub.challenge=8675309');
 assert.equal(hello.status,200);assert.equal(await hello.text(),'8675309');assert.match(hello.headers.get('content-type')||'',/text\/plain/);
});
