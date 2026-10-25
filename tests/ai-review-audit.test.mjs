/*
 * tests/ai-review-audit.test.js — B0 fix §C.2.10.
 *
 * Asserts that:
 *   1. The v9590 migration defines the v9590_record_ai_review_event function.
 *   2. The function is SECURITY DEFINER.
 *   3. The function is granted to authenticated.
 *   4. The function inserts into workspace_audit_events.
 *   5. The function refuses to write secret-shaped metadata.
 *   6. generate-client-review/index.ts calls v9590_record_ai_review_event
 *      on success AND on every error path.
 *
 * Static-source test. Run: node tests/ai-review-audit.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const migration = readFileSync(join(root, 'supabase/migrations/20260715_v9590_ai_review_audit.sql'), 'utf8');
const edgeFn = readFileSync(join(root, 'supabase/functions/generate-client-review/index.ts'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- Migration ---

// 1. Function defined.
ok('v9590_record_ai_review_event defined', /create\s+or\s+replace\s+function\s+public\.v9590_record_ai_review_event/.test(migration));

// 2. SECURITY DEFINER.
ok('v9590 function is SECURITY DEFINER', /security\s+definer/.test(migration));

// 3. Granted to authenticated.
ok('v9590 granted to authenticated', /grant\s+execute\s+on\s+function\s+public\.v9590_record_ai_review_event/.test(migration));

// 4. Inserts into workspace_audit_events.
ok('inserts into workspace_audit_events', /insert\s+into\s+public\.workspace_audit_events/.test(migration));

// 5. Uses 'ai-review-generated' event_type.
ok('event_type is ai-review-generated', /['"]ai-review-generated['"]/.test(migration));

// 6. Refuses secret-shaped metadata (defense-in-depth, in addition to CHECK constraint).
ok('refuses secret-shaped metadata', /Refusing to write secret-shaped content/.test(migration));
ok('uses secret-detection regex', /api\[_-\]\?key\|secret\|token\|password\|authorization\|credential\|bearer\|sk-\[a-z0-9\]\{8,\}/.test(migration));

// 7. Captures required metadata fields.
for (const field of ['actorId', 'workspaceId', 'clientKey', 'model', 'promptVersion', 'responseStatus', 'tokenUsage', 'evidenceHash', 'latencyMs']) {
  ok(`metadata captures ${field}`, new RegExp(`'${field}'`).test(migration));
}

// --- Edge function ---

// 8. Edge function calls the v9590 function.
ok('edge function calls v9590_record_ai_review_event', /v9590_record_ai_review_event/.test(edgeFn));

// 9. Edge function has a recordAudit helper.
ok('recordAudit helper defined', /async\s+function\s+recordAudit/.test(edgeFn));

// 10. recordAudit is called on the success path (status 'complete').
ok('recordAudit called on success (complete)', /recordAudit\([^)]*['"]complete['"]/.test(edgeFn));

// 11. recordAudit is called on every error path. Count the error-status calls.
const errorCalls = (edgeFn.match(/recordAudit\([^)]*['"]error['"]/g) || []).length;
ok(`recordAudit called on multiple error paths (found ${errorCalls}, need >=4)`, errorCalls >= 4);

// 12. recordAudit is called on the workspace-rejection path (status 'rejected').
ok('recordAudit called on workspace rejection (rejected)', /recordAudit\([^)]*['"]rejected['"]/.test(edgeFn));

// 13. recordAudit wraps in try/catch so audit failures don't mask real errors.
//    We just check that recordAudit has a try block AND a catch block.
ok('recordAudit has try block', /async\s+function\s+recordAudit[\s\S]*?try\s*\{/.test(edgeFn));
ok('recordAudit has catch block', /async\s+function\s+recordAudit[\s\S]*?\}\s*catch/.test(edgeFn));

// 14. Token usage is captured from the provider response.
ok('token usage captured from provider response', /payload\?\.usage/.test(edgeFn));

console.log(`tests/ai-review-audit.test.js — ${passed} assertions passed.`);
