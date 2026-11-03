import {packFixture} from '../../helpers/module-pack.mjs';
const packs=['human-handoff','reputation','expenses','staff-onboarding','citations','content-program','local-seo','customer-retention','field-service'];
const loaded=Object.fromEntries(await Promise.all(packs.map(async id=>{
 const api=(await import(`../../../client-runtime-adapters/modules/${id}/api.ts`)).api,storeModule=await import(`../../../client-runtime-adapters/modules/${id}/store.ts`);
 const Store=Object.values(storeModule).find(v=>typeof v==='function'&&/Store$/.test(v.name));return [id,{api,Store}];
})));
/** Fixture for one queue pack with helpers to create and move items through its API. */
export function queuePack(t,id,options){
 const {api,Store}=loaded[id],f=packFixture(t,(db,tenant)=>new Store(db,tenant),api,options);
 const create=async(handler,title,data,extra={})=>f.ok(handler,{action:'create',title,data,...extra});
 const move=async(handler,item,state)=>{const r=await f.call(handler,{action:'move',id:item.id,state,revision:item.revision});if(r.status===200)item.revision=r.body.revision;return r;};
 const assign=async(handler,item,assignee)=>{const r=await f.ok(handler,{action:'assign',id:item.id,assignee,revision:item.revision});item.revision=r.revision;};
 const update=async(handler,item,title,data)=>{const r=await f.ok(handler,{action:'update',id:item.id,title,data,revision:item.revision});item.revision=r.revision;};
 return {...f,create,move,assign,update,api};
}
export {packs};
