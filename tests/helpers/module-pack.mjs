// Runs a module pack's real store on in-memory SQLite behind the real kernel handlers, with sign-in and roles injected.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {adminHandlers,publicHandlers} from '../../client-runtime-adapters/kernel/node/http.ts';

export const now='2026-11-03T10:00:00.000Z';
let n=0;export const key=(p='k')=>(p+'-'+String(++n).padStart(20,'0')).slice(0,64);
export function packFixture(t,create,api,{tenant='local',clock=()=>now}={}){
 const db=new DatabaseSync(':memory:'),store=create(db,tenant);store.migrate();t.after(()=>db.close());
 const deps=o=>({store:()=>store,requireClientModule:()=>o.enabled===false?Response.json({error:'disabled'},{status:404}):null,can:async()=>o.authorized!==false,isAdmin:async()=>o.owner!==false,cmsActor:async()=>o.actor??(o.owner===false?'staff-1':'owner'),clock,limit:(s,scope,at,max)=>s.consumeLimit(scope,at,max)});
 const admin=(o={})=>adminHandlers(api,deps(o)),pub=(o={})=>publicHandlers(api,deps(o));
 const call=async(handler,body)=>{const r=await handler.POST(new Request('https://client.test/api/x',{method:'POST',headers:{'content-type':'application/json',origin:'https://client.test'},body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
 const query=async(handler,q,params={})=>{const r=await handler.GET(new Request('https://client.test/api/x?'+new URLSearchParams({query:q,...params})));return {status:r.status,body:await r.json()};};
 const ok=async(handler,body)=>{const r=await call(handler,body);if(r.status!==200)throw Error(body.action+' failed: '+JSON.stringify(r.body));return r.body;};
 return {db,store,admin,pub,call,query,ok,other:(tenantId)=>{const s=create(db,tenantId);s.migrate();return s;}};
}
/** Run the same store operation in several worker threads against one SQLite file. */
export async function race(t,moduleUrl,className,setup,operations){
 const dir=mkdtempSync(join(tmpdir(),'pack-race-')),path=join(dir,'engagement.db');
 const {DatabaseSync:D}=await import('node:sqlite'),mod=await import(moduleUrl),db=new D(path);db.exec('PRAGMA journal_mode=WAL');const s=new mod[className](db,'local');s.migrate();await setup(s);db.close();
 const src=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';const mod=await import(workerData.url);const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=8000');try{const s=new mod[workerData.cls](db,'local');parentPort.postMessage(s[workerData.op.method](...workerData.op.args));}catch(e){parentPort.postMessage({error:e.code||String(e)});}finally{db.close();}`;
 const run=op=>new Promise((resolve,reject)=>{const w=new Worker(src,{eval:true,workerData:{url:moduleUrl,cls:className,path,op}});let r;w.once('message',m=>{r=m;});w.once('error',reject);w.once('exit',c=>c===0?resolve(r):reject(Error('worker exit '+c)));});
 const results=await Promise.all((typeof operations==='function'?operations():operations).map(run));
 const verify=new D(path);const v=new mod[className](verify,'local');t.after(()=>{verify.close();rmSync(dir,{recursive:true,force:true});});
 return {results,store:v};
}
