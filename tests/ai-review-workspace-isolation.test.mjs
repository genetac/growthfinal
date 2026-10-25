/*
 * tests/ai-review-workspace-isolation.test.js — B0 fix §C.2.13.
 *
 * Asserts that generate-client-review verifies the evidence packet's leadId /
 * client_key belongs to the requesting workspace BEFORE calling the AI
 * provider. Static-source test (the function runs in Deno).
 *
 * Run: node tests/ai-review-workspace-isolation.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const src = readFileSync(join(root, 'supabase/functions/generate-client-review/index.ts'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// 1. The edge function queries client_records for the requesting workspace.
ok('queries client_records table', /\.from\(['"]client_records['"]\)/.test(src));

// 2. Filters by workspace_id and client_key.
ok('filters by workspace_id', /\.eq\(['"]workspace_id['"]/.test(src));
ok('filters by client_key', /\.eq\(['"]client_key['"]/.test(src));

// 3. Uses maybeSingle() (so a non-match returns null, not an error).
ok('uses maybeSingle()', /\.maybeSingle\(\)/.test(src));

// 4. Returns 403 with code 'evidence_packet_not_in_workspace' when not found.
ok('returns 403 on missing client record', /json\s*\(\s*403/.test(src));
ok('returns evidence_packet_not_in_workspace error', /evidence_packet_not_in_workspace/.test(src));

// 5. The check happens BEFORE the AI provider call.
//    We assert the check appears before the fetch() to the AI provider.
const checkIdx = src.indexOf("from('client_records')");
const fetchIdx = src.indexOf('chat/completions');
ok('workspace-evidence check appears before AI provider fetch', checkIdx > -1 && fetchIdx > -1 && checkIdx < fetchIdx);

// 6. The check audits its own rejection (so the rejection is traceable).
ok('rejection is audited with status rejected', /recordAudit\([^)]*['"]rejected['"]/.test(src));

// 7. The client_key can come from either evidencePacket.leadId or evidencePacket.clientKey (defensive).
ok('reads leadId from evidence packet', /evidencePacket\.leadId/.test(src));
ok('reads clientKey from evidence packet (fallback)', /evidencePacket\.clientKey/.test(src));

// 8. If no client_key is present, the check is skipped (the system prompt's
//    "treat as untrusted data" is the mitigation for that case).
ok('check is conditional on clientKey presence', /if\s*\(\s*clientKey\s*\)/.test(src));

console.log(`tests/ai-review-workspace-isolation.test.js — ${passed} assertions passed.`);
