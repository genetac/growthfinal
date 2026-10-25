/*
 * tests/lead-desk-event-emission-full.test.mjs — B0 fix §C.1.3 (caller side).
 *
 * Now that lead-desk.js is available, this test verifies the actual
 * addEvent('call_logged', ...) and addEvent('workflow_updated', ...) call
 * sites pass payload.action so the specific operator action is preserved
 * in the audit metadata.
 *
 * Static-source test (the full runtime test requires a Chrome extension
 * environment). Run: node tests/lead-desk-event-emission-full.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const src = fs.readFileSync(join(root, 'lead-desk.js'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// 1. call_logged event includes payload.action: 'call_logged'.
ok(
  "call_logged passes payload.action: 'call_logged'",
  /addEvent\(['"]call_logged['"][\s\S]*?payload:\s*\{\s*action:\s*['"]call_logged['"]/.test(src)
);

// 2. workflow_updated event includes payload.action: 'workflow_updated'.
ok(
  "workflow_updated passes payload.action: 'workflow_updated'",
  /addEvent\(['"]workflow_updated['"][\s\S]*?payload:\s*\{\s*action:\s*['"]workflow_updated['"]/.test(src)
);

// 3. call_logged payload still includes outcome.
ok(
  'call_logged payload still includes outcome',
  /addEvent\(['"]call_logged['"][\s\S]*?outcome/.test(src)
);

// 4. workflow_updated payload still includes the patch fields.
ok(
  'workflow_updated payload still includes patch fields',
  /addEvent\(['"]workflow_updated['"][\s\S]*?\.\.\.patch/.test(src)
);

// 5. Both addEvent calls are still wrapped in try/catch.
const callLoggedBlock = src.match(/try\s*\{[\s\S]*?addEvent\(['"]call_logged['"][\s\S]*?\}\s*catch/);
ok('call_logged addEvent wrapped in try/catch', !!callLoggedBlock);
const workflowUpdatedBlock = src.match(/try\s*\{[\s\S]*?addEvent\(['"]workflow_updated['"][\s\S]*?\}\s*catch/);
ok('workflow_updated addEvent wrapped in try/catch', !!workflowUpdatedBlock);

// 6. C.1.3 fix comment present in lead-desk.js.
ok('C.1.3 comment present in lead-desk.js', /§C\.1\.3/.test(src));

console.log(`tests/lead-desk-event-emission-full.test.mjs — ${passed} assertions passed.`);
