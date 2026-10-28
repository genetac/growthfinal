// Runs the engagement engine's own tests from the root suite, so a change there fails here too.
// Tests are selected by name; a pattern that matches nothing fails instead of passing quietly.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../../engagement/', import.meta.url));
export const engineDir = dir;

/** The pure-Node suites. The PostgreSQL adapter needs its own dev dependency and runs only where that dependency is installed. */
const FILES = [
  'packages/engagement-core/test/ledger.test.ts', 'packages/engagement-core/test/rules-and-policy.test.ts', 'packages/engagement-core/test/v02-decisions.test.ts',
  'packages/engagement-core/test/contacts-consent-segments.test.ts', 'packages/engagement-core/test/config-envelope.test.ts', 'packages/contracts/test/contracts.test.ts',
  'adapters/sqlite/test/sqlite.test.ts', 'adapters/sqlite/test/sqlite-v02.test.ts', 'adapters/sqlite/test/redemptions.test.ts', 'adapters/sqlite/test/contacts.test.ts', 'adapters/sqlite/test/store-support.test.ts', 'adapters/sqlite/test/campaigns.test.ts', 'adapters/sqlite/test/tiers-referrals.test.ts', 'packages/engagement-core/test/coverage.test.ts', 'adapters/sqlite/test/refunds.test.ts', 'adapters/sqlite/test/manual.test.ts', 'adapters/sqlite/test/tier-benefits.test.ts', 'adapters/sqlite/test/referral-release.test.ts',
];

export function runEngine(pattern) {
  // Each file runs on its own so the counts are test cases, not files. The parent runner's context is removed so the child reports normally.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  let pass = 0, fail = 0, skipped = 0, status = 0, out = '';
  for (const file of FILES) {
    const r = spawnSync(process.execPath, ['--test-reporter=tap', ...(pattern ? [`--test-name-pattern=${pattern}`] : []), file], { cwd: dir, encoding: 'utf8', timeout: 240_000, env });
    const text = `${r.stdout}\n${r.stderr}`;
    const n = (name) => Number((text.match(new RegExp(`^# ${name} (\\d+)`, 'm')) ?? [])[1] ?? NaN);
    pass += n('pass') || 0; fail += n('fail') || 0; skipped += n('skipped') || 0;
    if (r.status !== 0) status = r.status ?? 1;
    out += text;
  }
  return { status, pass, fail, skipped, out, failures: [...out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]) };
}

export function assertAll(assert, pattern, atLeast = 1) {
  const r = runEngine(pattern);
  assert.equal(r.status, 0, `engine tests failed: ${r.failures.join('; ') || r.out.slice(-800)}`);
  assert.equal(r.fail, 0);
  assert.ok(r.pass >= atLeast, `pattern /${pattern}/ matched ${r.pass} tests, expected at least ${atLeast}`);
  return r;
}

export const engineVectorsCurrent = () => {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['scripts/vectors.ts', 'check'], { cwd: dir, encoding: 'utf8', env });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
};
export const schemaModuleCurrent = () => {
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['scripts/gen-schema-module.mjs', '--check'], { cwd: dir, encoding: 'utf8', env });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
};
export const present = existsSync(dir);
