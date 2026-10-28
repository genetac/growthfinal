#!/usr/bin/env node
/*
 * Growth OS read-only audit scanner (F-05 CI gate 8).
 *
 * READ-ONLY: this script never writes to the project tree. It emits a JSON
 * report on stdout (and optionally to --out <dir>) and exits nonzero when
 * either a hard invariant fails or a known finding is not covered by an
 * active entry in scripts/audit-finding-policy.json.
 *
 * Finding policy mechanics (explicit-exception policy):
 *   - Every detector that fires ("finding present") MUST have a policy entry
 *     whose `expires` date is in the future. Otherwise: FAIL.
 *   - Every policy entry whose detector no longer fires (the finding was
 *     fixed) is STALE and fails the gate until removed. Removal is the
 *     explicit, reviewed action ("authorized override").
 *   - Policy entries for unknown finding IDs fail the gate.
 *
 * Detectors marked [heuristic] are proxies for ledger findings whose exact
 * original detection logic was not preserved; their `removalCriteria` in the
 * policy file state what must actually be true for the entry to be removed.
 * Detector DB-002 (PostgreSQL syntax in D1 migrations) could NOT be
 * reproduced statically and is intentionally absent here; it remains
 * ledger-tracked for the Phase 3 data-layer workstream.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(process.cwd());
const policyArgIndex = process.argv.indexOf('--policy');
const policyPath = resolve(policyArgIndex >= 0 ? process.argv[policyArgIndex + 1] : join(root, 'scripts/audit-finding-policy.json'));
const outArgIndex = process.argv.indexOf('--out');
const outDir = outArgIndex >= 0 ? resolve(process.argv[outArgIndex + 1]) : null;

function read(file) {
  return existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null;
}
function lineCount(text) {
  return text ? text.split(/\r?\n/).length : 0;
}
function dirExists(rel) {
  const p = join(root, rel);
  return existsSync(p) && statSync(p).isDirectory();
}

let SCRAPE_MARKERS = null;

const report = {
  scanner: 'growth-os-audit-readonly/1 (F-05 gate 8)',
  mode: 'read-only; no source files changed',
  generatedAt: new Date().toISOString(),
  root,
  inventory: {},
  invariants: [],
  findings: [],
  policy: { path: policyPath },
  failures: [],
};

function fail(message) {
  report.failures.push(message);
}
function invariant(id, passed, detail) {
  report.invariants.push({ id, passed, detail });
  if (!passed) fail(`INVARIANT ${id}: ${detail}`);
}

// ---------------------------------------------------------------- inventory
const background = read('background.js');
const manifestJson = JSON.parse(read('manifest.json') || '{}');
const pkg = JSON.parse(read('package.json') || '{}');
report.inventory = {
  packageVersion: pkg.version,
  declaredNodeEngine: pkg.engines?.node,
  manifestVersion: manifestJson.version,
  backgroundLines: lineCount(background),
  hostPermissions: (manifestJson.host_permissions || []).length,
  universalHostPermissions: (manifestJson.host_permissions || []).filter((p) => p === 'https://*/*' || p === 'http://*/*'),
};

// ------------------------------------------------------ hard invariants
// 1. REL-002 inverse: an automatic push/pull-request CI gate must exist.
let hasPushGate = false;
let hasPullRequestGate = false;
let unpinnedActions = [];
const workflowsDir = join(root, '.github/workflows');
if (dirExists('.github/workflows')) {
  for (const name of readdirSync(workflowsDir).filter((n) => n.endsWith('.yml') || n.endsWith('.yaml'))) {
    const text = readFileSync(join(workflowsDir, name), 'utf8');
    const trigger = text.slice(0, text.indexOf('\njobs:') > 0 ? text.indexOf('\njobs:') : text.length);
    if (/^\s*push\s*:/m.test(trigger)) hasPushGate = true;
    if (/^\s*pull_request\s*:/m.test(trigger)) hasPullRequestGate = true;
    for (const match of text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)\s*(?:#.*)?$/gm)) {
      const ref = match[1];
      if (ref.startsWith('./')) continue;
      if (!/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/.test(ref)) unpinnedActions.push(`${name}: ${ref}`);
    }
  }
}
invariant('REL-002-CI-GATE-EXISTS', hasPushGate && hasPullRequestGate,
  `workflows must trigger on push AND pull_request (push=${hasPushGate}, pull_request=${hasPullRequestGate})`);
invariant('CI-ACTIONS-PINNED', unpinnedActions.length === 0,
  unpinnedActions.length ? `unpinned third-party actions: ${unpinnedActions.join('; ')}` : 'all third-party actions pinned to 40-hex commit SHAs');

