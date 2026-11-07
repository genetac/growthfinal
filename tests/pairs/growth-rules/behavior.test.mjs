import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('current module packs pass the Growth Rules scan', () => {
 const windows = process.platform === 'win32';
 const run = spawnSync(windows ? 'npm.cmd' : 'npm', ['run', 'verify:growth-rules'], {
  shell: windows, encoding: 'utf8', timeout: 30_000,
 });
 assert.equal(run.status, 0, run.error?.message || run.stdout + run.stderr);
});
