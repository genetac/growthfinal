const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// ARCH-001 Phase B (ledger F-16, family 3 of 5) — behavioral contract of the
// executeAiJob family, recorded on the PRE-REFACTOR baseline. Loads the REAL
// background.js in a vm slice with a fake chrome.storage and asserts on
// persisted job records, routing decisions, side-effect scheduling and error
// semantics — never on source text.
//
// Harness notes:
// - `context.executeAiJob` is the effective chain head after load (V9591 on
//   the baseline). All 4 production call sites fire-and-forget through the
//   same name; tests await the head directly for determinism.
// - Generators and side-effect helpers are file-scope bindings resolved at
//   CALL time, so replacing them on the context after load intercepts them.
//   `generateAiImplementationBriefV9586` is IIFE-scope and NOT spyable — its
//   case drives the real generator through a stubbed file-scope `callAI`.
// - `dispatchAiQueue` is spied to keep queue re-dispatch observable without
//   cascading real queue scans.
// - Timers are capped at 10ms and never re-enter job execution; the retry
//   path's delayed dispatch lands on the dispatchAiQueue spy.

const root = path.resolve(__dirname, '..');
const hostSetTimeout = setTimeout;

function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

function makeLeadItem(id) {
  return {
    _mapsKey: id,
    name: `Lead ${id}`,
    address: `${id} Street`,
    mapsUrl: `https://maps.google.com/?q=${id}`,
    scanMeta: { capturedAt: 1710000000000, sources: [{ url: 'https://example.com' }] },
    pageSpeed: { error: 'not measured' }
  };
}

function baseJob(overrides = {}) {
  const now = Date.now();
  return {
    id: overrides.id || 'job-1', type: 'schema', jobType: undefined, leadId: 'k1',
    businessName: 'Lead k1', status: 'running', createdAt: now, queuedAt: now, updatedAt: now,
    startedAt: now, completedAt: null, durationMs: null, provider: 'deterministic', model: 'evidence-template',
    attemptCount: 1, retryCount: 0, runHistory: [], attempts: [], fallbackUsed: false,
    result: null, error: null, lastError: null, heartbeatAt: null, timeoutAt: null, nextRunAt: now,
    sourceItem: makeLeadItem('k1'), aiConfig: {}, auto: false, batchId: null, cancelledAt: null,
    ...overrides
  };
}

