const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');
const { TextEncoder } = require('util');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const memory = {};
const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const local = {
  async get(keys) {
    if (keys === null || keys === undefined) return clone(memory);
    const list = Array.isArray(keys) ? keys : [keys];
    const output = {};
    list.forEach((key) => { if (Object.prototype.hasOwnProperty.call(memory, key)) output[key] = clone(memory[key]); });
    return output;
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
  structuredClone: clone, navigator: { onLine: true },
  setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  fetch: async () => ({ ok: true, async json() { return {}; }, async text() { return ''; } })
};
context.globalThis = context;
context.importScripts = (...files) => files.forEach((file) => {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
});
vm.createContext(context);
vm.runInContext(source, context, { filename: 'background.js' });

(async () => {
  const fixture = {
    name: 'Fixture Restaurant',
    mapsUrl: 'https://maps.google.com/?cid=fixture',
    address: 'Fixture Street 1',
    scanMeta: { capturedAt: 1710000000000, sources: [{ kind: 'maps', url: 'https://maps.google.com' }] },
    seoAudit: { score: 70, url: 'https://fixture.example' },
    geoAudit: { score: 65, research: { completedAt: 1710000000000 }, measurement: { adapters: {} } },
    localSeoAudit: { research: { status: 'complete' } },
    pageSpeed: { mobileScore: 80 }
  };

  const firstSnapshot = context.clientReviewSnapshotV80(fixture);
  const locked = await context.lockFinalReviewEvidenceForItemV9563(firstSnapshot);
  assert.equal(locked.bundle.status, 'locked', 'fixture must create a locked evidence bundle');

  // This is the production regression: v8.2 used to rebuild the review and
  // drop the persisted lock before the gate could rehydrate it.
  const rehydrated = context.clientReviewSnapshotV80(locked.item);
  assert.equal(rehydrated.clientVisibilityReview.evidenceBundle?.id, locked.bundle.id, 'rehydration must retain the exact locked evidence bundle');
  assert.equal(rehydrated.clientVisibilityReview.evidenceBundle?.payloadSha256, locked.bundle.payloadSha256, 'rehydration must retain the locked evidence fingerprint');

  await context.saveState({ results: [locked.item] });
  const persisted = memory.scanState?.results?.[0];
  assert.equal(persisted?.clientVisibilityReview?.evidenceBundle?.id, locked.bundle.id, 'state persistence must not discard a valid locked bundle');

  const job = context.withLockedEvidenceOnFinalReviewJobV9565(
    context.buildAiClientReviewJobV82(rehydrated, { aiProvider: 'ollama', aiRunMode: 'local', aiModel: 'fixture', ollamaModel: 'fixture', ollamaHost: 'http://localhost:11434' }),
    { item: rehydrated, bundle: rehydrated.clientVisibilityReview.evidenceBundle }
  );
  const gate = context.gateForFinalReviewJobV9563(job, [job]);
  assert.equal(gate.allowed, true, `matching persisted evidence should pass the gate: ${gate.message}`);

  const changedRevision = context.clientReviewSnapshotV80({ ...rehydrated, geoAudit: { ...rehydrated.geoAudit, score: 66 } });
  assert.equal(changedRevision.clientVisibilityReview.evidenceBundle, undefined, 'a changed core revision must invalidate the prior locked bundle');
  console.log('Final AI Review evidence-lock persistence regression checks passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
