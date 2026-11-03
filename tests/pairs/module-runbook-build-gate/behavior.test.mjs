import test from 'node:test';import assert from 'node:assert/strict';import {existsSync} from 'node:fs';import {join} from 'node:path';import {fixture} from './helpers.mjs';
test('the verified build proceeds when the exact runbook projection is current',t=>{
 const {root,run}=fixture(t),result=run();assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/Module runbook plan is current: 61 cards/);assert.ok(existsSync(join(root,'build-ran')));assert.ok(existsSync(join(root,'artifact-validated')));
});