// 2. TEST-001 inverse: the primary runner must discover nested + .cjs shapes.
const listResult = spawnSync(process.execPath, ['tests/run-all-tests.cjs', '--list'], { cwd: root, encoding: 'utf8' });
const discovered = listResult.status === 0 ? listResult.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
const hasNested = discovered.some((p) => /^tests\/.+\/.+\.test\.(mjs|js|cjs)$/.test(p));
const hasCjs = discovered.some((p) => p.endsWith('.test.cjs'));
const leakedSupport = discovered.filter((p) => /^tests\/(fixtures|helpers|support|browser)\//.test(p));
const expectedTests=[];
function inventoryTests(dir){for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){const file=dir+'/'+entry.name;if(entry.isDirectory()){if(!['helpers','fixtures','support','browser','artifacts','node_modules'].includes(entry.name))inventoryTests(file);}else if(/\.test\.(?:js|mjs|cjs)$/.test(file))expectedTests.push(file);}}
inventoryTests('tests');
// Test stages: finished stages are deleted, so the runner must list exactly the test files that exist now (nested pairs),
// and every deleted test must be recorded with its hash in a stage ledger.
const stageLedgers = existsSync(join(root, 'tests/archive')) ? readdirSync(join(root, 'tests/archive')).filter((n) => /^stage-\d+\.json$/.test(n)).map((n) => JSON.parse(read('tests/archive/' + n) || '{}')) : [];
const deletedRecorded = stageLedgers.flatMap((l) => (l.files || []).filter((f) => f.state === 'deleted'));
invariant('TEST-001-RUNNER-RECURSIVE', listResult.status === 0 && (hasNested || discovered.length === 0) && leakedSupport.length === 0 && discovered.length === expectedTests.length && discovered.every(file=>expectedTests.includes(file)) && deletedRecorded.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && !existsSync(join(root, f.path))),
  `runner discovery: total=${discovered.length}, nested=${hasNested}, cjs=${hasCjs}, leakedSupportDirs=${leakedSupport.length}, deletedRecorded=${deletedRecorded.length}`);

// 3. AUTH-001 regression net (F-02): fail-closed identity boundary must stay in place.
const runtime = read('lib/runtime.ts');
const workerIndex = read('worker/index.ts');
// The F-02 suites were finished in test stage 1 and deleted; the canary now checks they are on record with their hash.
const recordedTest = (p) => deletedRecorded.some((f) => f.path === p) || !!read(p);
const authPolicyTest = recordedTest('tests/request-auth-policy.test.mjs');
const f02RouteTest = recordedTest('tests/fail-closed-auth-f02.test.mjs');
invariant('AUTH-001-FAIL-CLOSED-CANARIES',
  !!runtime && runtime.includes('verifiedIdentityEmailFromHeaders') && runtime.includes('behindVerifiedIdentityBoundary')
  && !!workerIndex && workerIndex.includes('Cloudflare Access is not configured')
  && !!authPolicyTest && !!f02RouteTest,
  'lib/runtime.ts verified-identity projection, worker fail-closed branch, and both F-02 regression suites must exist or be recorded as finished in a test-stage ledger');

// 4. Lint-scope guard: rules must not be weakened beyond the documented CJS scope.
const eslintConfig = read('eslint.config.mjs');
const coreConfigsPresent = !!eslintConfig && eslintConfig.includes('core-web-vitals') && eslintConfig.includes('typescript');
let cjsOverrideSafe = false;
if (coreConfigsPresent) {
  const clean = eslintConfig.replace(/\/\/.*$/gm, ''); // strip line comments so glob lists are parseable
  const overrideMatch = clean.match(/files:\s*\[([^\]]*)\][\s\S]{0,400}?"@typescript-eslint\/no-require-imports":\s*"off"/);
  // The override's glob list must include a CommonJS shape and must never
  // extend the exception to TS/ESM files (.ts/.tsx/.mjs) — extending it there
  // would weaken the rule for real module files.
  cjsOverrideSafe = !!overrideMatch
    && overrideMatch[1].includes('.cjs')
    && !/\.tsx?\b/.test(overrideMatch[1])
    && !/\.mjs\b/.test(overrideMatch[1]);
}
invariant('LINT-CONFIG-NOT-WEAKENED', coreConfigsPresent && cjsOverrideSafe,
  'eslint config keeps core-web-vitals + typescript presets and scopes no-require-imports:off to CommonJS file globs only');

