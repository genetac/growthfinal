import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { SCOUT_PROVENANCE_FILE } from './scout-source-contract.mjs';

const root = process.cwd();
const config = JSON.parse(readFileSync(resolve(root, 'product.config.json'), 'utf8'));
const args = process.argv.slice(2);
const unified = resolve(root, args[0] || `public/downloads/Growth-OS-Unified-v${config.unifiedVersion}.zip`);
const scout = resolve(root, args[1] || `public/downloads/Growth-OS-Scout-v${config.scoutVersion}.zip`);
if (!existsSync(unified) || !existsSync(scout)) throw new Error('Both Unified and Scout release archives are required. Run npm run package:all.');

function runUnzip(params, label, encoding = 'utf8') {
  const result = spawnSync('unzip', params, { encoding, maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${label} failed: ${String(result.stderr || result.error?.message || '').trim()}`);
  return encoding === null ? result.stdout : String(result.stdout || '');
}
function entries(archive) {
  return runUnzip(['-Z1', archive], 'ZIP listing').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}
function rootName(list) { return list[0].split('/')[0]; }
function read(archive, archiveRoot, file, encoding = null) {
  return runUnzip(['-p', archive, `${archiveRoot}/${file}`], `read ${file}`, encoding);
}

const unifiedEntries = entries(unified), scoutEntries = entries(scout);
const unifiedRoot = rootName(unifiedEntries), scoutRoot = rootName(scoutEntries);
const unifiedProvenance = JSON.parse(read(unified, unifiedRoot, SCOUT_PROVENANCE_FILE, 'utf8'));
const scoutProvenance = JSON.parse(read(scout, scoutRoot, SCOUT_PROVENANCE_FILE, 'utf8'));
if (unifiedProvenance.source !== 'unified-root' || scoutProvenance.source !== 'unified-root') throw new Error('Release provenance must declare unified-root as the only Scout source.');
if (unifiedProvenance.sourceFingerprint !== scoutProvenance.sourceFingerprint) throw new Error('Unified and Scout were not generated from the same Scout source fingerprint.');
for (const key of ['unifiedVersion', 'scoutVersion', 'extensionRuntimeVersion', 'hotfixLabel', 'fileCount']) {
  if (unifiedProvenance[key] !== scoutProvenance[key]) throw new Error(`Release provenance mismatch: ${key}`);
}

for (const item of scoutProvenance.files) {
  const unifiedPath = `${unifiedRoot}/${item.path}`, scoutPath = `${scoutRoot}/${item.path}`;
  if (!unifiedEntries.includes(unifiedPath)) throw new Error(`Unified archive is missing Scout source file: ${item.path}`);
  if (!scoutEntries.includes(scoutPath)) throw new Error(`Scout archive is missing canonical file: ${item.path}`);
  const a = read(unified, unifiedRoot, item.path, null), b = read(scout, scoutRoot, item.path, null);
  if (!Buffer.from(a).equals(Buffer.from(b))) throw new Error(`Packaged Scout file differs between Unified and standalone archives: ${item.path}`);
}
console.log(`Verified release pair: Unified + Scout share source fingerprint ${scoutProvenance.sourceFingerprint}.`);
