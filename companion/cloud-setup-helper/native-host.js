#!/usr/bin/env node
'use strict';

/**
 * Maps SEO Scanner — Cloud Setup Helper native messaging host.
 *
 * Security boundary:
 * - Only accepts a small fixed command allowlist.
 * - Never executes arbitrary commands from Chrome.
 * - Never stores a Supabase management token or database password.
 * - Launches the interactive setup wizard in the user's terminal, so sensitive
 *   setup values do not pass through extension storage or native messages.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');

const HELPER_DIR = __dirname;
function stateDirectory() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || process.env.LOCALAPPDATA || os.homedir(), 'Maps SEO Scanner');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Maps SEO Scanner');
  return path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'maps-seo-scanner');
}
const STATE_DIR = stateDirectory();
const STATE_PATH = path.join(STATE_DIR, 'cloud-setup-state.json');
const LEGACY_STATE_PATH = path.join(HELPER_DIR, 'cloud-setup-state.json');
const WIZARD_PATH = path.join(HELPER_DIR, 'setup-wizard.js');
const MAX_MESSAGE_BYTES = 1024 * 1024;

function log(...args) {
  process.stderr.write(`[cloud-setup-helper] ${args.join(' ')}\n`);
}

function safeReadJson(filePath, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (_) { return fallback; }
}

function ensurePersistentState() {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(STATE_PATH) && fs.existsSync(LEGACY_STATE_PATH)) {
      fs.copyFileSync(LEGACY_STATE_PATH, STATE_PATH);
      try { fs.chmodSync(STATE_PATH, 0o600); } catch (_) {}
    }
  } catch (error) { log('State initialization failed:', error?.message || error); }
}

function commandExists(command) {
  return new Promise((resolve) => {
    const executable = process.platform === 'win32' ? 'where' : 'which';
    const child = spawn(executable, [command], { stdio: 'ignore' });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  });
}

function nodeMajor() {
  const match = String(process.versions.node || '').match(/^(\d+)/);
  return match ? Number(match[1]) : 0;
}

async function statusPayload() {
  ensurePersistentState();
  const state = safeReadJson(STATE_PATH, {});
  return {
    ok: true,
    helper: {
      installed: true,
      nodeVersion: process.versions.node,
      nodeSupported: nodeMajor() >= 20,
      npxAvailable: await commandExists(process.platform === 'win32' ? 'npx.cmd' : 'npx'),
      configured: Boolean(state.projectRef && state.projectUrl && state.publishableKey),
      projectRef: state.projectRef || '',
      projectUrl: state.projectUrl || '',
      publishableKey: state.publishableKey || '',
      deployedAt: state.deployedAt || null,
      lastResult: state.lastResult || null,
      lastError: state.lastError || null
    }
  };
}

function commandAvailable(command) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const result = spawnSync(probe, [command], { stdio: 'ignore' });
  return result.status === 0;
}

function launchSetupWizard() {
  ensurePersistentState();
  if (!fs.existsSync(WIZARD_PATH)) throw new Error('Setup wizard is missing. Reinstall the Cloud Setup Helper from the scanner project.');
  let child;
  if (process.platform === 'win32') {
    child = spawn('cmd.exe', ['/d', '/s', '/c', 'start', '"Maps SEO Cloud Setup"', 'cmd.exe', '/k', `node "${WIZARD_PATH}"`], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
  } else if (process.platform === 'darwin') {
    const script = `tell application "Terminal" to do script "node '${WIZARD_PATH.replace(/'/g, "'\\''")}'"`;
    child = spawn('osascript', ['-e', script], { detached: true, stdio: 'ignore' });
  } else {
    // §C.3.8 (B0 fix): expanded probe list to cover modern Linux terminals.
    // Order: distro-default first, then GNOME, KDE, classic X11, then the
    // modern GPU/native terminals that have appeared in the last few years.
    // Adding `kitty`, `tilix`, `foot`, `weston-terminal` so users on
    // Arch/Fedora/Sway/wlroots don't fall through to the "no supported
    // terminal" error.
    const terminalCandidates = [
      ['x-terminal-emulator', ['-e', 'node', WIZARD_PATH]],
      ['gnome-terminal', ['--', 'node', WIZARD_PATH]],
      ['konsole', ['-e', 'node', WIZARD_PATH]],
      ['xterm', ['-e', 'node', WIZARD_PATH]],
      ['kitty', ['node', WIZARD_PATH]],
      ['tilix', ['-e', 'node', WIZARD_PATH]],
      ['foot', ['node', WIZARD_PATH]],
      ['weston-terminal', ['--', 'node', WIZARD_PATH]]
    ];
    const found = terminalCandidates.find(([command]) => commandAvailable(command));
    if (!found) throw new Error(`No supported terminal application was found. Run node "${WIZARD_PATH}" directly from a terminal.`);
    child = spawn(found[0], found[1], { detached: true, stdio: 'ignore' });
  }
  child.on('error', (error) => log('Terminal launch failed:', error?.message || error));
  child.unref();
  return { ok: true, started: true, message: 'Cloud Setup Helper opened in a local terminal. Complete the prompts there, then return here and choose Use helper settings.' };
}

function sendNativeMessage(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  if (body.length > MAX_MESSAGE_BYTES) throw new Error('Native helper response exceeded Chrome\'s 1 MB limit.');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]));
}

let readBuffer = Buffer.alloc(0);
let inputEnded = false;
let pendingRequests = 0;
function maybeExit() { if (inputEnded && pendingRequests === 0) process.exit(0); }
process.stdin.on('data', (chunk) => {
  readBuffer = Buffer.concat([readBuffer, chunk]);
  while (readBuffer.length >= 4) {
    const length = readBuffer.readUInt32LE(0);
    if (length > MAX_MESSAGE_BYTES) {
      sendNativeMessage({ ok: false, error: 'Incoming message exceeds the 1 MB helper limit.' });
      process.exitCode = 1;
      return;
    }
    if (readBuffer.length < 4 + length) return;
    const payload = readBuffer.subarray(4, 4 + length);
    readBuffer = readBuffer.subarray(4 + length);
    pendingRequests += 1;
    handleMessage(payload)
      .catch((error) => sendNativeMessage({ ok: false, error: error?.message || 'Cloud Setup Helper failed.' }))
      .finally(() => { pendingRequests -= 1; maybeExit(); });
  }
});

async function handleMessage(payload) {
  let request;
  try {
    request = JSON.parse(payload.toString('utf8'));
  } catch (_) {
    sendNativeMessage({ ok: false, error: 'Invalid helper message.' });
    return;
  }
  const action = String(request?.action || '');
  if (action === 'status') {
    sendNativeMessage(await statusPayload());
    return;
  }
  if (action === 'open-setup') {
    sendNativeMessage(launchSetupWizard());
    return;
  }
  if (action === 'project-config') {
    ensurePersistentState();
    const state = safeReadJson(STATE_PATH, {});
    if (!state.projectUrl || !state.publishableKey) {
      sendNativeMessage({ ok: false, error: 'No completed Cloud Setup Helper configuration was found. Open setup and finish all prompts first.' });
      return;
    }
    sendNativeMessage({
      ok: true,
      config: {
        projectUrl: state.projectUrl,
        publishableKey: state.publishableKey,
        workspaceName: state.workspaceName || 'Client vault'
      }
    });
    return;
  }
  sendNativeMessage({ ok: false, error: 'Unsupported Cloud Setup Helper action.' });
}

process.stdin.on('end', () => { inputEnded = true; maybeExit(); });
log('Native host started.');
