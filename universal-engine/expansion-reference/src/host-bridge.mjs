/** Review seam: the host must authenticate, authorize and provide scoped context. */
import {getCatalog,planSelection} from './catalog.mjs';
function capture(ctx,payload,allowed){
 if(!ctx||typeof ctx.tenantId!=='string'||typeof ctx.actorId!=='string')throw new Error('trusted host context required');
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.getPrototypeOf(payload)!==Object.prototype)throw new Error('payload must be a plain object');
 for(const k of Object.keys(payload))if(!allowed.includes(k))throw new Error(`${k}: unexpected or untrusted field; scope comes from trusted host context`);
 return {ctx:Object.freeze({...ctx}),tenant:ctx.tenantId,actor:ctx.actorId,data:structuredClone(payload)};
}
export function createReviewBridge({store,authorize,isEnabled}){
 if(!store||typeof authorize!=='function'||typeof isEnabled!=='function')throw new Error('host store, authorization and module enablement are required');
 async function permit(s,action){
  const installationId=s.data.installationId??null,resource=Object.freeze({installationId,checkId:s.data.checkId??null});
  if(await isEnabled(s.ctx,'care-review-prototype',installationId)!==true)throw new Error('module disabled');
  if(await authorize(s.ctx,action,installationId,resource)!==true)throw new Error('forbidden');
 }
 async function write(ctx,action,method,commandKey,payload,fields){
  const s=capture(ctx,payload,fields);await permit(s,action);return store[method](s.tenant,commandKey,{...s.data,actor:s.actor});
 }
 async function read(ctx,action,method,payload,fields){
  const s=capture(ctx,payload,fields);await permit(s,action);return store[method](s.tenant,s.data.installationId,...(s.data.checkId?[s.data.checkId]:[]));
 }
 const check=['installationId','checkId'];
 return Object.freeze({
  catalog:async(ctx)=>{const s=capture(ctx,{},[]);await permit(s,'catalog.read');return getCatalog();},
  plan:async(ctx,payload)=>{const s=capture(ctx,payload,['selected','connections','runtime']);await permit(s,'catalog.plan');return planSelection(s.data);},
  createInstallation:async(ctx,commandKey,payload)=>{const s=capture(ctx,payload,['installationId','name']);await permit(s,'care.installation.manage');return store.createInstallation(s.tenant,commandKey,s.data);},
  recordObservation:(ctx,k,p)=>write(ctx,'care.observation.write','recordObservation',k,p,[...check,'sourceId','result','observedAt','maxAgeSeconds','summary']),
  assign:(ctx,k,p)=>write(ctx,'care.finding.assign','assign',k,p,[...check,'assignee']),
  startWork:(ctx,k,p)=>write(ctx,'care.work.manage','startWork',k,p,check),
  requestVerification:(ctx,k,p)=>write(ctx,'care.work.manage','requestVerification',k,p,[...check,'remedy']),
  verify:(ctx,k,p)=>write(ctx,'care.finding.verify','verify',k,p,[...check,'observationId']),
  getFinding:(ctx,installationId,checkId)=>read(ctx,'care.finding.read','getFinding',{installationId,checkId},check),
  getCheckStatus:(ctx,installationId,checkId)=>read(ctx,'care.finding.read','getCheckStatus',{installationId,checkId},check),
  listObservations:(ctx,installationId,checkId)=>read(ctx,'care.finding.read','listObservations',{installationId,checkId},check),
  listEvents:(ctx,installationId)=>read(ctx,'care.events.read','listEvents',{installationId},['installationId']),
  executeExternalEffect:async()=>{throw new Error('external effects are not implemented or enabled');}
 });
}