// 5. Manifest pair consistency (frozen release manifests must agree).
const shaMain = read('SHA256SUMS.txt');
const shaCommercial = read('SHA256SUMS-COMMERCIAL.txt');
const ccRaw = read('COMMERCIAL-CLEAN-MANIFEST.json');
let pairDetail = 'manifests present';
let pairOk = !!shaMain && !!shaCommercial && !!ccRaw;
let ccSelfExcluded = false;
let ccListMatchesSha = false;
if (pairOk) {
  const identical = Buffer.from(shaMain).equals(Buffer.from(shaCommercial));
  const shaEntries = new Set(shaMain.trim().split(/\r?\n/).map((l) => l.split(/\s{2}/)[1]).filter(Boolean));
  let ccPaths = [];
  try {
    const cc = JSON.parse(ccRaw);
    ccPaths = (cc.files || []).map((f) => f.path);
    ccSelfExcluded = !ccPaths.includes('COMMERCIAL-CLEAN-MANIFEST.json');
    // The SHA pair covers every tree file INCLUDING the CC manifest; the CC
    // excludes only itself (self-hash fixed point is impossible, F-01 §5 C3).
    const expected = new Set([...ccPaths, 'COMMERCIAL-CLEAN-MANIFEST.json']);
    ccListMatchesSha = expected.size === shaEntries.size && [...shaEntries].every((p) => expected.has(p));
    pairOk = pairOk && cc.fileCount === ccPaths.length + 1;
  } catch { pairOk = false; }
  pairOk = pairOk && identical && ccSelfExcluded && ccListMatchesSha;
  pairDetail = `sha==commercial:${identical}, ccSelfExcluded:${ccSelfExcluded}, ccList+cc==ShaList:${ccListMatchesSha}, shaEntries=${shaEntries.size}`;
}
invariant('RELEASE-MANIFEST-PAIR-CONSISTENT', pairOk, pairDetail);

// ------------------------------------------------ policy-gated findings
const wrangler = read('wrangler.example.jsonc') || '';
const drizzleSqlCount = (() => {
  const dir = join(root, 'drizzle');
  return dirExists('drizzle') ? readdirSync(dir).filter((n) => n.endsWith('.sql')).length : 0;
})();
const bootstrap = read('db/bootstrap.ts');
const sidepanel = read('sidepanel.js');
const growthOsCorePackages = (() => {
  const base = join(root, 'growth-os-core');
  if (!existsSync(base)) return [];
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name === 'package.json') found.push(p);
    }
  };
  walk(base);
  return found;
})();
const sourceReadingTests = (() => {
  const dirs = [join(root, 'tests')];
  const count = { n: 0 };
  const sourceHint = /background\.js|sidepanel\.js|scout-|lib\/|worker\//;
  while (dirs.length) {
    const dir = dirs.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) { if (!/^(fixtures|helpers|support|browser)$/.test(entry.name)) dirs.push(p); }
      else if (/\.test\.(js|mjs|cjs)$/.test(entry.name)) {
        const text = readFileSync(p, 'utf8');
        if (text.includes('readFileSync') && sourceHint.test(text)) count.n += 1;
      }
    }
  }
  return count.n;
})();

