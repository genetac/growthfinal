// Sends a synthetic installation.health_reported event to a test engine: counts and times only, healthy unless overridden.
import {randomUUID} from 'node:crypto';
import {ueCall} from './ue-test-server.mjs';
const at=ms=>new Date(ms).toISOString();
const payload=(t,over={})=>({reportedAt:at(t),scheduled:{jobs:1,failed:0,skipped:0},outbox:{pending:0,leased:0,retry:0,dead:0},oldestPendingAt:null,deliveryFailed:false,care:{lastCheckAt:at(t-60_000),modules:1,openFindings:0},...over});
export const healthReport=(url,token,t,over={},installation='gf-alpha',business='alpha')=>{const id=randomUUID();return ueCall(url,token,'/v1/command',{business,operation:'bridge.event',key:id,input:{eventId:id,eventType:'installation.health_reported',schemaVersion:1,businessId:business,installationId:installation,source:{application:'growthfinal',moduleId:'kernel',runtime:'php'},entity:{type:'installation',id:installation},occurredAt:at(t),correlationId:id,classification:'internal',payload:payload(t,over)}});};