function bootstrap({ storageSeed = {} } = {}) {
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
    setTimeout: (fn, delay, ...args) => { const t = hostSetTimeout(fn, Math.min(Number(delay) || 0, 10), ...args); t.unref?.(); return t; },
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
    + '\n;globalThis.__executeAiJobTestHooksV0 = { controllers: aiJobControllersV60 };';
  vm.runInContext(source, context, { filename: 'background.js' });
  assert.equal(typeof context.executeAiJob, 'function', 'executeAiJob must be exposed by background.js');

  const spies = {
    generateSchema: [], generateLeadBrief: [], generatePitchDeck: [],
    generateFinalReview: [], generateGeo: [],
    applyFinalReview: [], pauseSequence: [], applyGeo: [],
    verifyConnection: [], browserOnline: [], audits: [], usage: [],
    batchState: [], batchSave: [], batchAdvance: [],
    automationCfg: [], enqueueBatch: [], dispatch: [], callAI: [],
    phaseA2FlagDuringFinalReview: null
  };

  context.generateSchema = async (item) => {
    spies.generateSchema.push({ item: clone(item) });
    return { schema: '<script type="application/ld+json">{}</script>', meta: { engine: 'spy' } };
  };
  context.generateLeadBrief = async () => { spies.generateLeadBrief.push(true); return { html: '<p>brief</p>', meta: { engine: 'spy' } }; };
  context.generatePitchDeck = async () => { spies.generatePitchDeck.push(true); return { html: '<p>deck</p>', meta: { engine: 'spy' } }; };
  context.generateAiFinalClientReviewV82 = async (item) => {
    spies.generateFinalReview.push({ item: clone(item) });
    spies.phaseA2FlagDuringFinalReview = context.__phaseA2FinalReviewExecution === true;
    return { review: { verdict: 'pass', notes: ['ok'] }, packet: { locked: true } };
  };
  context.generateAiGeoOptimizationV83 = async () => { spies.generateGeo.push(true); return { plan: { steps: ['s1'] }, packet: { p: 1 } }; };
  context.callAI = async (...a) => {
    spies.callAI.push(a.length);
    return JSON.stringify({ headline: 'H', summary: 'S', changes: [{ id: 'c1', priority: 'High', title: 'T', targetUrl: 'https://example.com', scope: 'header', currentEvidence: 'observed on live site', instruction: 'inspect existing component', acceptanceCriteria: 'a', validation: 'v', requiresLiveInspection: true, automationSafety: 'inspect-first', dependencies: [] }], guardrails: ['g'], evidenceBoundary: 'e' });
  };
  context.applyAiFinalReviewToLeadV82 = async (...a) => { spies.applyFinalReview.push(clone(a)); return null; };
  context.pauseFinalReviewSequenceV9555 = async (...a) => { spies.pauseSequence.push(clone(a)); return null; };
  context.applyAiGeoOptimizationToLeadV83 = async (...a) => { spies.applyGeo.push(clone(a)); return null; };
  context.recordFinalReviewConnectionVerificationV9548 = async () => { spies.verifyConnection.push(true); return null; };
  context.phaseA2BrowserOnlineV9564 = () => { spies.browserOnline.push(true); return bootstrap.browserOnline !== false; };
  context.phaseA2SafeAuditV9564 = async (action) => { spies.audits.push(action); return null; };
  context.recordPhaseA2AiUsageV9564 = async () => { spies.usage.push(true); return null; };
  context.getFinalReviewBatchStateV9591 = async () => { spies.batchState.push(true); return bootstrap.batchState || { active: false, jobIds: [] }; };
  context.saveFinalReviewBatchStateV9591 = async (state) => { spies.batchSave.push(clone(state)); return state; };
  context.advanceFinalReviewBatchV9591 = async (reason) => { spies.batchAdvance.push(reason); return null; };
  context.getAiAutomationV61 = async () => { spies.automationCfg.push(true); if (bootstrap.automationThrows) throw new Error('automation config unavailable'); return bootstrap.automation || { jobTypes: [] }; };
  context.getSavedAiSettings = async () => ({});
  context.enqueueAiBatch = async (input) => { spies.enqueueBatch.push(clone(input)); return null; };
  context.dispatchAiQueue = async () => { spies.dispatch.push(true); return null; };

  return {
    data, writes, consoleWarnCalls, spies, context, hooks: context.__executeAiJobTestHooksV0,
    jobs: () => clone(data.aiJobs),
    job: (id) => clone((data.aiJobs || []).find((j) => j.id === id)),
    run: (id) => context.executeAiJob(id)
  };
}

