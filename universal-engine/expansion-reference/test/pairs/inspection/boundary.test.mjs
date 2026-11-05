import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const script=fileURLToPath(new URL('../../../scripts/inspect-growthfinal.mjs',import.meta.url));
test('missing checkout files and missing arguments have clear nonzero results',()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-inspect-'));try{
  const result=spawnSync(process.execPath,[script,dir],{encoding:'utf8'});assert.equal(result.status,1);assert.equal(JSON.parse(result.stdout).files.filter(x=>x.status==='missing').length,6);
  assert.equal(spawnSync(process.execPath,[script],{encoding:'utf8'}).status,2);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
