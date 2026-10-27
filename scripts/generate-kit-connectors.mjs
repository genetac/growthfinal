#!/usr/bin/env node
// Measure the Broader kit connectors from the latest Node and Getspace kits in the registry.
// Usage: node --experimental-strip-types scripts/generate-kit-connectors.mjs
//          [--node-source almachaab-website-v1.12.0-rc.15.zip] [--php-source almachaab-getspace-upload-v1.12.0-rc.15.zip] [--check]
// The optional upstream archives (verified against the registry hashes) let the
// comparison treat the original project's version of an adapter override as
// unchanged. Kit databases, uploads and seeds are never read into the manifest.
import {readFileSync,writeFileSync,mkdtempSync,rmSync,readdirSync,statSync,existsSync} from 'node:fs';
import {join,relative,dirname,normalize,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {kitConnectorDefinitions,assignNodeFile,assignPhp,splitPhpMethods,declaredDependencies} from '../lib/kit-connectors.ts';

const root=join(dirname(fileURLToPath(import.meta.url)),'..'),out=join(root,'lib/kit-connectors.generated.json');
const args=process.argv.slice(2),arg=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:null;};
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const registry=JSON.parse(readFileSync(join(root,'public/client-kits/registry.json'),'utf8'));
const latest=target=>registry.packages.filter(p=>p.target===target).sort((a,b)=>b.adapterVersion-a.adapterVersion)[0];
const nodePkg=latest('node-app'),phpPkg=latest('getspace-php');
const work=mkdtempSync(join(tmpdir(),'kit-connectors-'));
function extract(zip,expected,label){const bytes=readFileSync(zip);if(sha(bytes)!==expected)throw Error(`${label}: SHA-256 does not match the registry.`);const dir=mkdtempSync(join(work,'x-'));const r=spawnSync('unzip',['-q','-o',zip,'-d',dir],{encoding:'utf8'});if(r.status!==0)throw Error(`${label}: unzip failed ${r.stderr}`);return dir;}
function walk(dir,base=dir,acc=[]){for(const name of readdirSync(dir)){const p=join(dir,name);const s=statSync(p);if(s.isDirectory())walk(p,base,acc);else acc.push(relative(base,p).split(sep).join('/'));}return acc;}
function findRoot(dir,probe){const hit=walk(dir).find(p=>p.endsWith(probe));if(!hit)throw Error(`Cannot find ${probe}`);return join(dir,hit.slice(0,hit.length-probe.length));}
const CLIENT=/Alma\b(?!\\)|Chaab|almachaab|biliard|billiard/;
const clientSpecific=(text)=>CLIENT.test(text.replace(/namespace Alma;|Alma\\/g,''));

