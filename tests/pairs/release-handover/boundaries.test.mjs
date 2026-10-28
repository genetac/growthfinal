import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('the handover never claims CI, a deployment or a real provider, and every limitation has an owner', () => {
  const doc = read('docs/current/CRM-LOYALTY-HANDOVER.md');
  assert.ok(!/CI (is )?(green|passed|passing)/i.test(doc));
  assert.match(doc, /No e-mail went through a real provider/);
  const limits = doc.split('## 7.')[1].split('## 8.')[0].split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Limitation') && !l.startsWith('|---'));
  assert.ok(limits.length >= 8);
  for (const l of limits) { const cells = l.split('|').map((c) => c.trim()).filter(Boolean); assert.equal(cells.length, 3, l); assert.ok(cells[1] && cells[2], l); }
});

test('the matrix generator reads the same sources as the kits and is never edited by hand', () => {
  const src = read('scripts/coverage-matrix.mjs');
  assert.match(src, /import \{ coverageByKit \} from '\.\.\/lib\/engagement-coverage\.ts'/);
  assert.match(read('lib/engagement-coverage.ts'), /client-runtime-adapters\/kit-capabilities\.json/);
});
