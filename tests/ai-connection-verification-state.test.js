const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { webcrypto } = require('crypto');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const memory = {};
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
  runtime: { onInstalled: noOpEvent, onStartup: noOpEvent, onMessage: noOpEvent, getManifest: () => ({ version: 'test' }), getURL: (p) => `chrome-extension://test/${p}`, sendNativeMessage: async () => ({}) },
  alarms: { create: async () => {}, clear: async () => {}, onAlarm: noOpEvent },
  sidePanel: { setPanelBehavior: async () => {}, open: async () => {} },
  tabs: { query: async () => [], create: async () => ({}), get: async () => ({}), remove: async () => {}, update: async () => ({}), onActivated: noOpEvent, onUpdated: noOpEvent },
  windows: { create: async () => ({}), get: async () => ({}), getAll: async () => [], update: async () => ({}), onBoundsChanged: noOpEvent, onRemoved: noOpEvent },
  scripting: { executeScript: async () => [] },
  permissions: { contains: async () => false }
};
const context = {
  chrome, console, crypto: webcrypto, TextEncoder, URL, AbortController,
  setTimeout, clearTimeout, structuredClone: clone,
  fetch: async () => ({ ok: true, async json() { return { message: { content: 'OK' }, choices: [{ message: { content: 'OK' } }] }; }, async text() { return ''; } })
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
  // Confirm a local route first.
  const localRoute = await context.persistAiConnectionV9547({
    aiRunMode: 'local', aiProvider: 'ollama', aiModel: 'llama3.2',
    ollamaHost: 'http://localhost:11434', ollamaModel: 'llama3.2'
  });
  assert.equal(memory.aiSettings.connectionVerification['local:ollama'].status, 'pending');
  await context.testPersistedAiConnectionV9547({
    provider: 'ollama', mode: 'local', model: 'llama3.2', credentialFingerprint: localRoute.credentialFingerprint
  });
  assert.equal(memory.aiSettings.connectionVerification['local:ollama'].status, 'verified');

  // Saving an unrelated cloud route must not inherit Local Ollama verification.
  await context.persistAiConnectionV9547({
    aiRunMode: 'cloud', cloudProvider: 'deepseek', aiProvider: 'deepseek',
    aiModel: 'deepseek-chat', deepseekModel: 'deepseek-chat', deepseekKey: 'sk-deepseek-test-key'
  });
  const cloudVerification = memory.aiSettings.connectionVerification['cloud:deepseek'];
  assert.equal(cloudVerification.status, 'pending');
  assert.equal(cloudVerification.source, 'connection_saved');
  assert.equal(memory.aiSettings.connectionVerification['local:ollama'].status, 'verified');
  assert.equal(context.integrationMemoryPrimaryV67(memory.aiSettings).state, 'Awaiting confirmation');

  // A successful strict Final AI Client Review can confirm only the exact
  // primary route it actually used.
  await context.recordFinalReviewConnectionVerificationV9548(memory.aiSettings, {
    providerUsed: 'deepseek', modelUsed: 'deepseek-chat', fallbackUsed: false
  });
  assert.equal(memory.aiSettings.connectionVerification['cloud:deepseek'].status, 'verified');
  assert.equal(memory.aiSettings.connectionVerification['cloud:deepseek'].source, 'final_ai_client_review');
  assert.equal(context.integrationMemoryPrimaryV67(memory.aiSettings).state, 'Verified');

  // A model change becomes pending again, even when the provider was verified.
  await context.persistAiConnectionV9547({
    aiRunMode: 'cloud', cloudProvider: 'deepseek', aiProvider: 'deepseek',
    aiModel: 'deepseek-reasoner', deepseekModel: 'deepseek-reasoner', deepseekKey: ''
  });
  assert.equal(memory.aiSettings.connectionVerification['cloud:deepseek'].status, 'pending');
  assert.equal(memory.aiSettings.connectionVerification['cloud:deepseek'].model, 'deepseek-reasoner');
  assert.equal(context.integrationMemoryPrimaryV67(memory.aiSettings).state, 'Awaiting confirmation');

  console.log('AI connection verification-state behavior checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
