import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const script=fileURLToPath(new URL('../../../scripts/inspect-growthfinal.mjs',import.meta.url));
test('read-only compatibility inspection reports changed files without changing the checkout',()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-inspect-'));
 const paths=['AGENTS.md','lib/solution-catalog.ts','client-runtime-adapters/kernel/node/runtime.ts','client-runtime-adapters/modules/inventory/module.json','client-runtime-adapters/modules/operations/module.json','scripts/generate-client-module-packs.mjs'];
 try{
  for(const p of paths){mkdirSync(dirname(join(dir,p)),{recursive:true});writeFileSync(join(dir,p),'synthetic fixture\n');}
  const report=JSON.parse(execFileSync(process.execPath,[script,dir],{encoding:'utf8'}));assert.equal(report.readOnly,true);assert.equal(report.files.length,6);assert.ok(report.files.every(x=>x.status==='changed-review-required'));
  for(const p of paths)assert.equal(readFileSync(join(dir,p),'utf8'),'synthetic fixture\n');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