try{
 const nodeKit=extract(join(root,'public/client-kits',nodePkg.file),nodePkg.sha256,'Node kit');
 const phpKit=extract(join(root,'public/client-kits',phpPkg.file),phpPkg.sha256,'PHP kit');
 const nodeSrcZip=arg('--node-source'),phpSrcZip=arg('--php-source');
 const nodeUp=nodeSrcZip?findRoot(extract(nodeSrcZip,nodePkg.sourceSha256,'Node source'),'src/app/layout.tsx'):null;
 const phpUp=phpSrcZip?findRoot(extract(phpSrcZip,phpPkg.sourceSha256,'PHP source'),'almachaab-app/routes.php'):null;
 const nodeSums=JSON.parse(readFileSync(join(nodeKit,'SOURCE-CHECKSUMS.json'),'utf8')),phpSums=JSON.parse(readFileSync(join(phpKit,'SOURCE-CHECKSUMS.json'),'utf8'));
 const upstream=(sums,upRoot,path)=>sums.preservedFiles[path]||(upRoot&&existsSync(join(upRoot,path))?sha(readFileSync(join(upRoot,path))):null);

 // ---------- Node: files, import graph, models, packages
 const nodeFiles=walk(join(nodeKit,'src'),nodeKit).sort();
 const owner=new Map(nodeFiles.map(f=>[f,assignNodeFile(f)]));
 const edges=new Map(),add=(a,b,kind,runtime,why)=>{if(!a||!b||a===b)return;const k=`${a}>${b}`;const e=edges.get(k)||{id:b,from:a,kinds:new Set(),runtimes:new Set(),evidence:new Set()};e.kinds.add(kind);e.runtimes.add(runtime);e.evidence.add(why);edges.set(k,e);};
 const resolve=(from,spec)=>{let base;if(spec.startsWith('@/'))base='src/'+spec.slice(2);else if(spec.startsWith('.'))base=normalize(join(dirname(from),spec)).split(sep).join('/');else return null;for(const ext of ['','.ts','.tsx','.css','/index.ts','/index.tsx'])if(owner.has(base+ext))return base+ext;return null;};
 const schema=readFileSync(join(nodeKit,'prisma/schema.prisma'),'utf8'),models=[...schema.matchAll(/^model (\w+)/gm)].map(m=>m[1]);
 const modelUse=new Map(),pkgUse=new Map(),put=(map,k,v)=>{if(!map.has(k))map.set(k,new Set());map.get(k).add(v);};
 const nodeText=new Map();
 for(const f of nodeFiles){if(!/\.(tsx?|mts|mjs|css)$/.test(f))continue;const text=readFileSync(join(nodeKit,f),'utf8');nodeText.set(f,text);const a=owner.get(f);
  for(const m of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)){const spec=m[1],r=resolve(f,spec);
   if(!r){if(!spec.startsWith('.')&&!spec.startsWith('@/')&&a)put(pkgUse,a,spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0]);continue;}
   const b=owner.get(r);add(a,b,r.startsWith('src/lib/')||r.includes('/api/')?'code':'component','node',`${f} → ${r}`);}
  for(const model of models)if(new RegExp(`\\bdb\\.${model[0].toLowerCase()+model.slice(1)}\\b`).test(text)&&a)put(modelUse,a,model);}

 // ---------- PHP: classes, routes, per-method hashes and references
 const app=join(phpKit,'almachaab-app'),phpFiles=walk(join(app,'src'),phpKit).filter(f=>f.endsWith('.php')).sort();
 const cls=new Map(phpFiles.map(f=>[f.split('/').pop().slice(0,-4),f]));
 const routeText=readFileSync(join(app,'routes.php'),'utf8')+readFileSync(join(app,'src/Router.php'),'utf8');
 const routes=[...routeText.matchAll(/R::add\('(\w+)',\s*'#\^(.+?)\$#',\s*'(\w+::\w+)'\)/g),...routeText.matchAll(/\['(\w+)',\s*'#\^(.+?)\$#',\s*'(\w+::\w+)'\]/g)].map(m=>({method:m[1],path:m[2].replace(/\\\//g,'/'),handler:m[3],owner:assignPhp(m[3])}));
 const phpApiMethods={},phpApiUpstreamMethods={},handlerHash={},methodOwner=new Map();
 for(const [name,f] of cls){if(!name.endsWith('Api'))continue;const methods=splitPhpMethods(readFileSync(join(phpKit,f),'utf8'));phpApiMethods[f]=Object.fromEntries(Object.entries(methods).map(([m,b])=>[m,sha(b)]));
  if(phpUp&&existsSync(join(phpUp,f)))phpApiUpstreamMethods[f]=Object.fromEntries(Object.entries(splitPhpMethods(readFileSync(join(phpUp,f),'utf8'))).map(([m,b])=>[m,sha(b)]));
  for(const [m,b] of Object.entries(methods)){const id=assignPhp(`${name}::${m}`);if(id){methodOwner.set(`${name}::${m}`,id);handlerHash[`${name}::${m}`]=[id,phpApiMethods[f][m]];}
   if(id)for(const ref of new Set([...b.matchAll(/\b([A-Z][A-Za-z]+)::/g)].map(x=>x[1])))if(cls.has(ref)&&!ref.endsWith('Api'))add(id,assignPhp(ref),'code','php',`${name}::${m} → ${ref}`);}}
 const phpOwner=new Map([...cls].filter(([n])=>!n.endsWith('Api')).map(([n])=>[n,assignPhp(n)]));
 for(const [name,id] of phpOwner){const text=readFileSync(join(phpKit,cls.get(name)),'utf8');for(const ref of new Set([...text.matchAll(/\b([A-Z][A-Za-z]+)::/g)].map(x=>x[1])))if(phpOwner.has(ref))add(id,phpOwner.get(ref),'code','php',`${name} → ${ref}`);}

 // ---------- assemble
 const nodeOverrides=new Set(nodeSums.adapterOverrides),phpOverrides=new Set(phpSums.adapterOverrides);
 const file=(kitRoot,sums,upRoot,overrides,path,text)=>({path,sha256:sha(readFileSync(join(kitRoot,path))),upstreamSha256:upstream(sums,upRoot,path),override:overrides.has(path),clientSpecific:clientSpecific(text??readFileSync(join(kitRoot,path),'utf8'))});
 const routeOf=f=>'/'+f.replace(/^src\/app\//,'').replace(/\/(route\.ts|page\.tsx)$|^(route\.ts|page\.tsx)$/,'');
 const connectors=kitConnectorDefinitions.map(def=>{
  const mine=nodeFiles.filter(f=>owner.get(f)===def.id);
  const deps=[...edges.values()].filter(e=>e.from===def.id).sort((a,b)=>a.id.localeCompare(b.id)).map(e=>({id:e.id,kind:e.kinds.has('code')?'code':'component',runtimes:[...e.runtimes].sort(),evidence:[...e.evidence].sort().slice(0,12)}));
  return {id:def.id,title:def.title,layer:def.layer,host:!!def.host,structural:!!def.structural,catalog:def.catalog,note:def.note||'',declared:declaredDependencies(def.id),
   node:{files:mine.map(f=>file(nodeKit,nodeSums,nodeUp,nodeOverrides,f,nodeText.get(f))),routes:[...new Set(mine.filter(f=>/\/(route\.ts|page\.tsx)$/.test(f)).map(routeOf))].sort(),models:[...(modelUse.get(def.id)||[])].sort(),packages:[...(pkgUse.get(def.id)||[])].sort()},
   php:{classFiles:[...phpOwner].filter(([,id])=>id===def.id).map(([n])=>file(phpKit,phpSums,phpUp,phpOverrides,cls.get(n))).sort((a,b)=>a.path.localeCompare(b.path)),routes:routes.filter(r=>r.owner===def.id).map(r=>`${r.method} ${r.path}`),handlers:Object.fromEntries(Object.entries(handlerHash).filter(([,v])=>v[0]===def.id).map(([h,v])=>[h,v[1]]).sort())},
   dependsOn:deps};});
 const manifest={schemaVersion:1,generatedFrom:{release:registry.release,node:{kit:nodePkg.file,sha256:nodePkg.sha256,upstream:nodeUp?nodePkg.sourceArchive:null},php:{kit:phpPkg.file,sha256:phpPkg.sha256,upstream:phpUp?phpPkg.sourceArchive:null}},
  boundary:'Measured static source coupling of the sanitized reference kits. Not an installation, configuration, provider or deployment record.',
  excluded:['db/','almachaab-app/data/','uploads/','seed-uploads/','public_html exported assets','node_modules/'],
  connectors,phpApiMethods,phpApiUpstreamMethods,
  unassigned:{node:nodeFiles.filter(f=>!owner.get(f)),php:[...phpOwner].filter(([,id])=>!id).map(([n])=>n).concat(routes.filter(r=>!r.owner).map(r=>r.handler))}};
 const json=JSON.stringify(manifest,null,1)+'\n';
 if(args.includes('--check')){const current=existsSync(out)?readFileSync(out,'utf8'):'';if(current!==json){console.error('kit-connectors.generated.json is stale: rerun the generator.');process.exitCode=1;}else console.log('kit-connectors.generated.json is current.');}
 else{writeFileSync(out,json);console.log(`Wrote ${relative(root,out)}: ${connectors.length} connectors, ${nodeFiles.length} Node files, ${phpFiles.length} PHP files, ${routes.length} PHP routes.`);}
 if(manifest.unassigned.node.length||manifest.unassigned.php.length)console.warn('Unassigned:',manifest.unassigned);
}finally{rmSync(work,{recursive:true,force:true});}
