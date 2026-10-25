import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';
test('public egress Python socket/security matrix',{timeout:105000},()=>{
 const args=['-m','unittest','discover','-s','scrapling-service/tests','-p','test_security_f06.py'];
 let run=spawnSync(process.env.PYTHON||'python3',args,{encoding:'utf8',timeout:90000});if(run.error?.code==='ENOENT'&&!process.env.PYTHON)run=spawnSync('python',args,{encoding:'utf8',timeout:90000});
 assert.equal(run.status,0,(run.stdout||'')+(run.stderr||'')+(run.error?.message||''));assert.match(run.stderr,/Ran \d+ tests/);
});
