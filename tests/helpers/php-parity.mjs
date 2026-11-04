// Runs one list of requests against a pack's Node kernel handlers and its PHP twin and returns both normalized results,
// so a pair test can assert that the two runtimes answer identically. Generated IDs become first-seen placeholders,
// each step has its own clock (one minute apart unless given), and {} and [] compare equal (PHP cannot tell them apart).
// Step: {as:'owner'|'staff'|'anon'|'disabled', public?, query?, body?|raw?, contentType?, crossOrigin?, actor?, tenant?, now?}
// or {call:'storeMethod', args:[...]} for methods other packs and callbacks use, or {exec:'SQL'} to set up shared views;
// a string "$N.path" anywhere in query/body is taken from step N's response body.
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {adminHandlers,publicHandlers,moduleFailure} from '../../client-runtime-adapters/kernel/node/http.ts';
import {moduleContract} from '../../client-runtime-adapters/kernel/contract.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const at=(i,s)=>s.now??new Date(Date.parse('2026-11-03T10:00:00.000Z')+i*60_000).toISOString();
const resolve=(v,out)=>{if(Array.isArray(v))return v.map(x=>resolve(x,out));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,resolve(x,out)]));
 if(typeof v==='string'){const m=v.match(/^\$(\d+)\.(.+)$/);if(m){let x=out[Number(m[1])].body;for(const k of m[2].split('.'))x=x?.[k];return x;}}return v;};
const load=async id=>({api:(await import(`../../client-runtime-adapters/modules/${id}/api.ts`)).api,mod:await import(`../../client-runtime-adapters/modules/${id}/store.ts`)});

export async function runNode(id,steps,sql=[],opts={}){
 const {api,mod}=await load(id),Store=Object.values(mod).find(v=>typeof v==='function'&&v.prototype&&typeof v.prototype.migrate==='function');
 const db=new DatabaseSync(':memory:'),stores=new Map(),store=t=>{if(!stores.has(t)){const s=opts.create?opts.create(db,t):new Store(db,t);s.migrate();stores.set(t,s);}return stores.get(t);};
 const out=[];
 try{
  for(const [i,s] of steps.entries()){
   const as=s.as??'owner',now=at(i,s);
   const deps={store:()=>store(s.tenant??'local'),requireClientModule:()=>as==='disabled'?Response.json({error:'Module not enabled.'},{status:404,headers:{'Cache-Control':'no-store'}}):null,can:async()=>as!=='anon',isAdmin:async()=>as==='owner',cmsActor:async()=>s.actor??(as==='owner'?'owner':'staff-1'),clock:()=>now,limit:(st,scope,t,max)=>st.consumeLimit(scope,t,max)};
   if(s.exec){try{db.exec(s.exec);out.push({status:200,body:{ok:true},retryAfter:null});}catch(e){out.push({status:500,body:{error:e.message},retryAfter:null});}continue;}
   if(s.call){let r;try{r=Response.json(await store(s.tenant??'local')[s.call](...resolve(s.args??[],out)));}catch(e){r=moduleFailure(e);}out.push({status:r.status,body:await r.json(),retryAfter:null});continue;}
   const h=s.public?publicHandlers(api,deps):adminHandlers(api,deps),post='body' in s||'raw' in s;
   const q=s.query?resolve(s.query,out):null,url='https://client.test/api/x'+(q?'?'+new URLSearchParams(Object.entries(q).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)])):'');
   const r=post?await h.POST(new Request(url,{method:'POST',headers:{'content-type':s.contentType??'application/json',origin:s.crossOrigin?'https://evil.test':'https://client.test'},body:'raw' in s?s.raw:JSON.stringify(resolve(s.body,out))})):await h.GET(new Request(url));
   out.push({status:r.status,body:await r.json(),retryAfter:r.headers.get('retry-after')});
  }
  for(const q of sql){try{out.push({sql:db.prepare(q).all().map(r=>({...r}))});}catch(e){out.push({sqlError:e.message});}}
 }finally{db.close();}
 return out;
}
export async function runPhp(id,steps,sql=[],opts={}){
 const {api,mod}=await load(id);
 const input=JSON.stringify({module:id,contract:moduleContract(api,mod),steps:steps.map((s,i)=>({...s,now:at(i,s)})),sql});
 const r=spawnSync('php',['-d','display_errors=stderr',root+'tests/helpers/php-pack-harness.php'],{input,encoding:'utf8',timeout:120_000,env:{...process.env,...(opts.env??{})}});
 if(r.error)throw r.error;if(r.status!==0)throw Error('PHP harness failed: '+r.stderr+r.stdout);
 // PDO prefixes SQLite errors with SQLSTATE text; the trigger or constraint message itself is what both runtimes share.
 return JSON.parse(r.stdout).map(x=>x.sqlError?{sqlError:x.sqlError.replace(/^SQLSTATE\[\w+\]: [^:]+: \d+ /,'')}:x);
}
// Generated IDs anywhere in a string (also inside references such as "reservation:<id>") become first-seen placeholders.
const uuidAnywhere=/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;
export function normalize(value,mask=[]){
 const ids=new Map();
 const walk=v=>{if(Array.isArray(v))return v.length?v.map(walk):{};if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,mask.includes(k)?'<masked>':walk(v[k])]));
  if(typeof v==='string')return v.replace(uuidAnywhere,u=>{if(!ids.has(u))ids.set(u,'<id'+ids.size+'>');return ids.get(u);});return v;};
 return walk(value);
}
/** Items created in one batch share a timestamp, so their list order falls to random IDs in both runtimes; a step marked
 * {unordered:true} compares every list in its body as a set. */
const byJson=(a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1;
const settle=(steps,out)=>out.map((r,i)=>steps[i]?.unordered&&r.body&&typeof r.body==='object'?{...r,body:Object.fromEntries(Object.entries(r.body).map(([k,v])=>[k,Array.isArray(v)?[...v].sort(byJson):v]))}:r);
/** Both runtimes, normalized, ready for assert.deepEqual(php,node). */
/** opts: create(db,tenant) builds the Node store when it needs more than (db,tenant); env is passed to PHP; mask names keys whose
 * values legitimately differ between runtimes (file names, byte sizes, hashes of SQLite files). */
export async function parity(id,steps,sql=[],opts={}){const m=opts.mask??[];return {node:normalize(settle(steps,normalize(await runNode(id,steps,sql,opts),m)),m),php:normalize(settle(steps,normalize(await runPhp(id,steps,sql,opts),m)),m)};}
/** Step-by-step comparison with a readable first difference. */
export function firstDifference(a,b){for(let i=0;i<Math.max(a.length,b.length);i++)if(JSON.stringify(a[i])!==JSON.stringify(b[i]))return {step:i,node:a[i],php:b[i]};return null;}
