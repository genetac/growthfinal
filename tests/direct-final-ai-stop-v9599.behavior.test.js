const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const marker = '// v9.5.9.8 — MV3-safe direct serial Final AI execution';
const start = source.lastIndexOf(marker);
assert.ok(start >= 0, 'direct Final AI execution layer must be present');
const end = source.indexOf('// v0.47 — Mobile Prospecting & Outreach runtime', start);
assert.ok(end > start, 'direct Final AI execution layer boundary must be present');
const layer = source.slice(start, end);

const storage = new Map();
const listeners = [];
const alarmListeners = [];
const state = {
  results: [
    { _mapsKey: 'lead-1', name: 'One', scanMeta: { capturedAt: 1 }, geoAudit: { score: 50 }, clientVisibilityReview: { coreAiRevision: 'r1' } },
    { _mapsKey: 'lead-2', name: 'Two', scanMeta: { capturedAt: 2 }, geoAudit: { score: 60 }, clientVisibilityReview: { coreAiRevision: 'r2' } }
  ]
};
let jobs = [];
let providerCalls = 0;
let releaseProvider;
const chrome = {
  storage: {
    local: {
      async get(key) {
        if (typeof key === 'string') return { [key]: storage.get(key) };
        const out = {};
        for (const name of Array.isArray(key) ? key : Object.keys(key || {})) out[name] = storage.get(name);
        return out;
      },
      async set(values) { Object.entries(values).forEach(([key, value]) => storage.set(key, value)); }
    },
    onChanged: { addListener() {} }
  },
  alarms: {
    async create() {},
    async clear() { return true; },
    onAlarm: { addListener(fn) { alarmListeners.push(fn); } }
  },
  runtime: { onMessage: { addListener(fn) { listeners.push(fn); } } }
};
const settings = { provider: 'ollama', model: 'llama3', baseUrl: 'http://localhost:11434' };
const context = {
  chrome,
  console,
  Date,
  JSON,
  String,
  Number,
  Boolean,
  Array,
  Object,
  Promise,
  setTimeout(fn, delay) { if (delay === 0) Promise.resolve().then(fn); return 1; },
  clearTimeout() {},
  getState: async () => state,
  getSavedAiSettings: async () => settings,
  aiConnectionProfileV82: (value) => ({ configured: Boolean(value.provider), provider: value.provider, model: value.model, reason: '' }),
  clientReviewLeadIdV80: (item) => String(item._mapsKey),
  coreAiReviewRevisionV82: (item) => String(item.clientVisibilityReview.coreAiRevision),
  isAiClientReviewJobV82: (job) => job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai'),
  clientReviewSnapshotV80: (item) => item,
  coreReadingsReadyV81: (item) => Boolean(item?.geoAudit?.score),
  persistLockedFinalReviewEvidenceV9563: async (item) => ({ item, bundle: { id: `bundle:${item._mapsKey}`, sourceRevision: item.clientVisibilityReview.coreAiRevision, payloadSha256: `hash:${item._mapsKey}` } }),
  getAiJobs: async () => jobs,
  withAiJobMutationV60: async (mutator) => { const result = await mutator(jobs); jobs = result.jobs; return result.value; },
  buildAiClientReviewJobV82: (item, ai, prior = null) => ({ ...(prior || {}), id: `ai-client-review:${item._mapsKey}:${item.clientVisibilityReview.coreAiRevision}`, type: 'client-review-ai', jobType: 'client-review-ai', leadId: item._mapsKey, businessName: item.name, sourceRevision: item.clientVisibilityReview.coreAiRevision, sourceItem: item, provider: ai.provider, model: ai.model, createdAt: 1, runHistory: [] }),
  applyAiFinalReviewToLeadV82: async (leadId, revision, patch) => {
    const item = state.results.find((entry) => entry._mapsKey === leadId);
    item.clientVisibilityReview.aiFinalReview = { ...(item.clientVisibilityReview.aiFinalReview || {}), ...patch, sourceRevision: revision };
    return item;
  },
  updateAiJob: async (jobId, patch) => { jobs = jobs.map((job) => job.id === jobId ? { ...job, ...patch } : job); return jobs.find((job) => job.id === jobId); },
  generationTimeoutMsV60: () => 5000,
  generateAiFinalClientReviewV82: async (item, ai, execution) => {
    providerCalls += 1;
    execution.providerUsed = ai.provider;
    execution.modelUsed = ai.model;
    await new Promise((resolve) => { releaseProvider = resolve; });
    return { review: { headline: `${item.name} review`, executiveSummary: 'Evidence-led.' }, packet: { lead: item._mapsKey } };
  },
  friendlyAiFailureV60: (error) => String(error.message || error),
  recordFinalReviewConnectionVerificationV9548: async () => {}
};
vm.createContext(context);
vm.runInContext(layer, context, { filename: 'direct-final-ai-stop-v9599.js' });
assert.ok(listeners.length > 0, 'direct message handler must register');

function invoke(message) {
  return new Promise((resolve, reject) => {
    let claimed = 0;
    const respond = (value) => resolve(value);
    for (const listener of listeners) {
      const returned = listener(message, {}, respond);
      if (returned === true) claimed += 1;
    }
    try {
      assert.equal(claimed, 1, 'exactly one message handler must keep the response channel open');
    } catch (error) { reject(error); }
  });
}

(async () => {
  const starting = invoke({ type: 'start-all-final-ai-reviews-v9598' });
  for (let i = 0; i < 50 && providerCalls < 1; i += 1) await new Promise((resolve) => setTimeout(resolve, 2));
  assert.equal(providerCalls, 1, 'the first queued review must be running before stop all');

  const stopped = await invoke({ type: 'stop-all-direct-final-ai-reviews-v9598', reason: 'Test stop all' });
  assert.equal(stopped.ok, true);
  assert.equal(stopped.cancelled, 2, 'Stop all must cancel both the running review and its queued successor');
  assert.equal(stopped.state.activeCount, 0, 'no direct work may remain active after Stop all');

  releaseProvider();
  const started = await starting;
  assert.equal(started.ok, true, 'the initial start message must settle cleanly after a stop');
  assert.equal(jobs.filter((job) => job.status === 'complete').length, 0, 'a stopped running provider result must not be stored as complete');
  assert.equal(jobs.filter((job) => job.status === 'cancelled').length, 2, 'all direct jobs must remain cancelled');
  assert.deepEqual(state.results.map((item) => item.clientVisibilityReview.aiFinalReview?.status), ['cancelled', 'cancelled'], 'every stopped lead must show cancelled Final AI state');
  console.log('direct-final-ai-stop-v9599 behavior: passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
