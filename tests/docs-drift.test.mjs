/*
 * tests/docs-drift.test.js — B0 fix §C.4.6 + §C.2.3 doc + §C.3.16 doc.
 *
 * Asserts that:
 *   - docs/PRIVACY_POLICY.md exists and covers the 6 mandatory sections
 *     (data controller, processor, data collected, retention, subject
 *     rights, subprocessors).
 *   - docs/MV3_LIFECYCLE_LIMITATIONS.md exists and documents the 1-minute
 *     aiDispatching recovery window and the 12-minute AI-stall recovery.
 *   - docs/RESEARCH_DATASET_CATALOG.md no longer says "Existing Test Search
 *     Console request only" for the Search Console row — it now says
 *     "Not connected" with the §C.3.16 scope note.
 *
 * Run: node tests/docs-drift.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- §C.4.6: PRIVACY_POLICY.md ---

const privacyPath = join(root, 'docs', 'PRIVACY_POLICY.md');
ok('PRIVACY_POLICY.md exists', existsSync(privacyPath));
const privacy = readFileSync(privacyPath, 'utf8');

ok('privacy: has Data controller section', /Data controller/i.test(privacy));
ok('privacy: has Data processor / subprocessors section', /Data processor|subprocessor/i.test(privacy));
ok('privacy: has Data collected section', /Data collected/i.test(privacy));
ok('privacy: has Data retention section', /Data retention/i.test(privacy));
ok('privacy: has Data subject rights section', /Data subject rights/i.test(privacy));
ok('privacy: mentions Supabase as processor', /Supabase/.test(privacy));
ok('privacy: mentions Google as processor', /Google/.test(privacy));
ok('privacy: mentions GDPR', /GDPR/.test(privacy));
ok('privacy: marks as internal-use stub', /internal.use|stub/i.test(privacy));
ok('privacy: documents the §C.2.10 audit migration', /C\.2\.10/.test(privacy));
ok('privacy: documents the §C.2.12 direct-write hole fix', /C\.2\.12/.test(privacy));
ok('privacy: documents the §C.3.10 metadata guardrail', /C\.3\.10/.test(privacy));
ok('privacy: documents the §C.3.15 workspace_files lockdown', /C\.3\.15/.test(privacy));

// --- §C.2.3 mitigation: MV3_LIFECYCLE_LIMITATIONS.md ---

const mv3Path = join(root, 'docs', 'MV3_LIFECYCLE_LIMITATIONS.md');
ok('MV3_LIFECYCLE_LIMITATIONS.md exists', existsSync(mv3Path));
const mv3 = readFileSync(mv3Path, 'utf8');

ok('mv3: documents aiDispatching 1-minute recovery window', /1[\s-]?minute.*aiDispatching|aiDispatching.*1[\s-]?minute/i.test(mv3));
ok('mv3: documents 12-minute AI-stall recovery', /12[\s-]?minute.*AI[\s-]?stall|AI[\s-]?stall.*12[\s-]?minute|AI_STALL_MS/i.test(mv3));
ok('mv3: documents aiJobControllersV60 fix (paused on restart)', /aiJobControllersV60/.test(mv3));
ok('mv3: documents the setTimeout caveat', /setTimeout/.test(mv3));
ok('mv3: has operator guidance for client demos', /Operator guidance|client demo/i.test(mv3));
ok('mv3: references plan §C.2.3', /§C\.2\.3|C\.2\.3/.test(mv3));
ok('mv3: references plan §C.7 summary table', /§C\.7|C\.7/.test(mv3));

// --- §C.3.16: RESEARCH_DATASET_CATALOG.md Search Console scope note ---

const catalogPath = join(root, 'docs', 'RESEARCH_DATASET_CATALOG.md');
ok('RESEARCH_DATASET_CATALOG.md exists', existsSync(catalogPath));
const catalog = readFileSync(catalogPath, 'utf8');

// Old ambiguous phrasing must be gone.
ok('catalog: no longer says "Existing Test Search Console request only"', !/Existing Test Search Console request only/.test(catalog));
// New honest phrasing must be present.
ok('catalog: Search Console row says "Not connected"', /Not connected/.test(catalog));
ok('catalog: has §C.3.16 scope note', /§C\.3\.16|C\.3\.16/.test(catalog));
ok('catalog: explains research_runs is Phase A contract only', /Phase A contract only/.test(catalog));
ok('catalog: references B0 migration filenames', /20260715_v9590_ai_review_audit\.sql/.test(catalog));
ok('catalog: references B0 hardening migration', /20260715_v9590_b0_security_hardening\.sql/.test(catalog));
// Truth rules updated to reflect §C.2.9 rename.
ok('catalog: truth rules mention verify-storage-envelope', /verify-storage-envelope/.test(catalog));
ok('catalog: truth rules mention liveProviderRequest: false', /liveProviderRequest:\s*false/.test(catalog));

console.log(`tests/docs-drift.test.js — ${passed} assertions passed.`);
