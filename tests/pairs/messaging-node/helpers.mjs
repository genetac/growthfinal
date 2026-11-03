import {createHmac} from 'node:crypto';
export const env={TWILIO_ACCOUNT_SID:'ACtest',TWILIO_AUTH_TOKEN:'twilio-test-token',WHATSAPP_TOKEN:'wa-test',WHATSAPP_APP_SECRET:'meta-test-secret',WHATSAPP_VERIFY_TOKEN:'verify-me',MESSAGING_PUBLIC_URL:'https://client.test'};
export const sms={provider:'twilio',sender:'+37060000001',currency:'EUR',unitCostMinor:8,monthlyCapMinor:1000};
export const wa={provider:'meta',sender:'1234567890',currency:'EUR',unitCostMinor:5,monthlyCapMinor:1000,templates:[{name:'booking_reminder',language:'lt',purpose:'service'},{name:'winter_offer',language:'lt',purpose:'marketing'}]};
export const ok=()=>{let n=0;const sent=[];const fn=async m=>{sent.push(m);return {ok:true,providerId:'SM'+(++n)};};fn.sent=sent;return fn;};
export const twilioSig=(url,params,token=env.TWILIO_AUTH_TOKEN)=>createHmac('sha1',token).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64');
export function twilioRequest(params,token){const url='https://client.test/api/messaging/webhook?provider=twilio';return new Request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','x-twilio-signature':twilioSig(url,params,token)},body:new URLSearchParams(params).toString()});}
export function metaRequest(body,secret=env.WHATSAPP_APP_SECRET){const raw=JSON.stringify(body);return new Request('https://client.test/api/messaging/webhook?provider=meta',{method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':'sha256='+createHmac('sha256',secret).update(raw).digest('hex')},body:raw});}
export async function activeSms(s,now){s.configure('sms',sms,0);await s.providerTest('sms','+37060000009',ok(),'live','owner',now);s.activate('sms',true);}
