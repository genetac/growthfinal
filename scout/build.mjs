#!/usr/bin/env node
// Scout standalone product builder.
//
// Produces everything needed to distribute Growth OS Scout on its own —
// without duplicating or touching the canonical unified source tree:
//
//   scout/dist/Growth-OS-Scout-v<version>.zip   <- shareable archive (direct send / hosted download)
//   scout/dist/Growth-OS-Scout-v<version>/      <- unpacked, Chrome-loadable extension folder
//
// The archive itself is produced by the canonical packager
// (`scripts/package-scout-release.mjs` — the exact same code path as
// `npm run package:scout`), so an artifact built here is the same product the
// hosted platform serves at /downloads, including the embedded
// SCOUT-SOURCE-PROVENANCE.json fingerprint and the `--kind scout` release
// validation gate.
//
// Usage (from repo root or from scout/):
//   node scout/build.mjs
//   node scout/build.mjs --hosted-origin https://your-hosted-origin
//   cd scout && npm run build

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scoutDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scoutDir, '..');
const config = JSON.parse(readFileSync(resolve(repoRoot, 'product.config.json'), 'utf8'));

// Version guard: scout/package.json must stay in lockstep with the canonical
// product config, or the artifact would advertise the wrong product version.
const scoutPackage = JSON.parse(readFileSync(resolve(scoutDir, 'package.json'), 'utf8'));
if (scoutPackage.version !== config.scoutVersion) {
  throw new Error(
    `scout/package.json version ${scoutPackage.version} is out of sync with product.config.json scoutVersion ${config.scoutVersion}. Update both together.`,
  );
}

const folderName = `Growth-OS-Scout-v${config.scoutVersion}`;
const distDir = resolve(scoutDir, 'dist');
const zipRelative = `scout/dist/${folderName}.zip`; // the canonical packager resolves positional output against the repo root
const zipPath = resolve(repoRoot, zipRelative);
const unpackedPath = resolve(distDir, folderName);

const hostedIndex = process.argv.indexOf('--hosted-origin');
const hostedArgs = hostedIndex >= 0 ? ['--hosted-origin', process.argv[hostedIndex + 1] || ''] : [];

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status ?? 'null'}.`);
  }
}

// 1. Clean only this product's build output.
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

// 2. Canonical Scout packaging (same pipeline as `npm run package:scout`),
//    redirected into scout/dist so the unified tree stays untouched.
run(process.execPath, ['scripts/package-scout-release.mjs', ...hostedArgs, zipRelative]);

// 3. Materialize the unpacked, Chrome-loadable folder next to the zip.
const staging = mkdtempSync(join(tmpdir(), 'growth-os-scout-unpack-'));
try {
  const hasUnzip = !spawnSync('unzip', ['-v'], { encoding: 'utf8' }).error;
  const tarBin = process.platform === 'win32'
    ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';
  const extract = hasUnzip
    ? spawnSync('unzip', ['-q', zipPath, '-d', staging], { encoding: 'utf8' })
    : spawnSync(tarBin, ['-xf', zipPath, '-C', staging], { encoding: 'utf8' });
  if (extract.error || extract.status !== 0) {
    throw new Error(`Could not unpack ${folderName}.zip: ${String(extract.stderr || extract.error?.message || '').trim()}`);
  }
  const extractedRoot = join(staging, folderName);
  if (!existsSync(extractedRoot)) throw new Error(`Archive root ${folderName}/ is missing after unpack.`);
  cpSync(extractedRoot, unpackedPath, { recursive: true, preserveTimestamps: true });
} finally {
  rmSync(staging, { recursive: true, force: true });
}

// 4. Receipt: sizes, SHA-256, and the embedded source fingerprint so the
//    artifact can be verified at a glance and quoted in release notes.
const provenance = JSON.parse(
  readFileSync(resolve(unpackedPath, 'SCOUT-SOURCE-PROVENANCE.json'), 'utf8'),
);
const zipBytes = statSync(zipPath).size;
const zipSha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
const fileCount = countFiles(unpackedPath);

console.log('');
console.log('Scout standalone build complete.');
console.log(`  Zip:            scout/dist/${folderName}.zip (${zipBytes.toLocaleString('en-US')} bytes)`);
console.log(`  Zip SHA-256:    ${zipSha256}`);
console.log(`  Unpacked:       scout/dist/${folderName}/ (${fileCount} files)`);
console.log(`                  chrome://extensions -> Developer mode -> Load unpacked`);
console.log(`  Source fingerprint: ${provenance.sourceFingerprint}`);

function countFiles(directory) {
  let total = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) total += countFiles(join(directory, entry.name));
    else total += 1;
  }
  return total;
}
