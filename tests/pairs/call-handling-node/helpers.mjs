import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {CallHandlingStore} from '../../../client-runtime-adapters/modules/call-handling/store.ts';
export const env={TWILIO_AUTH_TOKEN:'voice-test-token',CALLS_PUBLIC_URL:'https://client.test'};
export const settings={greeting:'Thanks for calling. Press 1 for hours, 0 for us.',hoursMessage:'We are open 9 to 5 on weekdays.',language:'en-GB',zone:'Europe/Vilnius',weekly:{mon:[['09:00','17:00']],tue:[['09:00','17:00']]},forwardTo:'+37060000001',maxForwardsPerDay:1,recording:true,recordingDisclosure:'This message will be recorded so we can call you back.',closingMessage:'Thank you, goodbye.',enabled:true};
export const sid=n=>'CA'+String(n).padStart(32,'0');
export function fresh(){const s=new CallHandlingStore(new DatabaseSync(':memory:'),'local');s.migrate();return s;}
export function twilio(step,params,token=env.TWILIO_AUTH_TOKEN){const url='https://client.test/api/call-handling/webhook'+(step?'?step='+step:'');const sig=createHmac('sha1',token).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64');
 return new Request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','x-twilio-signature':sig},body:new URLSearchParams(params).toString()});}
