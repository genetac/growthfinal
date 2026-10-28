import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const root = new URL('../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the handover has the release checklist and all ten parts the plan asks for', () => {
  const doc = read('docs/current/CRM-LOYALTY-HANDOVER.md');
  for (const h of ['## Release checklist', '## 1. Branch and commits', '## 2. Changed components and migrations', '## 3. Test commands and results', '## 4. Browser and real-provider verification', '## 5. Capability matrix', '## 6. Provider tasks that stay open', '## 7. Known limitations and skipped checks', '## 8. Setup, upgrade, backup and recovery', '## 9. Decisions still needing your input', '## 10. What can be offered to a client today']) assert.ok(doc.includes(h), h);
  assert.match(doc, /GitHub Actions \| \*\*not run\*\*/, 'CI is reported as not run, never as green');
});

test('the capability matrix in the handover is the one the coverage map produces today', () => {
  const r = spawnSync(process.execPath, ['scripts/coverage-matrix.mjs', '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('every phase gate in the plan record is closed or says what is left', () => {
  const plan = read('docs/current/CRM-LOYALTY-IMPLEMENTATION.md');
  const rows = plan.split('\n').filter((l) => /^\| (\d+) [A-Z]/.test(l));
  assert.equal(rows.length, 13, 'phases 0-12');
  for (const r of rows) assert.ok(!/\| Not started \|/.test(r), r.slice(0, 60));
});
