/*
 * tests/b0-security-hardening-migration.test.js — B0 fix §C.2.12 + §C.3.10 + §C.3.13 + §C.3.15.
 *
 * Static-source test on the new migration file. Asserts that:
 *   1. §C.2.12: drops `for all` policies on client_records, client_artifacts,
 *      approved_facts and recreates them as `for select`.
 *   2. §C.3.10: adds a no_secrets_in_metadata CHECK constraint on
 *      workspace_audit_events.
 *   3. §C.3.13: comments intake_events, outreach_threads, research_runs as
 *      "Phase A contract only; populated in Phase B+".
 *   4. §C.3.15: drops the `for all` policy on workspace_files, recreates as
 *      `for select`, and adds a comment.
 *   5. The migration is re-runnable (uses drop ... if exists).
 *
 * Run: node tests/b0-security-hardening-migration.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const sql = readFileSync(join(root, 'supabase/migrations/20260715_v9590_b0_security_hardening.sql'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- §C.2.12: close direct-write hole on sync tables ---

for (const table of ['client_records', 'client_artifacts', 'approved_facts']) {
  ok(`${table}: drops existing policy`, new RegExp(`drop\\s+policy\\s+if\\s+exists\\s+\\S+\\s+on\\s+public\\.${table}`).test(sql));
  // The `for select` appears on the line after `on public.<table>`. `\s+`
  // (greedy) is safe because we anchor on the literal `for select to authenticated`.
  ok(`${table}: recreates as for select`, new RegExp(`create\\s+policy\\s+\\S+\\s+on\\s+public\\.${table}\\s+for\\s+select\\s+to\\s+authenticated`).test(sql));
}

// Explicitly: no `for all` should be (re)created in this migration.
// Match `create policy X on Y.for all to authenticated` (SQL policy commands
// put `for <cmd>` on the next line after `on public.<table>`). We require
// the gap to be short (no comment lines in between) by limiting to non-greedy
// any-char including newlines but bounded by the `for` keyword.
ok('no new for-all policies created', !/create\s+policy\s+\S+\s+on\s+public\.\S+\s+for\s+all/i.test(sql));

// --- §C.3.10: workspace_audit_events metadata guardrail ---

ok('no_secrets_in_metadata constraint added', /alter\s+table\s+public\.workspace_audit_events\s+add\s+constraint\s+no_secrets_in_metadata/.test(sql));
ok('uses CHECK constraint', /check\s*\(\s*not\s+metadata::text\s*~\*/.test(sql));
ok('regex includes api[_-]?key', /api\[_-\]\?key/.test(sql));
ok('regex includes sk- (OpenAI)', /sk-\[a-z0-9\]\{8,\}/.test(sql));
ok('regex includes AIza (Google)', /AIza\[a-z0-9_-\]\{12,\}/.test(sql));
ok('regex includes sb_publishable_ (Supabase)', /sb_publishable_/.test(sql));
ok('constraint added NOT VALID (avoids full-table scan)', /not\s+valid/.test(sql));

// --- §C.3.13: contract-table comments ---

for (const table of ['intake_events', 'outreach_threads', 'research_runs']) {
  ok(`${table}: comment added`, new RegExp(`comment\\s+on\\s+table\\s+public\\.${table}\\s+is`).test(sql));
}
ok('comments mention "Phase A contract only"', /Phase A contract only/.test(sql));
ok('comments mention "populated in Phase B+"', /populated\s+in\s+Phase\s+B\+/.test(sql));

// --- §C.3.15: workspace_files locked down ---

ok('workspace_files: drops existing for-all policy', /drop\s+policy\s+if\s+exists\s+\S+\s+on\s+public\.workspace_files/.test(sql));
ok('workspace_files: recreates as for select', /create\s+policy\s+\S+\s+on\s+public\.workspace_files\s+for\s+select\s+to\s+authenticated/.test(sql));
ok('workspace_files: comment added', /comment\s+on\s+table\s+public\.workspace_files/.test(sql));
ok('workspace_files: comment says NO WRITES', /NO\s+WRITES/.test(sql));
ok('workspace_files: comment says bucket NOT created in B0', /NOT\s+created\s+in\s+B0/.test(sql));

// --- Re-runnable check ---

ok('uses drop ... if exists (re-runnable)', /drop\s+policy\s+if\s+exists/.test(sql));
ok('uses drop constraint if exists (re-runnable)', /drop\s+constraint\s+if\s+exists/.test(sql));

console.log(`tests/b0-security-hardening-migration.test.js — ${passed} assertions passed.`);
