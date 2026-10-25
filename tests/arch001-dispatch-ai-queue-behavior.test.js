const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// ARCH-001 Phase B (ledger F-16, family 4 of 5) — behavioral contract of the
// dispatchAiQueue family, recorded on the PRE-REFACTOR baseline. Loads the
// REAL background.js in a vm slice with a fake chrome.storage and asserts on
// persisted job records, launch decisions, sequence discipline and canonical
// events — never on source text.
//
// Harness notes:
// - `context.dispatchAiQueue` is the effective chain head after load (V9563).
// - `executeAiJob` is replaced on the context with a recording spy — the
//   launchers resolve it at call time, so every launch decision is observed
//   without executing the (family-3) execution chain.
// - `aiDispatching` is a lexical `let`; the in-memory hook line exports a
//   live getter for the single-flight case.
// - Final-review sequence / reconcile / canonical-event helpers are
//   file-scope bindings, replaced on the context after load.

const root = path.resolve(__dirname, '..');
const hostSetTimeout = setTimeout;

function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

function makeLeadItem(id) {
  return {
    _mapsKey: id, name: `Lead ${id}`, address: `${id} Street`,
    mapsUrl: `https://maps.google.com/?q=${id}`,
    scanMeta: { capturedAt: 1710000000000, sources: [{ url: 'https://example.com' }] },
    pageSpeed: { error: 'not measured' }
  };
}

function baseJob(overrides = {}) {
  const now = Date.now();
  return {
    id: overrides.id || 'job-1', type: 'schema', leadId: 'k1',
    businessName: 'Lead k1', status: 'queued', createdAt: now, queuedAt: now, updatedAt: now,
    nextRunAt: now - 1000, startedAt: null, completedAt: null, durationMs: null,
    provider: 'deterministic', model: 'evidence-template',
    attemptCount: 0, retryCount: 0, runHistory: [], attempts: [], fallbackUsed: false,
    result: null, error: null, lastError: null, heartbeatAt: null, timeoutAt: null,
    sourceItem: makeLeadItem('k1'), aiConfig: {}, auto: false, batchId: null, dependsOn: null,
    ...overrides
  };
}

function bootstrap({ storageSeed = {}, settings = {}, sequence = { paused: false } } = {}) {
  const data = { scanState: { results: [], status: 'idle' }, aiSettings: {}, aiJobs: [], ...storageSeed };
  const writes = [];
  const chrome = {
    runtime: {
      lastError: null,
      getURL: (p) => `chrome-extension://test/${p}`,
      getManifest: () => ({ version: '9.67.1.0' }),
      onMessage: { addListener() {} },
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} }
    },
    storage: {
      local: {
        async get(keys) {
          const keysArr = keys == null ? Object.keys(data) : [].concat(keys);
          return Object.fromEntries(keysArr.map((k) => [k, clone(data[k])]));
        },
        async set(patch) {
          writes.push(clone(patch));
          for (const [key, value] of Object.entries(patch || {})) data[key] = clone(value);
        },
        async remove(keys) { for (const key of [].concat(keys)) delete data[key]; }
      },
      onChanged: { addListener() {} }
    },
    tabs: { query: async () => [], create: async () => ({ id: 1 }), get: async () => null, update: async () => ({}), remove: async () => {}, onRemoved: { addListener() {} }, onUpdated: { addListener() {} }, onActivated: { addListener() {} } },
    windows: { onRemoved: { addListener() {} }, onFocusChanged: { addListener() {} } },
    sidePanel: { setOptions: async () => {} },
    scripting: { executeScript: async () => [] },
    alarms: { create() {}, clear: async () => true, onAlarm: { addListener() {} } },
    notifications: { create: async () => {}, onClicked: { addListener() {} } }
  };
  const consoleWarnCalls = [];
  const context = {
    chrome,
    crypto: require('node:crypto').webcrypto,
    console: { log() {}, warn(...a) { consoleWarnCalls.push(a.map(String).join(' ')); }, error() {} },
    // Timers over 20ms are startup/migration/retry timers (e.g. the 380ms
    // final-review contract migration + dispatch at load) — out of the
    // dispatch contract; skipped so every case is deterministic. Launch
    // timers (setTimeout(…, 0)) still fire, capped at 10ms.
    setTimeout: (fn, delay, ...args) => { const d = Number(delay) || 0; if (d > 20) return 0; const t = hostSetTimeout(fn, Math.min(d, 10), ...args); t.unref?.(); return t; },
    clearTimeout,
    setInterval: () => 0,
    clearInterval,
    TextEncoder, TextDecoder, URL, AbortController,
    fetch: async () => ({ ok: false, status: 500, text: async () => 'provider not available in test', json: async () => ({}) }),
    structuredClone: global.structuredClone,
    atob: global.atob,
    btoa: global.btoa,
    self: null,
    importScripts: (...files) => {
      for (const rel of files) {
        const file = path.join(root, rel);
        if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: rel });
      }
    }
  };
  context.self = context;
  vm.createContext(context);
  const source = fs.readFileSync(path.join(root, 'background.js'), 'utf8')
    + '\n;globalThis.__dispatchTestHooksV0 = { get busy() { return aiDispatching; } };';
  vm.runInContext(source, context, { filename: 'background.js' });
  assert.equal(typeof context.dispatchAiQueue, 'function', 'dispatchAiQueue must be exposed by background.js');

  const spies = {
    launched: [], events: [], sequenceSaved: [], reconciles: [],
    runHistoryStarted: 0
  };
  context.executeAiJob = async (jobId) => { spies.launched.push(String(jobId)); return 'executed'; };
  context.getSavedAiSettings = async () => clone(settings);
  context.getFinalReviewSequenceV9555 = async () => { if (bootstrap.holdSequence) await bootstrap.holdSequence.promise; return clone(sequence); };
  context.saveFinalReviewSequenceV9555 = async (patch) => { spies.sequenceSaved.push(clone(patch)); return patch; };
  context.reconcileQueuedFinalReviewContractsV9563 = async () => { spies.reconciles.push(true); return null; };
  context.recordCanonicalFinalReviewEventV9563 = async (eventType, payload) => {
    spies.events.push({ eventType: String(eventType), leadId: payload?.leadId, jobId: payload?.jobId });
    return null;
  };

  return {
    data, writes, consoleWarnCalls, spies, context, hooks: context.__dispatchTestHooksV0,
    jobs: () => clone(data.aiJobs),
    job: (id) => clone((data.aiJobs || []).find((j) => j.id === id)),
    // dispatch + settle: launches run inside setTimeout(…, 0) which the
    // harness caps at 10ms; a 25ms host-timer wait lets them fire so launch
    // assertions are deterministic.
    dispatch: async () => {
      const result = await context.dispatchAiQueue();
      await new Promise((res) => hostSetTimeout(res, 25));
      return result;
    }
  };
}

