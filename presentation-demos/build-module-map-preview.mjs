#!/usr/bin/env node
/** Static, interactive preview of the Module map (modules & prices per business type).
 * Bundles the real admin components and pure libraries; /api/module-pricing is answered
 * in the browser. Usage: node presentation-demos/build-module-map-preview.mjs --out <file.html> */
import {build} from 'esbuild';import {readFileSync,writeFileSync,existsSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'..'),i=process.argv.indexOf('--out'),out=resolve(i>0?process.argv[i+1]:'module-map-preview.html');
const resolveFile=p=>{for(const e of ['','.ts','.tsx','/index.ts','/index.tsx'])if(existsSync(p+e)&&!p.endsWith('/')&&(e||/\.[a-z]+$/.test(p)))return p+e;throw Error('Cannot resolve '+p);};
const alias={name:'alias',setup(b){b.onResolve({filter:/^@\//},a=>({path:resolveFile(resolve(root,a.path.slice(2)))}));b.onResolve({filter:/^next\/link$/},()=>({path:resolve(here,'module-map-preview/next-link.tsx')}));}};
const r=await build({entryPoints:[resolve(here,'module-map-preview/entry.tsx')],bundle:true,write:false,minify:true,format:'iife',platform:'browser',jsx:'automatic',outdir:resolve(here,'.out'),define:{'process.env.NODE_ENV':'"production"'},plugins:[alias],loader:{'.css':'css','.json':'json'},logLevel:'warning'});
const js=r.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
const css=['app/admin/module-lab.css','app/admin/kit-connectors.css'].map(f=>readFileSync(resolve(root,f),'utf8')).join('\n');
const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Module map — modules and prices per business type</title><style>
body{margin:0;background:#f5f7f3;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#233b32}
.cui-primary,.cui-secondary{font:inherit;font-size:13px;font-weight:600;border-radius:9px;padding:9px 14px;cursor:pointer;border:1px solid #244d39}
.cui-primary{background:#244d39;color:#fff}.cui-secondary{background:#fff;color:#244d39}.cui-primary:disabled,.cui-secondary:disabled{opacity:.5;cursor:default}
.cui-message.error{background:#fdecea;border:1px solid #f1c4bf;color:#8f2f25;border-radius:10px;padding:10px 12px;font-size:13px}
.mm-banner{max-width:1600px;margin:16px auto 0;padding:10px 14px;border-radius:10px;background:#eef5ee;border:1px solid #cfe3cf;font-size:13px;box-sizing:border-box}
${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
writeFileSync(out,html);console.log(`Wrote ${out} (${Math.round(html.length/1024)} KiB)`);
