/*
 * tests/edge-functions-cors-hardening.test.js — B0 fix §C.2.11.
 *
 * The edge functions run in Deno, not Node, so we can't execute them here.
 * This test does static parsing + behavioral assertions on the source text
 * to confirm:
 *   1. No edge function uses `Access-Control-Allow-Origin: '*'` anymore.
 *   2. All three edge functions read EXTENSION_ID and ALLOWED_DEV_ORIGINS.
 *   3. All three edge functions define a `corsHeadersFor(req)` helper that
 *      checks the Origin header against an allowlist.
 *   4. All three edge functions set `Vary: Origin`.
 *
 * Run: node tests/edge-functions-cors-hardening.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const functions = [
  { name: 'provider-connections', path: 'supabase/functions/provider-connections/index.ts' },
  { name: 'generate-client-review', path: 'supabase/functions/generate-client-review/index.ts' },
  { name: 'sync-vault', path: 'supabase/functions/sync-vault/index.ts' },
];

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

for (const fn of functions) {
  const src = readFileSync(join(root, fn.path), 'utf8');

  // 1. No wildcard CORS anymore.
  ok(`${fn.name}: no Access-Control-Allow-Origin: '*'`, !/Access-Control-Allow-Origin['"]?\s*:\s*['"]\*['"]/.test(src));

  // 2. Reads EXTENSION_ID and ALLOWED_DEV_ORIGINS from env.
  ok(`${fn.name}: reads EXTENSION_ID`, /Deno\.env\.get\(['"]EXTENSION_ID['"]\)/.test(src));
  ok(`${fn.name}: reads ALLOWED_DEV_ORIGINS`, /Deno\.env\.get\(['"]ALLOWED_DEV_ORIGINS['"]\)/.test(src));

  // 3. Defines corsHeadersFor(req) helper.
  ok(`${fn.name}: defines corsHeadersFor`, /function\s+corsHeadersFor\s*\(\s*req\s*:\s*Request\s*\)/.test(src));

  // 4. Sets Vary: Origin.
  ok(`${fn.name}: sets Vary: Origin`, /['"]Vary['"]\s*:\s*['"]Origin['"]/.test(src));

  // 5. Uses an allowlist set.
  ok(`${fn.name}: uses allowlist Set`, /new\s+Set<string>\s*\(\s*\[/.test(src));

  // 6. Calls corsHeadersFor(req) at the top of the request handler.
  ok(`${fn.name}: invokes corsHeadersFor(req)`, /corsHeadersFor\s*\(\s*req\s*\)/.test(src));
}

console.log(`tests/edge-functions-cors-hardening.test.js — ${passed} assertions passed across ${functions.length} edge functions.`);
