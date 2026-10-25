#!/usr/bin/env node
'use strict';

/**
 * Fixed Supabase Cloud Vault setup wizard.
 * It deploys this project's Cloud Vault + Cloud Foundation migrations and sync-vault Edge Function.
 * Tokens/passwords live only in this process environment and are never persisted.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');

const HELPER_DIR = __dirname;
const PROJECT_ROOT = path.resolve(HELPER_DIR, '..', '..');
function stateDirectory() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || process.env.LOCALAPPDATA || os.homedir(), 'Maps SEO Scanner');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Maps SEO Scanner');
  return path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'maps-seo-scanner');
}
const STATE_DIR = stateDirectory();
const STATE_PATH = path.join(STATE_DIR, 'cloud-setup-state.json');
const LEGACY_STATE_PATH = path.join(HELPER_DIR, 'cloud-setup-state.json');
function ensurePersistentState() {
  fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(STATE_PATH) && fs.existsSync(LEGACY_STATE_PATH)) {
    fs.copyFileSync(LEGACY_STATE_PATH, STATE_PATH);
    try { fs.chmodSync(STATE_PATH, 0o600); } catch (_) {}
  }
}
function readState() { ensurePersistentState(); try { return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch (_) { return {}; } }

/**
 * Harden the file mode / ACL on the state file.
 *
 * §C.3.7 (B0 fix): `mode: 0o600` is a no-op on Windows — the file inherits
 * ACLs from %APPDATA% which are generally user-private but not enforced.
 * On Windows we explicitly run `icacls` to remove inheritance and grant
 * access only to the current user. On POSIX we re-assert 0o600.
 *
 * Failures are logged to stderr but never thrown — the wizard has bigger
 * problems to worry about than a soft file-mode hardening failure, and the
 * operator can re-run.
 */
function hardenStateFilePermissions() {
  try {
    if (process.platform === 'win32') {
      const user = process.env.USERNAME || process.env.USER || '';
      if (!user) return; // can't harden without a username
      // /inheritance:r  — remove inherited ACEs
      // /grant:r        — replace (not merge) explicit grants
      // <user>:F        — full control to the current user only
      execFileSync('icacls', [STATE_PATH, '/inheritance:r', '/grant:r', `${user}:F`], { stdio: 'ignore' });
    } else {
      try { fs.chmodSync(STATE_PATH, 0o600); } catch (_) {}
    }
  } catch (error) {
    process.stderr.write(`[cloud-setup-helper] warning: could not harden state file permissions: ${error?.message || error}\n`);
  }
}
const MIGRATIONS_DIR = path.join(PROJECT_ROOT, 'supabase', 'migrations');
const FUNCTION_DIR = path.join(PROJECT_ROOT, 'supabase', 'functions', 'sync-vault');
const PROVIDER_FUNCTION_DIR = path.join(PROJECT_ROOT, 'supabase', 'functions', 'provider-connections');
const REVIEW_FUNCTION_DIR = path.join(PROJECT_ROOT, 'supabase', 'functions', 'generate-client-review');
const RESEARCH_FUNCTION_DIR = path.join(PROJECT_ROOT, 'supabase', 'functions', 'research-run');
const LOCAL_DEPLOYMENT_PRESET = Object.freeze({
  projectRef: '',
  projectUrl: '',
  publishableKey: '',
  workspaceName: 'My workspace'
});

function heading(text) {
  process.stdout.write(`\n=== ${text} ===\n`);
}

function requireNode20() {
  const major = Number(String(process.versions.node || '').split('.')[0] || 0);
  if (major < 20) throw new Error(`Node.js 20+ is required for npx Supabase CLI. Found Node ${process.versions.node}.`);
}

function ask(question, { required = false, secret = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!secret || !process.stdin.isTTY || !process.stdout.isTTY || typeof process.stdin.setRawMode !== 'function') {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(question, (answer) => {
        rl.close();
        const value = String(answer || '').trim();
        if (required && !value) return reject(new Error('This value is required.'));
        resolve(value);
      });
      return;
    }
    process.stdout.write(question);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const onData = (key) => {
      if (key === '\u0003') {
        cleanup();
        reject(new Error('Setup cancelled.'));
      } else if (key === '\r' || key === '\n') {
        cleanup();
        process.stdout.write('\n');
        const result = value.trim();
        if (required && !result) return reject(new Error('This value is required.'));
        resolve(result);
      } else if (key === '\u007f' || key === '\b') {
        value = value.slice(0, -1);
      } else if (!key.startsWith('\u001b')) {
        value += key;
      }
    };
    const cleanup = () => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };
    process.stdin.on('data', onData);
  });
}

