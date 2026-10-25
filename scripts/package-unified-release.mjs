import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import {
  SCOUT_PROVENANCE_FILE,
  buildPackagedProductConfig,
  buildPackagedScoutManifest,
  buildScoutSourceProvenance,
} from './scout-source-contract.mjs';

const root = process.cwd();
const config = JSON.parse(readFileSync(resolve(root, 'product.config.json'), 'utf8'));
const registry = JSON.parse(readFileSync(resolve(root,'public/client-kits/registry.json'),'utf8'));
const kitFiles = new Set(registry.packages.flatMap(row=>[row.file,row.file.replace(/-growth[0-9]+\.zip$/,'-growth1.zip')]));
const args = process.argv.slice(2);
const originIndex = args.indexOf('--hosted-origin');
const hostedOrigin = String(originIndex >= 0 ? args[originIndex + 1] || '' : config.hostedOrigin || '').trim().replace(/\/+$/g, '');
if (hostedOrigin && !/^https:\/\/[^\s/]+(?::\d+)?$/i.test(hostedOrigin)) throw new Error('--hosted-origin/product.config.hostedOrigin must be an HTTPS origin without a path.');
const folderName = `Growth-OS-Unified-v${config.unifiedVersion}`;
const positional = args.find((value, index) => !value.startsWith('--') && (index === 0 || args[index - 1] !== '--hosted-origin'));
const output = resolve(root, positional || `public/downloads/${folderName}.zip`);
const staging = mkdtempSync(join(tmpdir(), 'growth-os-unified-clean-'));
const stagedRoot = join(staging, folderName);
const provenance = buildScoutSourceProvenance(root);
const ignoredSegments = new Set(['.git', '.next', '.sites-runtime', '.vinext', '.wrangler', '.growth-os-cache', '.growth-os-backups', '.growth-os-drills', '.growth-os-certification', '.growth-os-browser-profile', '.growth-os-collector-profile', '.agents', '.codex', '.aws', 'node_modules', 'dist', 'pids']);
const ignoredFiles = new Set(['--help.zip', '.env.local', 'GROWTH_OS_LAUNCH.log', 'GROWTH_OS_URL.txt', 'tsconfig.tsbuildinfo', '.growth-os-first-deploy-secrets.env', '.growth-os-first-deploy-secrets.json']);
function include(source) {
  const rel = relative(root, source); const segments = rel.split(/[\\/]/).filter(Boolean);
  if (segments.some((x) => ignoredSegments.has(x))) return false;
  if (segments[0] === 'artifacts') return false;
  // The operator's running findings/diagnostics belong to this workspace.
  if (rel === 'Summarylive.md') return false;
  if (segments[0] === 'docs' && segments[1] === 'history') return false;
  if (segments[0] === 'public' && segments[1] === 'downloads') return false;
  if (ignoredFiles.has(basename(source))) return false;
  if (/^\.env(?:\.|$)/i.test(basename(source)) && !/\.example$/i.test(basename(source))) return false;
  if (/^\.dev\.vars(?:\.|$)/i.test(basename(source))) return false;
  if (source.toLowerCase().endsWith('.zip')) return segments[0]==='public'&&segments[1]==='client-kits'&&kitFiles.has(basename(source));
  if (/\.bak_[^/\\]+$/i.test(source)) return false;
  return true;
}
try {
  if (!existsSync(join(root, 'manifest.json')) || !existsSync(join(root, 'package.json'))) throw new Error('Unified root must contain both manifest.json and package.json.');
  if (existsSync(join(root, 'chrome-extension')) || existsSync(join(root, 'growth-os-core', 'apps', 'extension'))) throw new Error('Duplicate Scout tree detected. The root is the only canonical extension.');
  cpSync(root, stagedRoot, { recursive: true, filter: include, preserveTimestamps: true });
  writeFileSync(join(stagedRoot, 'product.config.json'), JSON.stringify(buildPackagedProductConfig(config, hostedOrigin), null, 2) + '\n');
  const sourceManifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
  const manifest = buildPackagedScoutManifest(sourceManifest, config, hostedOrigin);
  writeFileSync(join(stagedRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(stagedRoot, SCOUT_PROVENANCE_FILE), JSON.stringify(provenance, null, 2) + '\n');
  if (manifest.manifest_version !== 3) throw new Error('Root Scout manifest is not Manifest V3.');
  for (const file of [manifest.background?.service_worker, manifest.side_panel?.default_path, manifest.action?.default_popup].filter(Boolean)) if (!existsSync(join(stagedRoot, file))) throw new Error(`Scout runtime file missing: ${file}`);
  for (const path of ['app', 'lib', 'growth-os-core', 'supabase', 'scripts', 'START_GROWTH_OS.bat']) if (!existsSync(join(stagedRoot, path))) throw new Error(`Full Growth OS layer missing: ${path}`);
  mkdirSync(resolve(output, '..'), { recursive: true }); rmSync(output, { force: true });
  let zipped = spawnSync('zip', ['-q', '-r', output, folderName], { cwd: staging, stdio: 'inherit' });
  // Windows ships bsdtar (writes .zip with -a) but no zip utility.
  if (zipped.error) {
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    zipped = spawnSync(tar, ['-a', '-c', '-f', output, folderName], { cwd: staging, stdio: 'inherit' });
  }
  if (zipped.status !== 0) throw new Error('zip/tar archive utility failed.');
  const validated = spawnSync(process.execPath, [resolve(root, 'scripts/validate-release-archive.mjs'), '--kind', 'unified', output], { cwd: root, stdio: 'inherit' });
  if (validated.status !== 0) { rmSync(output, { force: true }); throw new Error('Unified clean archive failed validation.'); }
  console.log(`${output}\nEmbedded Scout source fingerprint ${provenance.sourceFingerprint}.`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
