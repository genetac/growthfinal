const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

// ARCH-001 Phase B (ledger F-16) — behavioral contract of the enqueueAiJob
// family, recorded on the PRE-REFACTOR baseline. F-16 requires behavior tests
// recorded BEFORE the monkey-patch collapse; these tests load the real
// background.js in a vm slice with the real phase-a1/phase-a2 runtime modules
// and assert on persisted storage state, not on source text.
//
// Each case runs in a FRESH background instance: dispatch of an earlier job
// mutates scan state asynchronously (observed: failed provider execution flips
// aiFinalReview.status), and cases must record clean-chain semantics.

const root = path.resolve(__dirname, '..');

const FINAL_REVIEW_CONTENT = {
  headline: 'Strong local baseline with gaps',
  executiveSummary: 'Alpha Ltd shows a verified maps presence with steady review volume; conversion paths remain the weakest link across all captured evidence.',
  priorityActions: [
    { title: 'Fix hours consistency', why: 'Mismatched hours reduce trust signals', action: 'Align hours across all listings', validate: 'Check every profile shows the same hours' },
    { title: 'Collect fresh reviews', why: 'Recent reviews drive local ranking', action: 'Request five new reviews this month', validate: 'Count new reviews within 30 days' },
    { title: 'Add service pages', why: 'Missing pages lose matching queries', action: 'Publish three service pages now', validate: 'Each page resolves with real content' }
  ],
  conversationOpeners: ['Ask about their review collection process'],
  evidenceBoundary: 'Findings rely only on logged scan evidence.'
};

// The live client-review snapshot (V82 re-patch of clientReviewSnapshotV80)
// retains a prior Final AI Review only when its sourceRevision equals
// coreAiReviewRevisionV82(item) — the canonical revision string below.
const CORE_REVISION = '1710000000000:0:legacy:45:54:complete';

function makeLead(id, name, withFinalReview) {
  const lead = {
    _mapsKey: id,
    name,
    address: `${id} Test Street`,
    mapsUrl: `https://maps.google.com/?q=${id}`,
    scanMeta: { capturedAt: 1710000000000, sources: [] },
    geoAudit: { score: 54, research: { status: 'complete' } },
    seoAudit: { score: 45, issues: [] },
    localSeoAudit: { score: 48 },
    pageSpeed: { error: 'not measured' }
  };
  if (withFinalReview) {
    lead.clientVisibilityReview = {
      id: `client-review:${id}:1710000000000`,
      version: '8.0',
      type: 'client-visibility-review',
      status: 'ready',
      createdAt: 1710000000000,
      leadId: id,
      sourceSnapshotAt: 1710000000000,
      aiFinalReview: { status: 'complete', content: FINAL_REVIEW_CONTENT, sourceRevision: CORE_REVISION, required: true }
    };
  }
  return lead;
}

const AI_SETTINGS = { aiProvider: 'ollama', ollamaModel: 'llama3' };
const hostSetTimeout = setTimeout;

