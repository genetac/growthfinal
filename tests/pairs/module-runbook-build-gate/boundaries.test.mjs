import test from 'node:test';import assert from 'node:assert/strict';import {appendFileSync,existsSync} from 'node:fs';import {join} from 'node:path';import {fixture} from './helpers.mjs';
test('a changed runbook with stale generated output stops the build before compilation',t=>{
 const {root,run}=fixture(t);appendFileSync(join(root,'docs/current/MODULE-IMPLEMENTATION-RUNBOOK.md'),'\nA changed source line.\n');const result=run();assert.notEqual(result.status,0);assert.match(result.stderr,/Module runbook plan is stale/);assert.equal(existsSync(join(root,'build-ran')),false);assert.equal(existsSync(join(root,'artifact-validated')),false);
});
