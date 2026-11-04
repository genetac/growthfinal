import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {AutomationsStore} from '../../../client-runtime-adapters/modules/automations/store.ts';
export function fresh(tenant='local'){const db=new DatabaseSync(':memory:'),s=new AutomationsStore(db,tenant);s.migrate();return {db,s};}
export const sign=(raw,secret)=>'sha256='+createHmac('sha256',secret).update(raw).digest('hex');
export const inbound=(rule,body,secret,hop)=>new Request('https://client.test/api/automations/webhook?rule='+rule,{method:'POST',headers:{'content-type':'application/json','x-growth-signature':sign(body,secret),...(hop!==undefined?{'x-growth-hop':String(hop)}:{})},body});
export function fakeFetch(statuses){const calls=[];return {calls,fn:async(url,init)=>{calls.push({url,...init});const s=statuses.shift();if(s instanceof Error)throw s;return {ok:s<300,status:s};}};}
