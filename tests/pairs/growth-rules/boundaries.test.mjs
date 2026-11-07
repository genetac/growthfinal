import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('Growth Rules match forbidden calls and accept the approved fixture paths', () => {
 const windows = process.platform === 'win32';
 const run = spawnSync(windows ? 'npm.cmd' : 'npm', ['run', 'test:growth-rules'], {
  shell: windows, encoding: 'utf8', timeout: 30_000,
 });
 assert.equal(run.status, 0, run.error?.message || run.stdout + run.stderr);
 assert.match(run.stdout, /PASS client-raw-fetch/);
 assert.match(run.stdout, /PASS client-pack-sqlite/);
 assert.match(run.stdout, /PASS client-php-raw-curl/);
});