(async () => {
  // ── A. Empty queue: head resolves, nothing written, nothing launched ──
  {
    const t = bootstrap();
    await t.dispatch();
    assert.equal(t.jobs().length, 0, 'no jobs written');
    assert.equal(t.spies.launched.length, 0, 'nothing launched');
    assert.equal(t.spies.reconciles.length, 1, 'V9563 reconcile pre-step ran');
  }

  // ── B. Queued job with due nextRunAt: selected, marked running, launched ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    await t.dispatch();
    const job = t.job('job-1');
    assert.equal(job.status, 'running', 'V60 selection marks the job running');
    assert.equal(job.attemptCount, 1, 'attemptCount incremented at dispatch time');
    assert.equal(job.heartbeatAt != null, true, 'heartbeatAt set at dispatch time');
    assert.equal(job.timeoutAt > Date.now() - 60000, true, 'timeoutAt scheduled');
    assert.ok((job.runHistory || []).some((h) => h.outcome === 'started' && h.attempt === 1), 'runHistory started outcome');
    assert.deepEqual(t.spies.launched, ['job-1'], 'executeAiJob launched exactly for the selected job');
  }

  // ── C. nextRunAt in the future (retry backoff): not selected ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ nextRunAt: Date.now() + 600000 })] } });
    await t.dispatch();
    assert.equal(t.job('job-1').status, 'queued', 'future nextRunAt job stays queued');
    assert.equal(t.spies.launched.length, 0, 'nothing launched for backoff job');
  }

  // ── D. Concurrency slots: two running jobs leave no slot at concurrency 2 ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'r1', status: 'running' }),
      baseJob({ id: 'r2', status: 'running' }),
      baseJob({ id: 'q1' })
    ] } });
    await t.dispatch();
    assert.equal(t.job('q1').status, 'queued', 'no slot -> no selection');
    assert.equal(t.spies.launched.length, 0, 'nothing launched when slots are exhausted');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'r1', status: 'running' }),
      baseJob({ id: 'q1' }),
      baseJob({ id: 'q2', queuedAt: Date.now() + 5 })
    ] } });
    await t.dispatch();
    assert.equal(t.spies.launched.length, 1, 'one free slot launches exactly one job');
    assert.deepEqual(t.spies.launched, ['q1'], 'earliest queuedAt wins the slot');
  }

  // ── E. V82 dependency gate: unmet dependsOn blocks selection ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'dep', status: 'queued' }),
      baseJob({ id: 'waiter', dependsOn: ['dep'] })
    ] } });
    await t.dispatch();
    assert.equal(t.spies.launched.includes('waiter'), false, 'unmet dependency not launched');
    assert.equal(t.spies.launched.includes('dep'), true, 'independent dependency job launched');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'dep', status: 'complete' }),
      baseJob({ id: 'waiter', dependsOn: ['dep'] })
    ] } });
    await t.dispatch();
    assert.deepEqual(t.spies.launched, ['waiter'], 'met dependency launches');
  }

  // ── F. V9555 discipline: at most ONE final review per dispatch ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'f1', type: 'client-review-ai' }),
      baseJob({ id: 'f2', type: 'client-review-ai', queuedAt: Date.now() + 5 }),
      baseJob({ id: 's1' })
    ] } });
    await t.dispatch();
    assert.deepEqual(t.spies.launched, ['f1', 's1'], 'first final review + independent job launched; second final review held');
    assert.equal(t.job('f2').status, 'queued', 'second final review stays queued');
  }

  // ── G. V9555 discipline: paused sequence holds final reviews ──
  {
    const t = bootstrap({ sequence: { paused: true, currentJobId: 'x' }, storageSeed: { aiJobs: [
      baseJob({ id: 'f1', type: 'client-review-ai' }),
      baseJob({ id: 's1' })
    ] } });
    await t.dispatch();
    assert.deepEqual(t.spies.launched, ['s1'], 'paused sequence skips the final review but runs other jobs');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'fr', type: 'client-review-ai', status: 'running' }),
      baseJob({ id: 'f2', type: 'client-review-ai' }),
      baseJob({ id: 's1' })
    ] } });
    await t.dispatch();
    assert.equal(t.spies.launched.includes('f2'), false, 'a running final review blocks queued ones');
    assert.equal(t.spies.launched.includes('s1'), true, 'other jobs unaffected by the running final review');
  }

  // ── H. V9555 sequence save when a final review starts ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ id: 'f1', type: 'client-review-ai' })] } });
    await t.dispatch();
    assert.equal(t.spies.sequenceSaved.length, 1, 'sequence state saved once');
    assert.equal(t.spies.sequenceSaved[0].paused, false, 'saved with paused:false');
    assert.equal(t.spies.sequenceSaved[0].currentJobId, 'f1', 'saved with the running final review id');
    assert.equal(t.spies.sequenceSaved[0].reason, 'One Final AI Review is running; the next review requires explicit Continue.', 'exact baseline reason preserved');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    await t.dispatch();
    assert.equal(t.spies.sequenceSaved.length, 0, 'no sequence save for non-final dispatches');
  }

  // ── I. V9563 canonical event: queued→running transition recorded ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ id: 'f1', type: 'client-review-ai' })] } });
    await t.dispatch();
    assert.equal(t.spies.events.length, 1, 'one canonical event for the transition');
    assert.equal(String(t.spies.events[0].eventType), 'final_review.started', 'FINAL_REVIEW_STARTED event type');
    assert.equal(t.spies.events[0].jobId, 'f1', 'event carries the job id');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [
      baseJob({ id: 'fr', type: 'client-review-ai', status: 'running' }),
      baseJob({ id: 's1' })
    ] } });
    await t.dispatch();
    assert.equal(t.spies.events.length, 0, 'no event when the prior status was already running');
  }

  // ── J. Single-flight: re-entrant dispatch while in flight returns early ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    bootstrap.holdSequence = createDeferred();
    const first = t.context.dispatchAiQueue(); // in flight, held inside V9555's sequence read
    await new Promise((res) => hostSetTimeout(res, 15)); // let the chain reach the guard
    assert.equal(t.hooks.busy, true, 'aiDispatching set while the first dispatch is in flight');
    await t.dispatch(); // re-entrant call must return early via the guard
    bootstrap.holdSequence.resolve();
    await first;
    await new Promise((res) => hostSetTimeout(res, 15));
    assert.equal(t.hooks.busy, false, 'guard released after the dispatch settles');
    assert.deepEqual(t.spies.launched, ['job-1'], 'exactly one launch despite the re-entrant call');
    bootstrap.holdSequence = undefined;
  }

  console.log('arch001-dispatch-ai-queue-behavior: passed (A–J)');
})().catch((error) => {
  console.error('arch001-dispatch-ai-queue-behavior: FAILED');
  console.error(error);
  process.exit(1);
});
