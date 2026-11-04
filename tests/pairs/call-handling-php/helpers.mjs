// Twilio Voice requests signed over the exact URL (with ?step=) and the sorted form parameters, as Twilio signs them.
import {createHmac} from 'node:crypto';
export const env={TWILIO_AUTH_TOKEN:'tw_voice_secret'};
export const sid=n=>'CA'+String(n).padStart(32,'0');
export const call=(step,params,nowMs)=>{const query=step?{step}:undefined,url='https://client.test/api/call-handling/webhook'+(step?'?step='+step:''),raw=new URLSearchParams(params).toString();
 const sig=createHmac('sha1',env.TWILIO_AUTH_TOKEN).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64');
 return {webhook:'POST',query,raw,nowMs,headers:{'content-type':'application/x-www-form-urlencoded','x-twilio-signature':sig}};};