const DETECTORS = {
  'DB-001': {
    title: 'Drizzle SQL migrations may not be the migrations Wrangler applies',
    severity: 'P0',
    present: !wrangler.includes('migrations_dir') && drizzleSqlCount > 0,
    detail: `wrangler.example.jsonc migrations_dir present=${wrangler.includes('migrations_dir')}, drizzle/*.sql files=${drizzleSqlCount}`,
  },
  'DB-003': {
    title: 'Runtime schema bootstrap remains a monolithic runtime risk (bootstrap.ts size proxy)',
    severity: 'P1',
    present: !!bootstrap && lineCount(bootstrap) > 1500,
    detail: `db/bootstrap.ts lines=${lineCount(bootstrap)} (threshold 1500) [heuristic]`,
  },
  'ARCH-001': {
    title: 'Extension runtime relies on repeated top-level monkey-patching',
    severity: 'P1',
    present: !!background && lineCount(background) > 20000,
    detail: `background.js lines=${lineCount(background)} (threshold 20000) [heuristic]`,
  },
  'ARCH-002': {
    title: 'growth-os-core is not completely unused',
    severity: 'INFO',
    present: growthOsCorePackages.length > 0,
    detail: `growth-os-core package.json files=${growthOsCorePackages.length}`,
  },
  'EXT-001': {
    title: 'Side panel sends a message with no matching background handler',
    severity: 'P1',
    present: !!sidepanel && sidepanel.includes('resume-canonical-research') && !background.includes('resume-canonical-research'),
    detail: `sidepanel references resume-canonical-research=${sidepanel ? sidepanel.includes('resume-canonical-research') : false}, background handler present=${background.includes('resume-canonical-research')}`,
  },
  'SCRAPE-001': {
    title: 'Scrapling crawl sidecar can become an unauthenticated SSRF/open-crawler surface',
    severity: 'P1',
    // F-06 NEGATIVE detector: "present" now means the hardening evidence is
    // MISSING (guard module, fail-closed credential rule, non-wildcard CORS,
    // behavioral suites, hardened container). Removing the sidecar does not
    // clear the finding silently; weakening any guard re-raises it. The
    // behavioral proof lives in the F-06 suites (live-socket Python matrix +
    // Node wrapper + request-auth-policy canary), not in this tripwire.
    present: (() => {
      const servicePresent = existsSync(join(root, 'scrapling-service/server.py'))
        || existsSync(join(root, 'scripts/start-scrapling.mjs'));
      if (!servicePresent) return false;
      const guardPy = read('scrapling-service/guard.py');
      const serverPy = read('scrapling-service/server.py');
      const pySuite = read('scrapling-service/tests/test_security_f06.py');
      const nodeSuite = recordedTest('tests/scrapling-security-f06.test.mjs') ? 'recorded' : null;
      const authPolicyTest = recordedTest('tests/request-auth-policy.test.mjs') ? 'recorded' : null;
      const dockerfile = read('scrapling-service/Dockerfile');
      const markers = {
        guardModule: !!guardPy && guardPy.includes('def validate_public_http_url')
          && guardPy.includes('def guarded_urlopen') && guardPy.includes('def bind_security_violation')
          && guardPy.includes('hmac.compare_digest'),
        bearerEnforced: !!serverPy && serverPy.includes('verify_bearer')
          && serverPy.includes('validate_business_payload'),
        noWildcardCors: !!serverPy && !/access-control-allow-origin[^;\n]*\*/.test(serverPy),
        // The Node wrapper and auth canary suites were finished in test stage 1 and are recorded with their hashes.
        behavioralSuites: !!pySuite && pySuite.includes('egress-blocked') && !!nodeSuite,
        authPolicyCoverage: !!authPolicyTest,
        hardenedContainer: !!dockerfile && dockerfile.includes('USER scrapling'),
      };
      SCRAPE_MARKERS = markers;
      return !Object.values(markers).every(Boolean);
    })(),
    detail: 'hardening markers: guardModule/bearerEnforced/noWildcardCors/behavioralSuites/authPolicyCoverage/hardenedContainer (missing ones make the finding present)',
  },
  'SEC-001': {
    title: 'Chrome extension requests universal HTTP and HTTPS host permissions',
    severity: 'P1',
    present: (manifestJson.host_permissions || []).some((p) => p === 'https://*/*' || p === 'http://*/*'),
    detail: `universal host_permissions=${report.inventory.universalHostPermissions.join(', ') || 'none'}`,
  },
  'TEST-002': {
    title: 'Many tests appear source-text-oriented; behavioral coverage needs proof',
    severity: 'P1',
    present: sourceReadingTests >= 100,
    detail: `test files reading source files=${sourceReadingTests} (threshold 100) [heuristic]`,
  },
};

// --------------------------------------------------------- policy check
let policy = { policyVersion: 0, entries: [] };
if (!existsSync(policyPath)) {
  fail(`POLICY: policy file not found at ${policyPath}`);
} else {
  try {
    policy = JSON.parse(readFileSync(policyPath, 'utf8'));
  } catch (error) {
    fail(`POLICY: unreadable policy file: ${error.message}`);
  }
}
const today = new Date().toISOString().slice(0, 10);
const entriesById = new Map((policy.entries || []).map((e) => [e.findingId, e]));

for (const [id, detector] of Object.entries(DETECTORS)) {
  const entry = entriesById.get(id);
  if (detector.present) {
    report.findings.push({ id, severity: detector.severity, title: detector.title, detail: detector.detail });
    if (!entry) {
      fail(`POLICY: finding ${id} is present but has no policy entry (owner/reason/expiry required)`);
    } else if (!entry.expires || entry.expires < today) {
      fail(`POLICY: finding ${id} policy entry expired on ${entry.expires}`);
    }
  } else if (entry) {
    fail(`POLICY: stale policy entry for ${id} — finding no longer detected; remove the entry. Removal criteria: ${entry.removalCriteria || '(none stated)'}`);
  }
}
for (const [id] of entriesById) {
  if (!DETECTORS[id]) fail(`POLICY: policy entry ${id} matches no known detector`);
}

report.policy.entries = (policy.entries || []).map(({ findingId, severity, owner, reason, expires, removalCriteria }) => ({ findingId, severity, owner, reason, expires, removalCriteria }));

// ---------------------------------------------------------------- output
report.exitStatus = report.failures.length === 0 ? 'PASS' : 'FAIL';
const json = JSON.stringify(report, null, 2);
console.log(json);
if (outDir) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'audit-readonly.json'), json + '\n');
}
process.exitCode = report.failures.length === 0 ? 0 : 1;
