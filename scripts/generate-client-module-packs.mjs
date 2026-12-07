// Packs every client-runtime-adapters/modules/<id> pack and the shared Node kernel into digest-checked generated sources.
// Metadata goes to a small file the backbone/catalog import; sources go to a separate file only the builder imports.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {moduleContract} from '../client-runtime-adapters/kernel/contract.mjs';
import {kitConnections} from '../lib/kit-connections.ts';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),modules=join(root,'client-runtime-adapters/modules'),kernel=join(root,'client-runtime-adapters/kernel');
const digest=v=>createHash('sha256').update(v).digest('hex');
const kernelTargets={'node/kernel.ts':'src/lib/growth-kernel.ts','node/time.ts':'src/lib/growth-kernel-time.ts','node/http.ts':'src/lib/growth-kernel-http.ts','node/runtime.ts':'src/lib/growth-kernel-runtime.ts','node/queue.ts':'src/lib/growth-kernel-queue.ts','node/budget.ts':'src/lib/growth-kernel-budget.ts','node/signatures.ts':'src/lib/growth-kernel-signatures.ts','node/schedule.ts':'src/lib/growth-kernel-schedule.ts','node/workflow.ts':'src/lib/growth-kernel-workflow.ts','node/bridge.ts':'src/lib/growth-kernel-bridge.ts','node/transport.ts':'src/lib/growth-kernel-transport.ts','console.html':'public/growth-console.html','document.html':'public/growth-document.html'};
const kernelSpecifiers={'kernel.ts':'./growth-kernel','time.ts':'./growth-kernel-time','http.ts':'./growth-kernel-http','runtime.ts':'./growth-kernel-runtime','queue.ts':'./growth-kernel-queue','budget.ts':'./growth-kernel-budget','signatures.ts':'./growth-kernel-signatures','schedule.ts':'./growth-kernel-schedule','workflow.ts':'./growth-kernel-workflow','bridge.ts':'./growth-kernel-bridge','transport.ts':'./growth-kernel-transport'};
function rewrite(source,local={}){
 return source.replace(/((?:from|import)\s*\(?\s*')([^']+)(')/g,(all,a,spec,b)=>{
  const k=spec.match(/^(?:\.\.\/\.\.\/kernel\/node\/|\.\/)([a-z]+\.ts)$/);
  if(spec.startsWith('../../kernel/node/')||(k&&kernelSpecifiers[k[1]]&&!local[k[1]])){if(!k||!kernelSpecifiers[k[1]])throw Error('Unknown kernel import '+spec);return a+kernelSpecifiers[k[1]]+b;}
  if(spec.startsWith('./')){const name=spec.slice(2);if(!local[name])throw Error('Unknown local import '+spec);return a+local[name]+b;}
  if(spec.startsWith('.'))throw Error('Packs may only import the kernel or their own files: '+spec);
  return all;
 });
}
// PHP twins: the kernel goes to almachaab-app/src/Growth (autoloaded as Alma\Growth), each pack to almachaab-app/growth-modules/<id>.
const phpKernelFiles={...Object.fromEntries(['Kernel.php','Queue.php','Api.php','Route.php','Budget.php','Time.php','Signatures.php','Workflow.php','Bridge.php'].filter(n=>existsSync(join(kernel,'php',n))).map(n=>['almachaab-app/src/Growth/'+n,readFileSync(join(kernel,'php',n),'utf8')])),
 'almachaab-app/src/Api/GrowthModulesApi.php':readFileSync(join(kernel,'php','GrowthModulesApi.php'),'utf8'),
 'public_html/growth-console.html':readFileSync(join(kernel,'console.html'),'utf8'),'public_html/growth-document.html':readFileSync(join(kernel,'document.html'),'utf8')};