// Fresh background.js instance with its own storage. Returns the live
// enqueueAiJob binding (the effective chain head) plus the storage view.
function bootstrap({ leadReviewComplete = true } = {}) {
  const storageData = {
    scanState: { results: [makeLead('lead-1', 'Alpha Ltd', leadReviewComplete), makeLead('lead-2', 'Beta Ltd', false)] },
    aiSettings: {},
    aiJobs: []
  };
  const storageListeners = [];
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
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
          if (!keys) return clone(storageData);
          if (typeof keys === 'string') return { [keys]: clone(storageData[keys]) };
          if (Array.isArray(keys)) return Object.fromEntries(keys.map((k) => [k, clone(storageData[k])]));
          return Object.fromEntries(Object.entries(keys).map(([k, fallback]) => [k, storageData[k] === undefined ? fallback : clone(storageData[k])]));
        },
        async set(patch) {
          for (const [key, value] of Object.entries(patch || {})) storageData[key] = clone(value);
          storageListeners.forEach((fn) => fn({}, 'local'));
        },
        async remove(keys) { for (const key of [].concat(keys)) delete storageData[key]; }
      },
      onChanged: { addListener(fn) { storageListeners.push(fn); } }
    },
    tabs: { query: async () => [], create: async () => ({ id: 1 }), get: async () => null, update: async () => ({}), remove: async () => {}, onRemoved: { addListener() {} }, onUpdated: { addListener() {} }, onActivated: { addListener() {} } },
    windows: { onRemoved: { addListener() {} }, onFocusChanged: { addListener() {} } },
    sidePanel: { setOptions: async () => {} },
    scripting: { executeScript: async () => [] },
    alarms: { create() {}, clear: async () => true, onAlarm: { addListener() {} } }
  };
  const context = {
    chrome,
    crypto,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn, delay, ...args) => { const timer = hostSetTimeout(fn, Math.min(Number(delay) || 0, 10), ...args); timer.unref?.(); return timer; },
    clearTimeout,
    setInterval: () => 0,
    clearInterval,
    TextEncoder,
    TextDecoder,
    URL,
    AbortController,
    // AI provider calls must never reach the network in tests; a failing local
    // provider keeps queued jobs in place without mutating their identity.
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
  vm.runInContext(fs.readFileSync(path.join(root, 'background.js'), 'utf8'), context, { filename: 'background.js' });
  assert.equal(typeof context.enqueueAiJob, 'function', 'enqueueAiJob must be exposed by background.js');
  return {
    storageData,
    enqueueAiJob: context.enqueueAiJob,
    auditLedgerKey: context.MapsSeoPhaseA2.AUDIT_LEDGER_KEY
  };
}

function findStoredJob(storageData, id) {
  return (storageData.aiJobs || []).find((job) => String(job?.id || '') === String(id || '')) || null;
}

function deepFind(value, predicate, seen = new Set()) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return null;
  seen.add(value);
  if (predicate(value)) return value;
  for (const child of Array.isArray(value) ? value : Object.values(value)) {
    const hit = deepFind(child, predicate, seen);
    if (hit) return hit;
  }
  return null;
}

async function rejectsWith(promise, pattern, label) {
  let error = null;
  try { await promise; } catch (caught) { error = caught; }
  assert.ok(error, `${label}: expected rejection`);
  assert.match(String(error?.message || error), pattern, `${label}: unexpected message`);
}

