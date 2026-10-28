#!/usr/bin/env node
// Record a deliberate change to an archived test: the new hash replaces the old one in its stage ledger, and the
// revision (old hash, new hash, date, reason) is kept. Use only when behaviour the test checks was changed on purpose.
//
//   node scripts/revise-archived-test.mjs <path> "<reason>"
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [path, reason] = process.argv.slice(2);
try {
  if (!path || !reason || reason.trim().length < 20) throw Error('Use: node scripts/revise-archived-test.mjs <path> "<reason of at least 20 characters>"');
  const sha = createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex');
  let done = false;
  for (const name of readdirSync(resolve(root, 'tests/archive')).filter((n) => /^stage-\d+\.json$/.test(n))) {
    const file = resolve(root, 'tests/archive', name);
    const ledger = JSON.parse(readFileSync(file, 'utf8'));
    const row = ledger.files.find((f) => f.path === path);
    if (!row) continue;
    if (row.sha256 === sha) throw Error('The file is unchanged; there is nothing to record.');
    (ledger.revisions ??= []).push({ date: new Date().toISOString().slice(0, 10), path, previousSha256: row.sha256, sha256: sha, reason: reason.trim() });
    row.sha256 = sha;
    writeFileSync(file, JSON.stringify(ledger, null, 2) + '\n');
    console.log(`Recorded a revision of ${path} in ${name}.`);
    done = true;
  }
  if (!done) throw Error('Not an archived test: ' + path);
} catch (e) { console.error(e.message); process.exitCode = 1; }
