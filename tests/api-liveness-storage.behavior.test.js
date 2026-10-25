const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { webcrypto } = require('crypto');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const memory = {};
const listeners = { runtime: null };
const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const local = {
  async get(keys) {
    if (keys === null || keys === undefined) return clone(memory);
    const list = Array.isArray(keys) ? keys : [keys];
    const out = {};
    list.forEach((key) => { if (Object.prototype.hasOwnProperty.call(memory, key)) out[key] = clone(memory[key]); });
    return out;
  },
  async set(patch) { Object.entries(patch || {}).forEach(([key, value]) => { memory[key] = clone(value); }); },
  async remove(keys) { (Array.isArray(keys) ? keys : [keys]).forEach((key) => delete memory[key]); }
};
const noOpEvent = { addListener() {}, removeListener() {} };
const chrome = {
  storage: { local, onChanged: noOpEvent },
  runtime: {
    onInstalled: noOpEvent,
    onStartup: noOpEvent,
    onMessage: { addListener(fn) { listeners.runtime = fn; } },
    getManifest: () => ({ version: 'test' }),
    getURL: (p) => `chrome-extension://test/${p}`,
    sendNativeMessage: async () => ({})
  },
  alarms: { create: async () => {}, clear: async () => {}, onAlarm: noOpEvent },
  sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
  tabs: { query: async () => [], create: async () => ({}), get: async () => ({}), remove: async () => {}, update: async () => ({}), onActivated: noOpEvent, onUpdated: noOpEvent },
  windows: { create: async () => ({}), get: async () => ({}), getAll: async () => [], update: async () => ({}), onBoundsChanged: noOpEvent, onRemoved: noOpEvent },
  scripting: { executeScript: async () => [] },
  permissions: { contains: async () => false }
};
const context = {
  chrome,
  console,
  crypto: webcrypto,
  TextEncoder,
  URL,
  AbortController,
  setTimeout,
  clearTimeout,
  fetch: async () => { throw new Error('fetch should not run in persistence behavior test'); },
  structuredClone: clone
};
context.importScripts = (...files) => {
  for (const file of files) {
    const bridge = fs.readFileSync(path.join(root, file), 'utf8');
    vm.runInContext(bridge, context, { filename: file });
  }
};
vm.createContext(context);
vm.runInContext(source, context, { filename: 'background.js' });

(async () => {
  const saved = await context.persistAiConnectionV9547({
    aiRunMode: 'cloud',
    cloudProvider: 'deepseek',
    aiProvider: 'deepseek',
    aiModel: 'deepseek-v4-flash',
    deepseekKey: 'sk-behavior-test-key'
  });
  assert.equal(saved.provider, 'deepseek');
  assert.equal(saved.model, 'deepseek-v4-flash');
  assert.equal(saved.credentialStored, true);
  assert.equal(memory.aiSettings.deepseekKey, 'sk-behavior-test-key');
  assert.equal(memory.aiSettings.aiProvider, 'deepseek');
  assert.equal(memory.aiSettings.cloudProvider, 'deepseek');
  assert.equal(memory.aiSettings.aiModel, 'deepseek-v4-flash');

  // A blank password field must preserve the saved active provider credential.
  const savedAgain = await context.persistAiConnectionV9547({
    aiRunMode: 'cloud',
    cloudProvider: 'deepseek',
    aiProvider: 'deepseek',
    aiModel: 'deepseek-v4-flash',
    deepseekKey: ''
  });
  assert.equal(savedAgain.credentialStored, true);
  assert.equal(memory.aiSettings.deepseekKey, 'sk-behavior-test-key');

  // Liveness must run using the saved route rather than a UI-supplied key.
  let requestUrl = '';
  context.fetch = async (url) => {
    requestUrl = String(url);
    return {
      ok: true,
      async json() { return { choices: [{ message: { content: 'OK' } }] }; },
      async text() { return ''; }
    };
  };
  const verified = await context.testPersistedAiConnectionV9547({
    provider: 'deepseek', mode: 'cloud', model: 'deepseek-v4-flash', credentialFingerprint: saved.credentialFingerprint
  });
  assert.equal(verified.responseReceived, true);
  assert.match(requestUrl, /^https:\/\/api\.deepseek\.com\/chat\/completions$/);
  assert.equal(memory.aiSettings.connectionVerification['cloud:deepseek'].status, 'verified');

  // The persisted test route must refuse to call a provider if storage has no key.
  memory.aiSettings.deepseekKey = '';
  await assert.rejects(
    () => context.testPersistedAiConnectionV9547({ provider: 'deepseek', mode: 'cloud', model: 'deepseek-v4-flash' }),
    /No DeepSeek API key is stored in Chrome storage/
  );
  console.log('API liveness storage behavior checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