function validateProjectRef(value) {
  const ref = String(value || '').trim();
  if (!/^[a-z0-9]{8,40}$/i.test(ref)) throw new Error('Project ref must be the identifier from your Supabase project URL, for example abcdefghijklmnop.');
  return ref;
}

function validateProjectUrl(value, projectRef) {
  const url = String(value || '').trim().replace(/\/$/, '');
  const expected = `https://${projectRef}.supabase.co`;
  if (url !== expected) throw new Error(`Project URL must match ${expected}.`);
  return url;
}

function validatePublishableKey(value) {
  const key = String(value || '').trim();
  if (key.length < 20 || /service[_-]?role|secret/i.test(key)) {
    throw new Error('Use your project publishable/anon key. Do not use a service-role or secret key.');
  }
  return key;
}

/**
 * Quote an argument for the command line passed to cmd.exe. Inputs to the
 * Supabase workflow are validated before this point; this remains deliberately
 * narrow because the wizard must never accept arbitrary browser commands.
 */
function quoteForWindowsCmd(value) {
  // Wizard command arguments are fixed or validated; quote them so cmd.exe
  // receives one argument per value on Windows.
  return `"${String(value ?? '').replace(/"/g, '\\"')}"`;
}
function run(command, args, env = {}) {
  return new Promise((resolve, reject) => {
    const options = {
      cwd: PROJECT_ROOT,
      env: { ...process.env, ...env },
      stdio: 'inherit',
      shell: false,
      windowsHide: false
    };

    // Node now rejects direct .cmd/.bat spawning on Windows with EINVAL unless
    // a shell is used. Invoke cmd.exe explicitly instead of enabling a broad
    // shell mode, and only pass this wizard's fixed command allowlist.
    const isWindowsCmd = process.platform === 'win32' && /\.cmd$/i.test(String(command));
    const child = isWindowsCmd
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', [command, ...args].map(quoteForWindowsCmd).join(' ')], options)
      : spawn(command, args, options);

    child.on('error', (error) => {
      const hint = isWindowsCmd && error?.code === 'EINVAL'
        ? ' Windows could not start the Supabase CLI. Close this terminal, open a new PowerShell, and confirm `npx --version` works.'
        : '';
      reject(new Error(`${error?.message || 'Could not start command.'}${hint}`));
    });
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`${command} ${args.join(' ')} failed with exit code ${code}.`)));
  });
}

async function runSupabase(args, env) {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  await run(npx, ['--yes', 'supabase@latest', ...args], env);
}

function writeState(state) {
  ensurePersistentState();
  const safeState = {
    version: 2,
    projectRef: state.projectRef,
    projectUrl: state.projectUrl,
    publishableKey: state.publishableKey,
    workspaceName: state.workspaceName || 'Client vault',
    deployedAt: new Date().toISOString(),
    lastResult: 'Cloud Vault + unified visibility schema and Edge Functions deployed.',
    providerEncryptionConfigured: Boolean(state.providerEncryptionConfigured),
    lastError: null
  };
  fs.writeFileSync(STATE_PATH, JSON.stringify(safeState, null, 2), { mode: 0o600 });
  hardenStateFilePermissions(); // §C.3.7: enforce 0o600 on POSIX, icacls ACL on Windows
}

