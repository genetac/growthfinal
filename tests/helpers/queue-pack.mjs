// Load any queue-backed module pack by ID and drive it through its real API.
import {packFixture} from './module-pack.mjs';
export async function loadPack(id){
 const api=(await import(`../../client-runtime-adapters/modules/${id}/api.ts`)).api,storeModule=await import(`../../client-runtime-adapters/modules/${id}/store.ts`);
 const Store=Object.values(storeModule).find(v=>typeof v==='function'&&/Store$/.test(v.name));return {api,Store};
}
export async function queuePack(t,id,options){
 const {api,Store}=await loadPack(id),f=packFixture(t,(db,tenant)=>new Store(db,tenant),api,options);
 const create=async(handler,title,data,extra={})=>f.ok(handler,{action:'create',title,data,...extra});
 const move=async(handler,item,state)=>{const r=await f.call(handler,{action:'move',id:item.id,state,revision:item.revision});if(r.status===200)item.revision=r.body.revision;return r;};
 const update=async(handler,item,title,data)=>{const r=await f.ok(handler,{action:'update',id:item.id,title,data,revision:item.revision});item.revision=r.revision;};
 const assign=async(handler,item,assignee)=>{const r=await f.ok(handler,{action:'assign',id:item.id,assignee,revision:item.revision});item.revision=r.revision;};
 const items=async(handler,params={})=>(await f.query(handler,'list',params)).body.items;
 return {...f,create,move,update,assign,items};
}
