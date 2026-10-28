import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('PHP kit: backup, restore drill in a separate process, tampered backup refused, access-request export and privacy log', () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-operations.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const name of ['integrity:', 'backup and restore drill:', 'restore check:', 'access request:', 'erasure:']) assert.ok(out.checks.some((c) => c.startsWith(name)), name);
  } finally { dispose(kit); }
});

test('both kits offer the same commands, actions and export shape; the Node contract runs the same drill', () => {
  const cron = read('client-runtime-adapters/overlays/php/almachaab-app/cron.php');
  for (const c of ["case 'backup':", "case 'restore-check':", "case 'integrity':"]) assert.ok(cron.includes(c), c);
  const pkg = JSON.parse(read('client-runtime-adapters/overlays/node/package.json'));
  for (const s of ['backup', 'restore:check', 'integrity']) assert.match(pkg.scripts[s], /scripts\/operations\.mts/);
  for (const f of ['client-runtime-adapters/overlays/node/src/app/api/admin/engagement/route.ts', 'client-runtime-adapters/overlays/php/almachaab-app/src/Api/EngagementApi.php'])
    for (const a of ['member-export', 'integrity', 'privacyLog']) assert.ok(read(f).includes(a), `${f}: ${a}`);
  const ts = read('engagement/adapters/sqlite/privacy.ts'), php = read('client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/PrivacyStore.php');
  for (const k of ['contact', 'links', 'consents', 'accounts', 'entries', 'redemptions', 'referrals', 'tiers', 'manualActivities', 'newsletterBlocked', 'foreignKeyProblems', 'violations', 'pendingApprovals']) {
    assert.ok(ts.includes(`${k}:`), `TS ${k}`);
    assert.ok(php.includes(`'${k}' =>`), `PHP ${k}`);
  }
  assert.ok(read('tests/client-runtime/node-engagement.mts').includes("ok('operations:"));
  assert.match(read('engagement/adapters/sqlite/test/privacy.test.ts'), /names an account whose balance was tampered with/);
});

test('the operations guide covers each part of the exit gate', () => {
  const doc = read('docs/current/CLIENT-OPERATIONS.md');
  for (const h of ['## Who is responsible for what', '## What is kept, why, and for how long', '## Access requests and erasure', '## Backups', '## Checking a backup can be restored', '## Restoring', '## Integrity check (investigations)', '## Updating and rolling back', '## Monitoring and incidents', '## Access, by role', '## Supported versions']) assert.ok(doc.includes(h), h);
  assert.ok(doc.includes('Nothing here is legal advice') && doc.includes('Not yet tried on a real client host'));
});
