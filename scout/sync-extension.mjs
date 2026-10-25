#!/usr/bin/env node
// Syncs the committed prebuilt Scout runtime copy (scout/extension/) from the
// canonical unified source.
//
// scout/extension/ exists so the scout/ product folder can be exported from
// the unified tree (or a clean checkout) and used immediately:
//
//   scout/extension/  ->  chrome://extensions -> Developer mode -> Load unpacked
//
// It is a DERIVED artifact, never a second editable source: the canonical
// extension source stays at the unified root, and
// tests/scout-standalone-extension-sync.test.mjs fails the regression suite
// whenever this copy drifts from the canonical root (any extension change
// requires `npm run scout:sync` before commit).

import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scoutDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scoutDir, '..');
const extensionDir = resolve(scoutDir, 'extension');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status ?? 'null'}.`);
  }
}

// 1. Canonical build (validates the artifact with the official --kind scout gate).
run(process.execPath, ['scout/build.mjs']);

// 2. Replace the committed prebuilt copy with the fresh validated output.
const config = JSON.parse(readFileSync(resolve(repoRoot, 'product.config.json'), 'utf8'));
const folderName = `Growth-OS-Scout-v${config.scoutVersion}`;
const builtRoot = resolve(scoutDir, 'dist', folderName);
if (!existsSync(builtRoot)) throw new Error(`Canonical build output missing: scout/dist/${folderName}`);

rmSync(extensionDir, { recursive: true, force: true });
cpSync(builtRoot, extensionDir, { recursive: true, preserveTimestamps: true });

// 3. Receipt.
let files = 0;
let bytes = 0;
(function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const child = join(directory, entry.name);
    if (entry.isDirectory()) walk(child);
    else {
      files += 1;
      bytes += statSync(child).size;
    }
  }
})(extensionDir);

console.log('');
console.log('scout/extension/ synced from the canonical unified source.');
console.log(`  Files: ${files}`);
console.log(`  Bytes: ${bytes.toLocaleString('en-US')}`);
console.log('  Load:  chrome://extensions -> Developer mode -> Load unpacked -> scout/extension');