(async () => {
  // ── A. brief path (schema/brief/pitch family through V814 → V83 → core) ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    const briefJob = await enqueueAiJob({ jobType: 'brief', item: storageData.scanState.results[0], aiSettings: AI_SETTINGS, auto: false });
    assert.equal(briefJob.type, 'brief', 'brief job must keep its type');
    // Every enqueue-family effect (persist, V83/V814 post-processing) is awaited
    // before the call resolves; only dispatchAiQueue is fire-and-forget.
    const storedBrief = findStoredJob(storageData, briefJob.id);
    assert.ok(storedBrief, 'brief job must be persisted to aiJobs');
    assert.equal(storedBrief.aiFirst, true, 'V814 layer must force aiFirst:true for brief jobs');
    const storedDeps = [].concat(Array.isArray(storedBrief.dependsOn) ? storedBrief.dependsOn : storedBrief.dependsOn ? [storedBrief.dependsOn] : []);
    assert.equal(storedDeps.some((id) => String(id).startsWith('ai-geo-optimization:')), false, 'V814 layer must strip ai-geo-optimization dependencies in persisted state (V83 post-processing added them)');
  }

  // ── B. brief with AI unconfigured (final review complete; core gate) ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    await rejectsWith(
      enqueueAiJob({ jobType: 'brief', item: storageData.scanState.results[0], aiSettings: {} }),
      /Connect and save AI in Control before generating a Sales Brief or Pitch deck/,
      'brief without configured AI'
    );
  }

  // ── C. brief without a complete final review (V814 strict gate) ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    await rejectsWith(
      enqueueAiJob({ jobType: 'brief', item: storageData.scanState.results[1], aiSettings: AI_SETTINGS }),
      /Generate the Final AI Client Review first/,
      'brief without complete final review'
    );
  }

  // ── D. unsupported job type (core validation preserved) ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    await rejectsWith(
      enqueueAiJob({ jobType: 'bogus-type', item: storageData.scanState.results[0], aiSettings: AI_SETTINGS }),
      /Choose Schema, Sales Brief, or Pitch deck/,
      'unsupported job type'
    );
  }

  // ── E. client-review path (V9555 → V9563 → V9564 → core) + H. id-dedupe ──
  {
    const { storageData, enqueueAiJob, auditLedgerKey } = bootstrap();
    const reviewJob = await enqueueAiJob({ jobType: 'client-review-ai', item: storageData.scanState.results[0], aiSettings: AI_SETTINGS, auto: true });
    assert.equal(reviewJob.type, 'client-review-ai', 'client-review job must keep its type');
    assert.match(String(reviewJob.id), /^ai-client-review:lead-1:/, 'client-review job id must be the deterministic lead/revision contract');
    assert.equal(reviewJob.auto, false, 'manual review requests must persist as non-automatic jobs (observed baseline behavior of the V9563 reconcile)');
    const auditLedger = storageData[auditLedgerKey] || [];
    const requested = auditLedger.find((event) => event?.action === 'final_review.requested' && event?.idempotencyKey === `final-review-requested:${reviewJob.id}`);
    assert.ok(requested, 'V9564 layer must record the final_review.requested audit event with its idempotency key');
    assert.equal(requested.entityType, 'AIGenerationRequest', 'audit event must use the AIGenerationRequest entity contract');
    const canonicalEvents = storageData.mapsSeoUnifiedEvents || [];
    assert.ok(
      canonicalEvents.some((event) => event?.payload?.auditEventId === requested.id),
      'canonical staging ledger must mirror the audit event'
    );
    const lockedBundle = deepFind(findStoredJob(storageData, reviewJob.id) || {}, (node) => String(node?.status || '') === 'locked' && node?.payloadSha256);
    assert.ok(lockedBundle, 'V9563 layer must persist a locked evidence bundle for the review');
    await enqueueAiJob({ jobType: 'client-review-ai', item: storageData.scanState.results[0], aiSettings: AI_SETTINGS, auto: true });
    const duplicates = (storageData.aiJobs || []).filter((job) => String(job?.id || '') === String(reviewJob.id));
    assert.equal(duplicates.length, 1, 're-enqueueing the same review contract must dedupe by id');
  }

  // ── F. implementation-brief path (V9586 head) ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    const briefLead = await enqueueAiJob({ jobType: 'ai-implementation-brief-v9586', item: storageData.scanState.results[0], aiSettings: AI_SETTINGS });
    // Assert at return time: the fire-and-forget dispatch later spawns system
    // review jobs whose error paths rewrite lead snapshots (out of enqueue scope).
    assert.ok(briefLead, 'implementation-brief enqueue must return the job');
    const stateAfter = storageData.scanState.results.find((entry) => entry._mapsKey === 'lead-1');
    assert.equal(stateAfter?.clientVisibilityReview?.aiImplementationBrief?.status, 'queued', 'V9586 must patch the lead implementation-brief state to queued');
    assert.ok(findStoredJob(storageData, briefLead.id), 'implementation-brief job must be persisted');
  }

  // ── G. implementation-brief gate without a complete final review ──
  {
    const { storageData, enqueueAiJob } = bootstrap();
    await rejectsWith(
      enqueueAiJob({ jobType: 'ai-implementation-brief-v9586', item: storageData.scanState.results[1], aiSettings: AI_SETTINGS }),
      /Final AI Client Review before generating an AI-ready implementation brief/,
      'implementation brief without complete final review'
    );
  }

  console.log('arch001-enqueue-ai-job-behavior: passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
