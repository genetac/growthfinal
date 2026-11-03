import {QueueStore} from '../../../client-runtime-adapters/kernel/node/queue.ts';
export const config={kind:'probe',initial:'open',states:['open','working','approved','done'],transitions:{open:['working'],working:['approved','open'],approved:['done'],done:[]},closed:['done'],requireAssigneeFor:['working'],approvalRoles:{approved:'owner'},publicCreate:true,
 fields:[{key:'name',kind:'text',required:true,personal:true,publicInput:true},{key:'email',kind:'email',personal:true,publicInput:true},{key:'internal',kind:'text'},{key:'amount',kind:'money'},{key:'score',kind:'number',min:1,max:5}]};
export const make=(db,t='a')=>{const s=new QueueStore(db,t,config);s.migrate();return s;};
