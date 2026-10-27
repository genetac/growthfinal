#!/usr/bin/env node
/** Static, interactive preview of the generic loyalty / CRM admin screens.
 * Bundles the real kit components from an installed Node kit folder (with the
 * adapter-4 overlays applied) and replaces the server with an in-memory
 * stand-in built from the kit's own pure logic.
 * Usage: node presentation-demos/build-engagement-preview.mjs --kit <installed kit dir> --out <file.html> */
import {build} from 'esbuild';import {readFileSync,writeFileSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)),arg=n=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:null;};
const kit=resolve(arg('--kit')||'.'),out=resolve(arg('--out')||'engagement-preview.html');
const alias={name:'kit-alias',setup(b){b.onResolve({filter:/^@\//},a=>({path:resolveFile(resolve(kit,'src',a.path.slice(2)))}));b.onResolve({filter:/^(react|react-dom)(\/.*)?$/},a=>({path:require_(a.path)}));}};
import {createRequire} from 'node:module';import {existsSync} from 'node:fs';
const req=createRequire(resolve(kit,'package.json'));const require_=p=>req.resolve(p);
function resolveFile(p){for(const ext of ['','.ts','.tsx','.css','/index.ts','/index.tsx'])if(existsSync(p+ext)&&!p.endsWith('/'))try{if(readFileSync(p+ext))return p+ext;}catch{}throw Error('Cannot resolve '+p);}
const result=await build({entryPoints:[resolve(here,'engagement-preview/entry.tsx')],bundle:true,write:false,minify:true,format:'iife',platform:'browser',jsx:'automatic',outdir:resolve(here,'.out'),define:{'process.env.NODE_ENV':'"production"'},plugins:[alias],loader:{'.css':'css'},logLevel:'warning'});
const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
const css=['src/app/globals.css','src/app/admin/admin.css','src/app/admin/admin-shell.css'].map(f=>existsSync(resolve(kit,f))?readFileSync(resolve(kit,f),'utf8'):'').join('\n')+(result.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'');
const html=`<!DOCTYPE html><html lang="lt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lojalumas ir klientai bet kokiai veiklai — peržiūra</title><style>${css.replace(/@import[^;]+;/g,'')}
body{margin:0}.preview-banner{margin-bottom:14px}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
writeFileSync(out,html);console.log(`Wrote ${out} (${Math.round(html.length/1024)} KiB)`);
