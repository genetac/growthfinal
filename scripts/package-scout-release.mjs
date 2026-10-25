import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { productRelease, scoutRelease } from './product-release.mjs';
import {
  SCOUT_PROVENANCE_FILE,
  buildPackagedProductConfig,
  buildPackagedScoutManifest,
  buildScoutSourceProvenance,
  discoverScoutSourceFiles,
} from './scout-source-contract.mjs';

const root = process.cwd();
const config = JSON.parse(readFileSync(resolve(root, 'product.config.json'), 'utf8'));
const args = process.argv.slice(2);
const originIndex = args.indexOf('--hosted-origin');
const hostedOrigin = String(originIndex >= 0 ? args[originIndex + 1] || '' : config.hostedOrigin || '').trim().replace(/\/+$/g, '');
if (hostedOrigin && !/^https:\/\/[^\s/]+(?::\d+)?$/i.test(hostedOrigin)) throw new Error('--hosted-origin/product.config.hostedOrigin must be an HTTPS origin without a path.');
const folderName = `Growth-OS-Scout-v${scoutRelease}`;
const positional = args.find((value, index) => !value.startsWith('--') && (index === 0 || args[index - 1] !== '--hosted-origin'));
const output = resolve(root, positional || `public/downloads/${folderName}.zip`);
const staging = mkdtempSync(join(tmpdir(), 'growth-os-scout-clean-'));
const stagedRoot = join(staging, folderName);
const provenance = buildScoutSourceProvenance(root);
const files = discoverScoutSourceFiles(root);

try {
  if (existsSync(resolve(root, 'chrome-extension')) || existsSync(resolve(root, 'growth-os-core/apps/extension'))) throw new Error('Duplicate Scout tree detected. The unified root is the only editable Scout source.');
  mkdirSync(stagedRoot, { recursive: true });
  for (const file of files) {
    const source = resolve(root, file);
    if (!existsSync(source)) throw new Error(`Scout runtime dependency missing: ${file}`);
    const target = join(stagedRoot, file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target, { preserveTimestamps: true });
  }

  const sourceManifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
  writeFileSync(join(stagedRoot, 'manifest.json'), JSON.stringify(buildPackagedScoutManifest(sourceManifest, config, hostedOrigin), null, 2) + '\n');
  writeFileSync(join(stagedRoot, 'product.config.json'), JSON.stringify(buildPackagedProductConfig(config, hostedOrigin), null, 2) + '\n');
  writeFileSync(join(stagedRoot, SCOUT_PROVENANCE_FILE), JSON.stringify(provenance, null, 2) + '\n');

  mkdirSync(resolve(output, '..'), { recursive: true });
  rmSync(output, { force: true });
  let zipped = spawnSync('zip', ['-q', '-r', output, folderName], { cwd: staging, stdio: 'inherit' });
  // Windows ships bsdtar (writes .zip with -a) but no zip utility — same
  // fallback the unified packager uses, so `npm run package:scout` and the
  // standalone Scout build work on stock Windows.
  if (zipped.error) {
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    zipped = spawnSync(tar, ['-a', '-c', '-f', output, folderName], { cwd: staging, stdio: 'inherit' });
  }
  if (zipped.status !== 0) throw new Error('zip/tar archive utility failed.');
  const validated = spawnSync(process.execPath, [resolve(root, 'scripts/validate-release-archive.mjs'), '--kind', 'scout', output], { cwd: root, stdio: 'inherit' });
  if (validated.status !== 0) { rmSync(output, { force: true }); throw new Error('Scout extension-only archive failed validation.'); }
  console.log(`${output}\nGenerated from unified source fingerprint ${provenance.sourceFingerprint} (${productRelease}).`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