(async () => {
  // ── A. Missing job: head resolves, nothing is written ──
  {
    const t = bootstrap();
    const result = await t.run('nope');
    assert.equal(result, undefined, 'missing job returns undefined');
    assert.equal(t.jobs().length, 0, 'no job records written');
    assert.equal(t.spies.dispatch.length, 0, 'no queue re-dispatch for a missing job');
  }

  // ── B. Not-running job: early return before any generation ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ status: 'queued' })] } });
    const result = await t.run('job-1');
    assert.equal(result, undefined, 'non-running job returns undefined');
    assert.equal(t.spies.generateSchema.length, 0, 'no generation for non-running job');
    assert.equal(t.job('job-1').status, 'queued', 'status untouched');
  }

  // ── C. Plain schema job routes V9591→V9586→V9564→V83→V82 gates down to V60 ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    await t.run('job-1');
    assert.equal(t.spies.generateSchema.length, 1, 'V60 path executed exactly once');
    assert.equal(t.spies.generateFinalReview.length, 0, 'V82 gate did not claim a schema job');
    assert.equal(t.spies.generateGeo.length, 0, 'V83 gate did not claim a schema job');
    assert.equal(t.spies.callAI.length, 0, 'V9586 gate did not claim a schema job');
    const job = t.job('job-1');
    assert.equal(job.status, 'complete', 'V60 completion write');
    assert.equal(job.result, '<script type="application/ld+json">{}</script>', 'schema result persisted');
    assert.equal(job.schemaMeta.engine, 'spy', 'schema meta persisted');
    assert.equal(job.heartbeatAt, null, 'heartbeat fields cleared on completion');
    assert.equal(job.timeoutAt, null, 'timeout fields cleared on completion');
    assert.ok((job.runHistory || []).some((h) => h.outcome === 'complete'), 'runHistory carries the complete outcome');
    assert.equal(t.spies.dispatch.length >= 1, true, 'finally re-dispatches the queue');
    assert.equal(t.spies.audits.length, 0, 'non-final-review job produces no phaseA2 audits');
  }

  // ── D. Full-replacement proof: V60 supersedes the original (no delegation) ──
  // The original (L1356) would write attempts as a REPLACEMENT and no
  // runHistory/lastError fields. V60 merges attempts with current and writes
  // runHistory — pin the V60 (observable) contract.
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ attempts: [{ at: 1 }], runHistory: [{ at: 0, outcome: 'queued' }] })] } });
    await t.run('job-1');
    const job = t.job('job-1');
    assert.equal(job.attempts.length, 1, 'prior attempts preserved through the merge (no clobber)');
    assert.ok((job.runHistory || []).some((h) => h.outcome === 'complete'), 'runHistory extended (V60 contract, not the original)');
  }

  // ── E. Non-retryable failure: terminal error, no retry scheduling ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    t.context.generateSchema = async () => { throw new Error('Provider rejected the api key'); };
    await t.run('job-1');
    const job = t.job('job-1');
    assert.equal(job.status, 'error', 'non-retryable failure is terminal');
    assert.match(job.error, /rejected the api key/, 'friendly error message persisted');
    assert.equal(job.lastError, job.error, 'lastError mirrors error');
    assert.ok((job.runHistory || []).some((h) => h.outcome === 'failed'), 'runHistory failed outcome');
    assert.equal(job.retryCount, 0, 'no retry counter bump');
  }

  // ── F. Retryable failure: requeued with backoff metadata and delayed re-dispatch ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    t.context.generateSchema = async () => { throw new Error('fetch failed: could not reach provider'); };
    await t.run('job-1');
    const job = t.job('job-1');
    assert.equal(job.status, 'queued', 'retryable failure requeues the job');
    assert.equal(job.startedAt, null, 'startedAt cleared for the requeue');
    assert.equal(job.retryCount, 1, 'retryCount incremented');
    assert.ok(Number.isFinite(job.nextRunAt) && job.nextRunAt > Date.now() - 1000, 'nextRunAt scheduled in the future');
    assert.match(job.error, /Retrying automatically/, 'operator-facing retry message');
    assert.ok((job.runHistory || []).some((h) => h.outcome === 'requeued'), 'runHistory requeued outcome');
  }

  // ── G. Cancellation: aborted signal mid-flight prevents the completion write ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    t.context.generateSchema = async () => {
      t.hooks.controllers.get('job-1')?.abort();
      return { schema: '<x></x>', meta: {} };
    };
    await t.run('job-1');
    const job = t.job('job-1');
    assert.equal(job.status, 'running', 'no terminal write after abort');
    assert.equal(job.result, null, 'no result persisted after abort');
    assert.equal(t.hooks.controllers.has('job-1'), false, 'controller registry cleaned up in finally');
    assert.equal(t.spies.dispatch.length >= 1, true, 'finally still re-dispatches');
  }

  // ── H. Client-review job claims the V82 layer ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    await t.run('job-1');
    assert.equal(t.spies.generateFinalReview.length, 1, 'V82 generator used');
    assert.equal(t.spies.generateSchema.length, 0, 'V60 generator not used for client-review jobs');
    assert.equal(t.spies.verifyConnection.length, 1, 'connection verification recorded after strict success');
    assert.equal(t.spies.applyFinalReview.length, 1, 'review applied to the lead');
    assert.equal(t.spies.applyFinalReview[0][2].status, 'complete', 'apply patch status complete');
    assert.equal(t.spies.pauseSequence.length, 1, 'final-review sequence paused for operator continuation');
    assert.equal(t.spies.pauseSequence[0][0].status, 'complete', 'pause reason status complete');
    const job = t.job('job-1');
    assert.equal(job.status, 'complete', 'V82 completion write');
    assert.equal(JSON.parse(job.result).verdict, 'pass', 'review JSON persisted as result');
    assert.equal(job.reviewMeta.packet.locked, true, 'reviewMeta carries the packet');
  }

  // ── I. Client-review failure: apply + pause carry the error ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    t.context.generateAiFinalClientReviewV82 = async () => { throw new Error('Provider rejected the api key'); };
    await t.run('job-1');
    const job = t.job('job-1');
    assert.equal(job.status, 'error', 'client-review failure terminal');
    assert.equal(t.spies.applyFinalReview.length, 1, 'apply called on the error path');
    assert.equal(t.spies.applyFinalReview[0][2].status, 'error', 'apply patch status error');
    assert.equal(t.spies.pauseSequence[0][0].status, 'error', 'pause reason status error');
  }

  // ── J. Geo-optimization job claims the V83 layer (no pause-sequence) ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'geo-optimization-ai', jobType: 'geo-optimization-ai' })] } });
    await t.run('job-1');
    assert.equal(t.spies.generateGeo.length, 1, 'V83 generator used');
    assert.equal(t.spies.generateFinalReview.length, 0, 'V82 gate did not claim a geo job');
    assert.equal(t.spies.applyGeo.length, 1, 'geo plan applied to the lead');
    assert.equal(t.spies.pauseSequence.length, 0, 'geo jobs do not pause the final-review sequence');
    const job = t.job('job-1');
    assert.equal(job.status, 'complete', 'V83 completion write');
    assert.equal(JSON.parse(job.result).steps[0], 's1', 'plan persisted as result');
    assert.equal(job.geoOptimizationMeta.packet.p, 1, 'geoOptimizationMeta carries the packet');
  }

  // ── K. Implementation-brief job claims the V9586 layer via the real generator ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'ai-implementation-brief-v9586', jobType: 'ai-implementation-brief-v9586' })] } });
    await t.run('job-1');
    assert.equal(t.spies.callAI.length, 1, 'real V9586 generator drove exactly one provider call');
    assert.equal(t.spies.generateSchema.length, 0, 'V60 gate did not claim a brief job');
    const job = t.job('job-1');
    assert.equal(job.status, 'complete', 'V9586 completion write');
    assert.equal(JSON.parse(job.result).headline, 'H', 'brief JSON persisted as result');
    assert.equal(job.implementationBriefMeta.brief.headline, 'H', 'implementationBriefMeta carries the brief');
  }

  // ── L. Final-review + browser offline: paused BEFORE any provider request ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    bootstrap.browserOnline = false;
    await t.run('job-1');
    bootstrap.browserOnline = undefined;
    assert.equal(t.spies.browserOnline.length, 1, 'browser-online gate consulted');
    assert.equal(t.spies.generateFinalReview.length, 0, 'no provider request while offline');
    const job = t.job('job-1');
    assert.equal(job.status, 'paused', 'final-review paused while offline');
    assert.ok((job.runHistory || []).some((h) => String(h.outcome || '').includes('paused before offline provider call')), 'runHistory records the offline pause');
    assert.ok(t.spies.audits.includes('final_review.paused_offline'), 'phaseA2 audit emitted for the offline pause');
    assert.equal(t.spies.pauseSequence.length, 1, 'sequence paused for operator continuation');
    assert.equal(t.spies.pauseSequence[0][0].status, 'paused', 'pause reason status paused');
  }

  // ── M. Final-review + online: phaseA2 wrapper audits start/terminal, flags execution ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    await t.run('job-1');
    assert.ok(t.spies.audits.includes('final_review.started'), 'started audit emitted');
    assert.ok(t.spies.audits.includes('final_review.complete'), 'terminal audit emitted for the completed review');
    assert.equal(t.spies.usage.length, 1, 'AI usage recorded on complete');
    assert.equal(t.spies.phaseA2FlagDuringFinalReview, true, '__phaseA2FinalReviewExecution was set during generation');
    assert.equal(t.context.__phaseA2FinalReviewExecution, false, 'flag cleared after the chain settles');
  }

  // ── N. V9591 batch advancement on terminal final-review ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    bootstrap.batchState = { active: true, jobIds: ['job-1'], reason: 'test' };
    await t.run('job-1');
    bootstrap.batchState = undefined;
    assert.equal(t.spies.batchSave.length, 1, 'terminal state saved to the batch');
    assert.equal(t.spies.batchSave[0].lastTerminal.jobId, 'job-1', 'lastTerminal identifies the job');
    assert.equal(t.spies.batchSave[0].lastTerminal.status, 'complete', 'lastTerminal carries the status');
    assert.equal(t.spies.batchAdvance[0], 'A batch review reached a terminal state.', 'batch advanced with the exact baseline reason');
  }

  // ── O. V9591 auto-deliverables: only on COMPLETED CLIENT-REVIEW jobs (V9591 early-returns for others) ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    bootstrap.automation = { jobTypes: ['schema'] };
    await t.run('job-1');
    bootstrap.automation = undefined;
    assert.equal(t.spies.enqueueBatch.length, 1, 'deliverables enqueued for completed client-review job');
    assert.equal(t.spies.enqueueBatch[0].auto, true, 'auto:true so preflight/budget/audit gates apply');
    assert.equal(t.spies.enqueueBatch[0].leadId, 'k1', 'deliverables scoped to the job lead');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    await t.run('job-1');
    assert.equal(t.spies.enqueueBatch.length, 0, 'no deliverables without opted-in job types');
  }
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob({ type: 'client-review-ai', jobType: 'client-review-ai' })] } });
    bootstrap.automationThrows = true;
    await t.run('job-1');
    bootstrap.automationThrows = undefined;
    const job = t.job('job-1');
    assert.equal(job.status, 'complete', 'deliverable failure never fails the review');
    assert.ok(t.consoleWarnCalls.some((c) => c.includes('[review-completion auto-deliverables]')), 'failure swallowed with console.warn');
  }

  // ── P. V9591 non-final-review passthrough: no batch, no deliverables (even with leadId + opted-in types) ──
  {
    const t = bootstrap({ storageSeed: { aiJobs: [baseJob()] } });
    bootstrap.batchState = { active: true, jobIds: ['job-1'] };
    bootstrap.automation = { jobTypes: ['schema'] };
    await t.run('job-1');
    bootstrap.batchState = undefined;
    bootstrap.automation = undefined;
    assert.equal(t.spies.batchSave.length, 0, 'non-final-review job does not advance the batch');
    assert.equal(t.spies.enqueueBatch.length, 0, 'non-final-review job does not trigger auto-deliverables (early return precedes that block)');
  }

  console.log('arch001-execute-ai-job-behavior: passed (A–P)');
})().catch((error) => {
  console.error('arch001-execute-ai-job-behavior: FAILED');
  console.error(error);
  process.exit(1);
});
