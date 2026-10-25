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
const alarmsCreated = [];
const state = {
  results: [
    { _mapsKey: 'lead-1', name: 'One', scanMeta: { capturedAt: 1 }, geoAudit: { score: 50 }, clientVisibilityReview: { coreAiRevision: 'r1' } },
    { _mapsKey: 'lead-2', name: 'Two', scanMeta: { capturedAt: 2 }, geoAudit: { score: 60 }, clientVisibilityReview: { coreAiRevision: 'r2' } }
  ]
};
let jobs = [];
let mutationTail = Promise.resolve();
let providerCalls = 0;
let concurrentProviderCalls = 0;
let maxConcurrentProviderCalls = 0;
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
    async create(name, info) { alarmsCreated.push({ name, info }); },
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
  saveState: async (patch) => Object.assign(state, patch),
  getLeadRegistryV69: async () => ({}),
  allClientReviewLeadsV80: async () => [],
  getSavedAiSettings: async () => settings,
  aiConnectionProfileV82: (value) => ({ configured: Boolean(value.provider), provider: value.provider, model: value.model, reason: '' }),
  clientReviewLeadIdV80: (item) => String(item._mapsKey),
  coreAiReviewRevisionV82: (item) => String(item.clientVisibilityReview.coreAiRevision),
  isAiClientReviewJobV82: (job) => job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai'),
  clientReviewSnapshotV80: (item) => item,
  coreReadingsReadyV81: (item) => Boolean(item?.geoAudit?.score),
  persistLockedFinalReviewEvidenceV9563: async (item) => ({ item, bundle: { id: `bundle:${item._mapsKey}`, sourceRevision: item.clientVisibilityReview.coreAiRevision, payloadSha256: `hash:${item._mapsKey}` } }),
  getAiJobs: async () => jobs,
  withAiJobMutationV60: async (mutator) => {
    const run = async () => { const result = await mutator(jobs); jobs = result.jobs; return result.value; };
    const task = mutationTail.then(run, run);
    mutationTail = task.catch(() => {});
    return task;
  },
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
    concurrentProviderCalls += 1;
    maxConcurrentProviderCalls = Math.max(maxConcurrentProviderCalls, concurrentProviderCalls);
    await new Promise((resolve) => setTimeout(resolve, 8));
    concurrentProviderCalls -= 1;
    execution.providerUsed = ai.provider;
    execution.modelUsed = ai.model;
    return { review: { headline: `${item.name} review`, executiveSummary: 'Evidence-led.' }, packet: { lead: item._mapsKey } };
  },
  friendlyAiFailureV60: (error) => String(error.message || error),
  recordFinalReviewConnectionVerificationV9548: async () => {},
};
vm.createContext(context);
vm.runInContext(layer, context, { filename: 'direct-final-ai-execution-v9597.js' });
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
  const response = await invoke({ type: 'start-all-final-ai-reviews-v9597' });
  assert.equal(response.ok, true);
  assert.equal(response.queued, 2, 'Review all must accept every eligible current-log lead');
  assert.equal(providerCalls, 1, 'the first queued lead must invoke the configured AI route inside the active message event');
  assert.ok(alarmsCreated.some((alarm) => alarm.name === 'mapsSeoDirectFinalReviewWakeV9598'), 'remaining direct reviews must receive a persisted MV3 wake alarm');
  for (const listener of alarmListeners) listener({ name: 'mapsSeoDirectFinalReviewWakeV9598' });
  for (let i = 0; i < 40 && providerCalls < 2; i += 1) { await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 1)); }
  for (let i = 0; i < 20 && jobs.some((job) => job.status === 'direct-ready-v9597' || job.status === 'running'); i += 1) { await Promise.resolve(); await new Promise((resolve) => setTimeout(resolve, 1)); }
  assert.equal(providerCalls, 2, 'the persisted alarm must invoke the next queued lead');
  assert.equal(maxConcurrentProviderCalls, 1, 'Review all must never overlap provider requests');
  assert.equal(jobs.filter((job) => job.status === 'complete').length, 2, 'both direct jobs must reach complete');
  assert.equal(state.results.filter((item) => item.clientVisibilityReview.aiFinalReview?.status === 'complete').length, 2, 'every lead must receive a completed Final AI Review state');

  // Two simultaneous Continue commands used to pass the in-memory guard while
  // both callers were awaiting storage/settings. A synchronous claim must let
  // exactly one of them enter the provider route.
  state.results[0].clientVisibilityReview.coreAiRevision = 'r1-concurrent';
  state.results[1].clientVisibilityReview.coreAiRevision = 'r2-concurrent';
  delete state.results[0].clientVisibilityReview.aiFinalReview;
  delete state.results[1].clientVisibilityReview.aiFinalReview;
  const beforeConcurrent = providerCalls;
  const concurrent = await Promise.all([
    invoke({ type: 'start-selected-final-ai-review-v9601', leadId: 'lead-1', sourceItems: state.results }),
    invoke({ type: 'start-selected-final-ai-review-v9601', leadId: 'lead-2', sourceItems: state.results })
  ]);
  assert.equal(providerCalls - beforeConcurrent, 1, 'simultaneous Continue clicks must result in one provider request');
  assert.equal(maxConcurrentProviderCalls, 1, 'the single-flight claim must keep provider concurrency at one');
  assert.equal(concurrent.filter((response) => Number(response.started || 0) === 1).length, 1, 'only one Continue response may report a started review');

  // Global Continue on the completed business advances deterministically to
  // the other unfinished business; a row-level call without the flag does not.
  const currentJobs = jobs.filter((job) => ['r1-concurrent', 'r2-concurrent'].includes(String(job?.sourceRevision || '')));
  const completed = currentJobs.find((job) => job.status === 'complete');
  const waiting = currentJobs.find((job) => job.status === 'direct-ready-v9597');
  assert.ok(completed && waiting, 'one concurrent candidate must complete while the other remains waiting');
  const beforeAdvance = providerCalls;
  const advanced = await invoke({ type: 'start-selected-final-ai-review-v9601', leadId: completed.leadId, sourceItems: state.results, advanceIfComplete: true });
  assert.equal(advanced.started, 1, 'global Continue must advance to the next unfinished business');
  assert.equal(advanced.leadId, waiting.leadId, 'Continue must use deterministic saved-list order for the next unfinished business');
  assert.equal(providerCalls - beforeAdvance, 1, 'advancing Continue must release exactly one provider call');

  const beforeExactCompleted = providerCalls;
  const exactCompleted = await invoke({ type: 'start-selected-final-ai-review-v9601', leadId: completed.leadId, sourceItems: state.results });
  assert.equal(exactCompleted.alreadyComplete, true, 'row-level Continue must retain exact-selection semantics');
  assert.equal(providerCalls, beforeExactCompleted, 'an exact completed row must never create a duplicate provider request');
  console.log('direct-final-ai-execution-v9598 MV3 serial behavior passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