async function main() {
  heading('Maps SEO Scanner · Cloud Vault setup');
  requireNode20();
  if (!fs.existsSync(MIGRATIONS_DIR) || !fs.existsSync(FUNCTION_DIR) || !fs.existsSync(PROVIDER_FUNCTION_DIR) || !fs.existsSync(REVIEW_FUNCTION_DIR)) {
    throw new Error('This project is missing a required Phase A Supabase migration or Edge Function. Re-download the full scanner project.');
  }
  process.stdout.write('\nThis helper deploys the included Cloud Vault, Cloud Foundation, and Phase A migrations plus protected Edge Functions.\n');
  process.stdout.write('Your Supabase management token and database password stay in this terminal process only.\n');

  const suppliedRef = await ask(`Supabase project ref [${LOCAL_DEPLOYMENT_PRESET.projectRef}]: `);
  const projectRef = validateProjectRef(suppliedRef || LOCAL_DEPLOYMENT_PRESET.projectRef);
  const suppliedUrl = await ask(`Project URL [${LOCAL_DEPLOYMENT_PRESET.projectUrl}]: `);
  const projectUrl = validateProjectUrl(suppliedUrl || LOCAL_DEPLOYMENT_PRESET.projectUrl, projectRef);
  const suppliedKey = await ask('Publishable / anon key (Settings → API) [preset]: ', { secret: true });
  const publishableKey = validatePublishableKey(suppliedKey || LOCAL_DEPLOYMENT_PRESET.publishableKey);
  const accessToken = await ask('Supabase Personal Access Token (for deployment only): ', { required: true, secret: true });
  const databasePassword = await ask('Database password (for migration deployment): ', { required: true, secret: true });
  const workspaceName = (await ask(`Vault name [${LOCAL_DEPLOYMENT_PRESET.workspaceName}]: `)) || LOCAL_DEPLOYMENT_PRESET.workspaceName;
  const prior = readState();
  let providerEncryptionConfigured = Boolean(prior?.providerEncryptionConfigured);
  let providerEncryptionKey = '';
  if (!providerEncryptionConfigured) {
    const shouldConfigure = await ask('Configure protected provider-connection encryption now? [Y/n]: ');
    if (!/^n(?:o)?$/i.test(String(shouldConfigure || '').trim())) {
      providerEncryptionKey = crypto.randomBytes(32).toString('base64url');
      providerEncryptionConfigured = true;
    }
  }

  const env = {
    SUPABASE_ACCESS_TOKEN: accessToken,
    SUPABASE_DB_PASSWORD: databasePassword
  };

  heading('Linking project');
  await runSupabase(['link', '--project-ref', projectRef], env);

  heading('Applying Cloud Vault + Cloud Foundation migrations');
  await runSupabase(['db', 'push', '--linked', '--yes'], env);

  heading('Deploying Cloud Vault and Phase A Edge Functions');
  await runSupabase(['functions', 'deploy', 'sync-vault', '--project-ref', projectRef, '--use-api'], env);
  await runSupabase(['functions', 'deploy', 'provider-connections', '--project-ref', projectRef, '--use-api'], env);
  await runSupabase(['functions', 'deploy', 'generate-client-review', '--project-ref', projectRef, '--use-api'], env);
  await runSupabase(['functions', 'deploy', 'research-run', '--project-ref', projectRef, '--use-api'], env);

  if (providerEncryptionKey) {
    heading('Configuring protected provider credential encryption');
    await runSupabase(['secrets', 'set', `PROVIDER_CONNECTION_ENCRYPTION_KEY=${providerEncryptionKey}`, '--project-ref', projectRef], env);
    process.stdout.write('✓ Provider-connection encryption secret configured. The key was not saved in this project or Chrome.\n');
  } else if (providerEncryptionConfigured) {
    process.stdout.write('\nProvider-connection encryption was previously configured; leaving the existing Edge secret unchanged.\n');
  } else {
    process.stdout.write('\nProvider connection storage remains disabled until PROVIDER_CONNECTION_ENCRYPTION_KEY is configured. Cloud Vault sync still works.\n');
  }

  heading('Verifying deployment');
  await runSupabase(['functions', 'list', '--project-ref', projectRef], env);

  writeState({ projectRef, projectUrl, publishableKey, workspaceName, providerEncryptionConfigured });
  process.stdout.write('\n✓ Cloud Vault + unified visibility deployment complete. Return to the extension and use “Use helper settings”.\n');
  process.stdout.write('Then create/sign in to your separate Client Vault user account in the extension.\n');
}

main().catch((error) => {
  const prior = readState();
  try { ensurePersistentState(); } catch (_) {};
  try {
    fs.writeFileSync(STATE_PATH, JSON.stringify({ ...prior, lastError: error?.message || 'Setup failed.', lastResult: null, updatedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
    hardenStateFilePermissions(); // §C.3.7: harden even on error path so a partial state file is not world-readable
  } catch (_) {}
  process.stderr.write(`\n✗ ${error?.message || 'Setup failed.'}\n`);
  process.exitCode = 1;
});
