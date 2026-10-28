#!/usr/bin/env node
// Guards the vendored engagement engine (decision H1).
//
//   node scripts/verify-vendored.mjs                      fail if any vendored file differs from the lock
//   node scripts/verify-vendored.mjs --adopt              hash the files where they are (first import only)
//   node scripts/verify-vendored.mjs --update <dir> --commit <sha>
//                                                         replace the vendored copy with <dir>'s product folder and re-lock
//
// The lock records the source commit and the SHA-256 of every vendored file, so
// "edited here instead of upstream" shows up as a CI failure.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'vendor/growth-engagement');
const LOCK = join(ROOT, 'vendor/growth-engagement.lock.json');
const SKIP = new Set(['node_modules']);

export function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, base));
    else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

export function hashTree(dir = DIR) {
  return Object.fromEntries(listFiles(dir).map((f) => [f, sha(join(dir, f))]));
}

export function verify(dir = DIR, lockPath = LOCK) {
  if (!existsSync(lockPath)) return ['vendor/growth-engagement.lock.json is missing'];
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const now = hashTree(dir);
  const errors = [];
  for (const [f, h] of Object.entries(lock.files)) {
    if (!(f in now)) errors.push(`missing: ${f}`);
    else if (now[f] !== h) errors.push(`edited here instead of upstream: ${f}`);
  }
  for (const f of Object.keys(now)) if (!(f in lock.files)) errors.push(`not in the lock: ${f}`);
  return errors;
}

function writeLock(origin, commit) {
  const version = JSON.parse(readFileSync(join(DIR, 'package.json'), 'utf8')).version;
  const lock = {
    schema: 1,
    package: 'growth-engagement',
    version,
    origin,
    sourceCommit: commit,
    note: 'Do not edit files under vendor/growth-engagement. Change the source repository and re-vendor with scripts/verify-vendored.mjs --update.',
    files: hashTree(),
  };
  writeFileSync(LOCK, JSON.stringify(lock, null, 2) + '\n');
  return lock;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--adopt') {
    const lock = writeLock('growthfinal (bootstrap import, no separate repository yet)', null);
    console.log(`adopted ${Object.keys(lock.files).length} files at version ${lock.version}`);
  } else if (args[0] === '--update') {
    const from = args[1], commit = args[args.indexOf('--commit') + 1];
    if (!from || !commit || commit.startsWith('--')) { console.error('usage: --update <product dir> --commit <sha>'); process.exit(2); }
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    cpSync(resolve(from), DIR, { recursive: true, filter: (s) => !s.split(/[\\/]/).includes('node_modules') });
    const lock = writeLock('genetac/growth-engagement', commit);
    console.log(`vendored ${Object.keys(lock.files).length} files from ${commit}`);
  } else {
    const errors = verify();
    if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} problem(s): vendored engine does not match vendor/growth-engagement.lock.json`); process.exit(1); }
    console.log('vendored engine matches its lock');
  }
}