// In a kit the kernel follows the client's module selection for optional integrations (see setIntegrationCheck).
const kitIntegration="\n// Generated: optional integrations follow this client's enabled modules.\nimport {clientModuleEnabled} from '@/lib/growth-modules';\nsetIntegrationCheck(clientModuleEnabled);\n";
const kernelFiles=Object.fromEntries(Object.entries(kernelTargets).map(([from,to])=>{const raw=readFileSync(join(kernel,from),'utf8');return [to,from.endsWith('.ts')?rewrite(raw)+(from==='node/kernel.ts'?kitIntegration:''):raw];}));
const required=['id','version','title','solutions','permission','node','php','story','adminLabel','acceptance','dataClasses','connections'];
const connectionById=new Map(kitConnections.map(c=>[c.id,c]));
const packs={},meta=[];
for(const id of readdirSync(modules).filter(n=>existsSync(join(modules,n,'module.json'))).sort()){
 const dir=join(modules,id),m=JSON.parse(readFileSync(join(dir,'module.json'),'utf8'));
 for(const k of required)if(m[k]===undefined)throw Error(`${id}/module.json is missing ${k}`);
 if(m.partialSolutions!==undefined&&(typeof m.partialSolutions!=='object'||Array.isArray(m.partialSolutions)||Object.entries(m.partialSolutions).some(([k,v])=>!m.solutions.includes(k)||typeof v!=='string'||!v.trim())))throw Error(`${id}/module.json partialSolutions must describe listed solutions`);
 if(m.id!==id||!/^[a-z][a-z0-9-]{1,40}$/.test(id))throw Error('Pack ID must match its folder: '+id);
 // Connections are what the client's host or provider account must supply (lib/kit-connections.ts). A scheduled command
 // needs the scheduler, a webhook needs a connection whose callbacks are verified, and every environment variable a
 // scheduled command reads must belong to a declared connection.
 if(!Array.isArray(m.connections)||new Set(m.connections).size!==m.connections.length||m.connections.some(c=>!connectionById.has(c)))throw Error(`${id}/module.json connections must be unique ids from lib/kit-connections.ts`);
 if((m.scheduled??[]).length&&!m.connections.includes('automation.scheduler'))throw Error(`${id}/module.json schedules commands but does not declare automation.scheduler`);
 if(m.webhook&&!m.connections.some(c=>connectionById.get(c).inbound))throw Error(`${id}/module.json receives webhooks but declares no inbound connection`);
 {const declared=new Set(m.connections.flatMap(c=>{const s=connectionById.get(c).settings;return [...s.node,...s.php];}));
  for(const job of m.scheduled??[])for(const v of Object.values(job.env??{}))if(!declared.has(v))throw Error(`${id}/module.json scheduled ${job.command} reads ${v}, which no declared connection provides`);}
 const local={'store.ts':`./growth-${id}-store`,'api.ts':`./growth-${id}-api`};
 const files={[`src/lib/growth-${id}-store.ts`]:rewrite(readFileSync(join(dir,'store.ts'),'utf8'),local),[`src/lib/growth-${id}-api.ts`]:rewrite(readFileSync(join(dir,'api.ts'),'utf8'),local)};
 files[`src/app/api/admin/${id}/route.ts`]=`import '@/lib/growth-integrations';\nimport {can,cmsActor,isAdmin} from '@/lib/auth';\nimport {requireClientModule} from '@/lib/growth-modules';\nimport {adminHandlers} from '@/lib/growth-kernel-http';\nimport {api,store} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nconst handlers=adminHandlers(api,{store,requireClientModule,can:(permission:string)=>can(permission as Parameters<typeof can>[0]),isAdmin,cmsActor});\nexport async function GET(req:Request){return handlers.GET(req);}\nexport async function POST(req:Request){return handlers.POST(req);}\n`;
 if(m.public)files[`src/app/api/${id}/route.ts`]=`import '@/lib/growth-integrations';\nimport {requireClientModule} from '@/lib/growth-modules';\nimport {publicHandlers} from '@/lib/growth-kernel-http';\nimport {api,store} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nconst handlers=publicHandlers(api,{store,requireClientModule,limit:(s,scope,now,max)=>s.consumeLimit(scope,now,max)});\nexport async function GET(req:Request){return handlers.GET(req);}\nexport async function POST(req:Request){return handlers.POST(req);}\n`;
 // Provider callbacks need the exact raw body for signature checks, so they bypass the JSON handlers.
 if(m.webhook)files[`src/app/api/${id}/webhook/route.ts`]=`import '@/lib/growth-integrations';\nimport {requireClientModule} from '@/lib/growth-modules';\nimport {store,webhook} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nexport async function POST(req:Request){const disabled=requireClientModule('${id}');if(disabled)return disabled;return webhook(req,store(),process.env);}\n`+(m.webhookGet?`export async function GET(req:Request){const disabled=requireClientModule('${id}');if(disabled)return disabled;return webhookGet(req,process.env);}\n`:'');
 if(m.webhookGet)files[`src/app/api/${id}/webhook/route.ts`]=files[`src/app/api/${id}/webhook/route.ts`].replace('import {store,webhook}','import {store,webhook,webhookGet}');
 const phpFiles={};
 if(existsSync(join(dir,'php/Pack.php'))){
  const api=(await import(pathToFileURL(join(dir,'api.ts')).href)).api,storeModule=await import(pathToFileURL(join(dir,'store.ts')).href);
  if(api.module!==id)throw Error(id+' api.ts declares module '+api.module);
  phpFiles[`almachaab-app/growth-modules/${id}/contract.json`]=JSON.stringify(moduleContract(api,storeModule),null,1)+String.fromCharCode(10);
  phpFiles[`almachaab-app/growth-modules/${id}/Pack.php`]=readFileSync(join(dir,'php/Pack.php'),'utf8');
  // Scheduled commands run from cron as "scheduler": they must exist, be staff (not owner) commands, and take body
  // fields only from named environment variables.
  for(const job of m.scheduled??[]){const c=api.commands[job?.command];
   if(!c||c.owner||typeof job.every!=='string'||typeof job.purpose!=='string'||Object.entries(job.env??{}).some(([f,v])=>!c.fields.includes(f)||!/^[A-Z][A-Z0-9_]{2,63}$/.test(String(v))))throw Error(id+'/module.json has an invalid scheduled command '+String(job?.command));}
  if(/not yet implemented/i.test(m.php))throw Error(id+'/module.json still says PHP is not implemented although php/Pack.php exists');
 }
 const sha=digest(JSON.stringify(Object.fromEntries(Object.entries({...files,...phpFiles}).map(([p,s])=>[p,digest(s)]))));
 packs[id]={version:m.version,sha256:sha,files,phpFiles};
 meta.push({id,version:m.version,title:m.title,solutions:m.solutions,partialSolutions:m.partialSolutions??{},permission:m.permission,node:m.node,php:m.php,story:m.story,adminLabel:m.adminLabel,publicLabel:m.public?m.publicLabel:null,public:!!m.public,acceptance:m.acceptance,dataClasses:m.dataClasses,optional:m.optional??[],connections:m.connections,webhook:!!m.webhook,webhookGet:!!m.webhookGet,scheduled:(m.scheduled??[]).map(j=>({command:j.command,every:j.every,purpose:j.purpose,env:j.env??{}})),phpReady:Object.keys(phpFiles).length>0,sha256:sha});
}
const kernelSha=digest(JSON.stringify(Object.fromEntries(Object.entries(kernelFiles).map(([p,s])=>[p,digest(s)]))));
const phpKernelSha=digest(JSON.stringify(Object.fromEntries(Object.entries(phpKernelFiles).map(([p,s])=>[p,digest(s)]))));
const header=name=>`// GENERATED by scripts/generate-client-module-packs.mjs (${name}). Do not edit.\n`;
const metaOut=header('metadata')+`export const clientModulePackIds=${JSON.stringify(meta.map(m=>m.id))} as const;\nexport type ClientModulePackId=typeof clientModulePackIds[number];\nexport const clientModulePackMeta=${JSON.stringify(meta)} as const;\nexport const clientModuleKernelSha256=${JSON.stringify(kernelSha)};\nexport const clientModulePhpKernelSha256=${JSON.stringify(phpKernelSha)};\n`;
const sourceOut=header('sources')+`export const clientModuleKernelFiles:Record<string,string>=${JSON.stringify(kernelFiles)};\nexport const clientModulePhpKernelFiles:Record<string,string>=${JSON.stringify(phpKernelFiles)};\nexport const clientModulePackSources:Record<string,{version:string;sha256:string;files:Record<string,string>;phpFiles:Record<string,string>}>=${JSON.stringify(packs)};\n`;
const targets=[[resolve(root,'lib/client-module-packs-meta.generated.ts'),metaOut],[resolve(root,'lib/client-module-packs.generated.ts'),sourceOut]];
if(process.argv.includes('--check')){for(const [t,o] of targets)if(!existsSync(t)||readFileSync(t,'utf8')!==o)throw Error('Client module packs are stale; regenerate them.');console.log(`Client module packs are current: ${meta.length} packs, ${meta.filter(m=>m.phpReady).length} with PHP twins.`);}
else{for(const [t,o] of targets)writeFileSync(t,o);console.log(`Client module packs written: ${meta.length} packs, ${meta.filter(m=>m.phpReady).length} with PHP twins.`);}
