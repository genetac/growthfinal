// The imported Universal Engine component (universal-engine/) and its expansion-kit reference keep passing their own
// suites from inside this repository, on this platform. Install the component's pinned dependencies first:
//   npm --prefix universal-engine ci --ignore-scripts
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../../universal-engine/',import.meta.url));
// The child runs its own test runner, so the parent's runner context must not leak into it.
const env={...process.env};delete env.NODE_TEST_CONTEXT;
const run=(cwd,args)=>{const r=spawnSync(process.execPath,args,{cwd,env,encoding:'utf8',timeout:600_000});const out=r.stdout+r.stderr;
 const n=k=>Number((out.match(new RegExp('^\\u2139 '+k+' (\\d+)','m'))??[])[1]);return {status:r.status,tests:n('tests'),pass:n('pass'),fail:n('fail'),out};};

test('the engine suite and the expansion-kit reference suite pass inside the repository',()=>{
 assert.ok(existsSync(root+'node_modules/pg'),'install the component first: npm --prefix universal-engine ci --ignore-scripts');
 const engine=run(root,['--test','--test-concurrency=1','test/*.test.mjs']);
 assert.equal(engine.fail,0,engine.out.slice(-3000));assert.equal(engine.status,0);assert.ok(engine.tests>=57,'all engine tests ran: '+engine.tests);
 const kit=run(root+'expansion-reference/',['--test']);
 assert.equal(kit.fail,0,kit.out.slice(-3000));assert.equal(kit.status,0);assert.ok(kit.tests>=184,'all kit tests ran: '+kit.tests);
});
