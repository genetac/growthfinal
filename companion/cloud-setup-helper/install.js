#!/usr/bin/env node
'use strict';

/** Register the fixed Cloud Setup Helper native host for one Chrome extension ID. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HELPER_DIR = __dirname;
const HOST_NAME = 'com.maps_seo_scanner.cloud_setup';

function stateDirectory() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || process.env.LOCALAPPDATA || os.homedir(), 'Maps SEO Scanner');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Maps SEO Scanner');
  return path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'maps-seo-scanner');
}
function persistentStatePath() { return path.join(stateDirectory(), 'cloud-setup-state.json'); }
function readJson(filePath, fallback = {}) { try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (_) { return fallback; } }
function migrateLegacyStateFromHostPath(hostPath) {
  try {
    const target = persistentStatePath();
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    if (fs.existsSync(target) || !hostPath) return false;
    const legacy = path.join(path.dirname(hostPath), 'cloud-setup-state.json');
    if (!fs.existsSync(legacy)) return false;
    fs.copyFileSync(legacy, target);
    try { fs.chmodSync(target, 0o600); } catch (_) {}
    return true;
  } catch (_) { return false; }
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? String(process.argv[index + 1] || '').trim() : '';
}

function extensionId() {
  const id = argValue('--extension-id');
  if (!/^[a-p]{32}$/.test(id)) throw new Error('Pass the exact 32-character Chrome extension ID: --extension-id abcdefghijklmnopqrstuvwxyzabcdef');
  return id;
}

function chromeManifestDir(platform) {
  if (platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts');
  if (platform === 'linux') return path.join(os.homedir(), '.config', 'google-chrome', 'NativeMessagingHosts');
  return HELPER_DIR;
}

function install() {
  const id = extensionId();
  const platform = process.platform;
  const manifestDir = chromeManifestDir(platform);
  fs.mkdirSync(manifestDir, { recursive: true });
  const hostPath = platform === 'win32' ? path.join(HELPER_DIR, 'native-host.cmd') : path.join(HELPER_DIR, 'native-host.js');
  if (platform !== 'win32') fs.chmodSync(hostPath, 0o755);
  const manifestPath = path.join(manifestDir, `${HOST_NAME}.json`);
  const previous = readJson(manifestPath, {});
  const migrated = migrateLegacyStateFromHostPath(previous.path);
  const priorOrigins = Array.isArray(previous.allowed_origins) ? previous.allowed_origins.filter((origin) => /^chrome-extension:\/\/[a-p]{32}\/$/.test(String(origin))) : [];
  const allowedOrigins = [...new Set([...priorOrigins, `chrome-extension://${id}/`])];
  const manifest = {
    name: HOST_NAME,
    description: 'Maps SEO Scanner Cloud Setup Helper',
    path: hostPath,
    type: 'stdio',
    allowed_origins: allowedOrigins
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  if (platform === 'win32') {
    const result = spawnSync('reg.exe', ['ADD', `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Could not register the helper in the current-user Chrome registry.');
  }
  process.stdout.write(`\n✓ Cloud Setup Helper installed for extension ${id}.\nManifest: ${manifestPath}\n${migrated ? '✓ Previous helper settings migrated to persistent local state.\n' : ''}Allowed extension IDs retained: ${allowedOrigins.length}.\nReturn to Control → Cloud backup & client vault, then choose Check helper.\n`);
}

function uninstall() {
  const platform = process.platform;
  const manifestPath = path.join(chromeManifestDir(platform), `${HOST_NAME}.json`);
  try { fs.unlinkSync(manifestPath); } catch (_) {}
  if (platform === 'win32') spawnSync('reg.exe', ['DELETE', `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`, '/f'], { stdio: 'inherit' });
  process.stdout.write('Cloud Setup Helper registration removed.\n');
}

try {
  if (process.argv.includes('--uninstall')) uninstall();
  else install();
} catch (error) {
  process.stderr.write(`✗ ${error?.message || 'Install failed.'}\n`);
  process.exitCode = 1;
}
