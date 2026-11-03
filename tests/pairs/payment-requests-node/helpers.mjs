import {createHmac} from 'node:crypto';
export const secret='whsec_test_fixture_only';
export const sign=(body,ts,s=secret)=>`t=${ts},v1=${createHmac('sha256',s).update(`${ts}.${body}`).digest('hex')}`;
export function fakeStripe(responses){
 const calls=[];const fn=async(url,init)=>{calls.push({url,...init});const next=responses.shift();if(next instanceof Error)throw next;return {ok:next.status<300,status:next.status,json:async()=>next.body};};
 return {fn,calls};
}
export const event=(id,type,object)=>({id,type,data:{object}});
export const webhookRequest=(body,signature)=>new Request('https://client.test/api/payment-requests/webhook',{method:'POST',headers:{'content-type':'application/json',...(signature?{'stripe-signature':signature}:{})},body});
