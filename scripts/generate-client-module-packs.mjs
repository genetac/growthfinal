// Packs every client-runtime-adapters/modules/<id> pack and the shared Node kernel into digest-checked generated sources.
// Metadata goes to a small file the backbone/catalog import; sources go to a separate file only the builder imports.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),modules=join(root,'client-runtime-adapters/modules'),kernel=join(root,'client-runtime-adapters/kernel');
const digest=v=>createHash('sha256').update(v).digest('hex');
const kernelTargets={'node/kernel.ts':'src/lib/growth-kernel.ts','node/time.ts':'src/lib/growth-kernel-time.ts','node/http.ts':'src/lib/growth-kernel-http.ts','node/runtime.ts':'src/lib/growth-kernel-runtime.ts','node/queue.ts':'src/lib/growth-kernel-queue.ts','node/budget.ts':'src/lib/growth-kernel-budget.ts','node/signatures.ts':'src/lib/growth-kernel-signatures.ts','console.html':'public/growth-console.html','document.html':'public/growth-document.html'};
const kernelSpecifiers={'kernel.ts':'./growth-kernel','time.ts':'./growth-kernel-time','http.ts':'./growth-kernel-http','runtime.ts':'./growth-kernel-runtime','queue.ts':'./growth-kernel-queue','budget.ts':'./growth-kernel-budget','signatures.ts':'./growth-kernel-signatures'};
function rewrite(source,local={}){
 return source.replace(/((?:from|import)\s*\(?\s*')([^']+)(')/g,(all,a,spec,b)=>{
  const k=spec.match(/^(?:\.\.\/\.\.\/kernel\/node\/|\.\/)([a-z]+\.ts)$/);
  if(spec.startsWith('../../kernel/node/')||(k&&kernelSpecifiers[k[1]]&&!local[k[1]])){if(!k||!kernelSpecifiers[k[1]])throw Error('Unknown kernel import '+spec);return a+kernelSpecifiers[k[1]]+b;}
  if(spec.startsWith('./')){const name=spec.slice(2);if(!local[name])throw Error('Unknown local import '+spec);return a+local[name]+b;}
  if(spec.startsWith('.'))throw Error('Packs may only import the kernel or their own files: '+spec);
  return all;
 });
}
const kernelFiles=Object.fromEntries(Object.entries(kernelTargets).map(([from,to])=>{const raw=readFileSync(join(kernel,from),'utf8');return [to,from.endsWith('.ts')?rewrite(raw):raw];}));
const required=['id','version','title','solutions','permission','node','php','story','adminLabel','acceptance','dataClasses'];
const packs={},meta=[];
for(const id of readdirSync(modules).filter(n=>existsSync(join(modules,n,'module.json'))).sort()){
 const dir=join(modules,id),m=JSON.parse(readFileSync(join(dir,'module.json'),'utf8'));
 for(const k of required)if(m[k]===undefined)throw Error(`${id}/module.json is missing ${k}`);
 if(m.id!==id||!/^[a-z][a-z0-9-]{1,40}$/.test(id))throw Error('Pack ID must match its folder: '+id);
 const local={'store.ts':`./growth-${id}-store`,'api.ts':`./growth-${id}-api`};
 const files={[`src/lib/growth-${id}-store.ts`]:rewrite(readFileSync(join(dir,'store.ts'),'utf8'),local),[`src/lib/growth-${id}-api.ts`]:rewrite(readFileSync(join(dir,'api.ts'),'utf8'),local)};
 files[`src/app/api/admin/${id}/route.ts`]=`import {can,cmsActor,isAdmin} from '@/lib/auth';\nimport {requireClientModule} from '@/lib/growth-modules';\nimport {adminHandlers} from '@/lib/growth-kernel-http';\nimport {api,store} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nconst handlers=adminHandlers(api,{store,requireClientModule,can:(permission:string)=>can(permission as Parameters<typeof can>[0]),isAdmin,cmsActor});\nexport async function GET(req:Request){return handlers.GET(req);}\nexport async function POST(req:Request){return handlers.POST(req);}\n`;
 if(m.public)files[`src/app/api/${id}/route.ts`]=`import {requireClientModule} from '@/lib/growth-modules';\nimport {publicHandlers} from '@/lib/growth-kernel-http';\nimport {api,store} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nconst handlers=publicHandlers(api,{store,requireClientModule,limit:(s,scope,now,max)=>s.consumeLimit(scope,now,max)});\nexport async function GET(req:Request){return handlers.GET(req);}\nexport async function POST(req:Request){return handlers.POST(req);}\n`;
 // Provider callbacks need the exact raw body for signature checks, so they bypass the JSON handlers.
 if(m.webhook)files[`src/app/api/${id}/webhook/route.ts`]=`import {requireClientModule} from '@/lib/growth-modules';\nimport {store,webhook} from '@/lib/growth-${id}-api';\nexport const dynamic='force-dynamic';\nexport const runtime='nodejs';\nexport async function POST(req:Request){const disabled=requireClientModule('${id}');if(disabled)return disabled;return webhook(req,store(),process.env);}\n`+(m.webhookGet?`export async function GET(req:Request){const disabled=requireClientModule('${id}');if(disabled)return disabled;return webhookGet(req,process.env);}\n`:'');
 if(m.webhookGet)files[`src/app/api/${id}/webhook/route.ts`]=files[`src/app/api/${id}/webhook/route.ts`].replace('import {store,webhook}','import {store,webhook,webhookGet}');
 const sha=digest(JSON.stringify(Object.fromEntries(Object.entries(files).map(([p,s])=>[p,digest(s)]))));
 packs[id]={version:m.version,sha256:sha,files};
 meta.push({id,version:m.version,title:m.title,solutions:m.solutions,permission:m.permission,node:m.node,php:m.php,story:m.story,adminLabel:m.adminLabel,publicLabel:m.public?m.publicLabel:null,public:!!m.public,acceptance:m.acceptance,dataClasses:m.dataClasses,optional:m.optional??[],sha256:sha});
}
const kernelSha=digest(JSON.stringify(Object.fromEntries(Object.entries(kernelFiles).map(([p,s])=>[p,digest(s)]))));
const header=name=>`// GENERATED by scripts/generate-client-module-packs.mjs (${name}). Do not edit.\n`;
const metaOut=header('metadata')+`export const clientModulePackIds=${JSON.stringify(meta.map(m=>m.id))} as const;\nexport type ClientModulePackId=typeof clientModulePackIds[number];\nexport const clientModulePackMeta=${JSON.stringify(meta)} as const;\nexport const clientModuleKernelSha256=${JSON.stringify(kernelSha)};\n`;
const sourceOut=header('sources')+`export const clientModuleKernelFiles:Record<string,string>=${JSON.stringify(kernelFiles)};\nexport const clientModulePackSources:Record<string,{version:string;sha256:string;files:Record<string,string>}>=${JSON.stringify(packs)};\n`;
const targets=[[resolve(root,'lib/client-module-packs-meta.generated.ts'),metaOut],[resolve(root,'lib/client-module-packs.generated.ts'),sourceOut]];
if(process.argv.includes('--check')){for(const [t,o] of targets)if(!existsSync(t)||readFileSync(t,'utf8')!==o)throw Error('Client module packs are stale; regenerate them.');console.log(`Client module packs are current: ${meta.length} packs.`);}
else{for(const [t,o] of targets)writeFileSync(t,o);console.log(`Client module packs written: ${meta.length} packs.`);}
