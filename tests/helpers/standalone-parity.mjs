// Runs one script of HTTP-shaped requests against a standalone slice's generated Node routes (with an in-memory store)
// and against its PHP twin (php-standalone-harness.php), and returns both results normalized, so a pair can assert
// that the two runtimes answer identically. Generated IDs and timestamps become first-seen placeholders.
// Step: {route:'adminGet'|'adminPost'|'form'|'submit'|..., as:'owner'|'staff'|'anon', query?, body?|raw?, contentType?, crossOrigin?, disabled?}
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stripTypeScriptTypes} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {build} from './standalone-crm.mjs';

const harness=fileURLToPath(new URL('./php-standalone-harness.php',import.meta.url));
const slices={
 intake:async()=>{
  const {SqliteIntake}=await import('../../client-runtime-adapters/standalone/intake-node.ts'),http=await import('../../client-runtime-adapters/standalone/intake-http.ts');
  return {create:db=>new SqliteIntake(db,'local'),deps:{readIntakeJson:http.readIntakeJson,sameIntakeOrigin:http.sameIntakeOrigin,intakeFailure:http.intakeFailure},runtime:'intakeRuntime',
   routes:{adminGet:['src/app/api/admin/intake/route.ts','GET','/api/admin/intake'],adminPost:['src/app/api/admin/intake/route.ts','POST','/api/admin/intake'],form:['src/app/api/intake/form/route.ts','GET','/api/intake/form'],submit:['src/app/api/intake/submit/route.ts','POST','/api/intake/submit']}};
 },
 appointments:async()=>{
  const {SqliteAppointments}=await import('../../client-runtime-adapters/standalone/appointments-node.ts'),http=await import('../../client-runtime-adapters/standalone/appointments-http.ts');
  return {create:db=>new SqliteAppointments(db,'local'),deps:{readAppointmentJson:http.readAppointmentJson,sameAppointmentOrigin:http.sameAppointmentOrigin,appointmentFailure:http.appointmentFailure,onlyFields:http.onlyFields},runtime:'appointmentsRuntime',
   routes:{adminGet:['src/app/api/admin/appointments/route.ts','GET','/api/admin/appointments'],adminPost:['src/app/api/admin/appointments/route.ts','POST','/api/admin/appointments'],catalogue:['src/app/api/appointments/route.ts','GET','/api/appointments'],book:['src/app/api/appointments/book/route.ts','POST','/api/appointments/book']}};
 },
};
const ID=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,TIME=/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g;
function normalize(value){
 const place=(re,tag)=>{const seen=new Map();return s=>s.replace(re,m=>{if(!seen.has(m))seen.set(m,`<${tag}${seen.size}>`);return seen.get(m);});};
 // Node routes read the wall clock, so timestamps are compared as present, not by value; steps are spaced so order is stable.
 const id=place(ID,'id'),time=s=>s.replace(TIME,'<t>');
 const walk=v=>typeof v==='string'?time(id(v)):Array.isArray(v)?(v.length?v.map(walk):{}):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])):v;
 return walk(value);}

async function runNode(module,steps,sql){
 const s=await slices[module](),generated=build('node',[module]),db=new DatabaseSync(':memory:'),store=s.create(db);store.migrate();
 const out=[];
 try{
  for(const step of steps){
   const [path,method,url]=s.routes[step.route],as=step.as??'owner';
   let source=generated.text(path).replace(/^import .*;\s*$/gm,'').replace(/^export const .*;\s*$/gm,'').replace(/export async function /g,'async function ');
   source=stripTypeScriptTypes(source);
   const names=[s.runtime,'requireClientModule',...Object.keys(s.deps),'can','cmsActor','isAdmin'];
   const handlers=new Function(...names,source+'\nreturn {'+[...source.matchAll(/async function (GET|POST)\(/g)].map(m=>m[1]).join(',')+'};')(
    ()=>store,()=>step.disabled?Response.json({error:'This module is not enabled for this client.'},{status:404,headers:{'Cache-Control':'no-store'}}):null,...Object.values(s.deps),async()=>as!=='anon',async()=>as==='owner'?'owner':'staff',async()=>as==='owner');
   const ref=v=>typeof v==='string'&&/^\$\d+\./.test(v)?v.slice(v.indexOf('.')+1).split('.').reduce((o,k)=>o?.[k],out[Number(v.slice(1,v.indexOf('.')))]?.body):Array.isArray(v)?v.map(ref):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,ref(x)])):v;
   const raw=step.raw??(step.body!==undefined?JSON.stringify(ref(step.body)):undefined),query=new URLSearchParams(ref(step.query??{})).toString();
   const req=new Request('https://client.test'+url+(query?'?'+query:''),{method,headers:raw===undefined?{}:{'content-type':step.contentType??'application/json',...(step.crossOrigin?{}:{origin:'https://client.test'})},body:raw});
   const r=await handlers[method](req),text=await r.text();await new Promise(done=>setTimeout(done,3));
   out.push({status:r.status,body:JSON.parse(text),retryAfter:r.headers.get('retry-after')});
  }
  for(const q of sql)out.push({sql:db.prepare(q).all().map(row=>({...row}))});
 }finally{db.close();}
 return out;
}
function runPhp(module,steps,sql){
 const now=Date.now();
 const input=JSON.stringify({module,sql,steps:steps.map((s,i)=>({...s,now:new Date(now+i*10).toISOString()}))});
 const r=spawnSync('php',['-d','display_errors=stderr',harness],{input,encoding:'utf8',timeout:120_000});
 if(r.status!==0)throw Error('PHP harness failed: '+r.stderr+r.stdout);
 return JSON.parse(r.stdout);
}
/** Both runtimes, normalized. Retry-After depends on the wall clock, so only its presence is compared. */
export async function standaloneParity(module,steps,sql=[]){
 const shape=list=>normalize(list.map(x=>x.sql?x:{...x,retryAfter:x.retryAfter?'set':null}));
 return {node:shape(await runNode(module,steps,sql)),php:shape(runPhp(module,steps,sql))};
}
export function firstDifference(a,b,path='$'){
 if(JSON.stringify(a)===JSON.stringify(b))return null;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)])){const d=firstDifference(a[k],b[k],path+'.'+k);if(d)return d;}}
 return {path,node:a,php:b};
}
