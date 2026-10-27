const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// ARCH-001 Phase B (ledger F-16, family 2 of 5) — behavioral contract of the
// saveState family, recorded on the PRE-REFACTOR baseline. These tests load
// the REAL background.js (plus its real scout-system-contract-v3.js import)
// in a vm slice with a fake chrome.storage and assert on persisted storage
// state, return values, side-effect scheduling and write ordering — never on
// source text.
//
// Harness notes:
// - `context.saveState` is the effective chain head after load (the last
//   top-level reassignment, saveStateContractV2300 on the baseline).
// - Layer bodies resolve scheduler/sync helpers as vm globals at CALL time,
//   so replacing them on the context after load intercepts them (spy).
// - The former sub-chain checkpoint captures (`saveStateV82Base`,
//   `saveStateV84Base`) are top-level `const` lexical bindings, which are not
//   reachable as context properties. The harness appends ONE hook line to the
//   IN-MEMORY source (background.js on disk is never modified) to export them
//   for the bypass-contract cases.
// - Timers are capped at 10ms; sync schedulers are spied in most cases so no
//   debounced work actually fires, keeping every case deterministic.

const root = path.resolve(__dirname, '..');
const hostSetTimeout = setTimeout;

function createDeferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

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

function bootstrap({ storageSeed = {}, deferFirstCoreGet = false } = {}) {
  const data = {
    scanState: { results: [], status: 'idle', runId: 3, customBaselineField: 'keepme' },
    aiSettings: {},
    aiJobs: [],
    ...storageSeed
  };
  const storageListeners = [];
  const writes = [];            // every set() payload, in order (cloned)
  const getLog = [];            // every get() keys request, in order
  const deferredGet = deferFirstCoreGet ? createDeferred() : null;
  // The core's FIRST storage op is the unique 2-key get [operatorAccountV1,
  // businessResearchJobsV3]; gate deferral on that shape so module-load reads
  // never consume the deferred slot.
  const isCoreFirstGet = (keys) => Array.isArray(keys) && keys.length === 2 && keys.includes('operatorAccountV1') && keys.includes('businessResearchJobsV3');
  let setBehavior = null;       // optional (patch) => never|throw override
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
          getLog.push(clone(keys));
          const keysArr = keys == null ? Object.keys(data) : [].concat(keys);
          if (deferredGet && !deferredGet.consumed && isCoreFirstGet(keysArr)) {
            deferredGet.consumed = true;
            const snapshot = Object.fromEntries(keysArr.map((k) => [k, clone(data[k])]));
            return deferredGet.promise.then(() => snapshot);
          }
          return Object.fromEntries(keysArr.map((k) => [k, clone(data[k])]));
        },
        async set(patch) {
          if (setBehavior) setBehavior(patch);
          writes.push(clone(patch));
          for (const [key, value] of Object.entries(patch || {})) data[key] = clone(value);
          storageListeners.forEach((fn) => fn({}, 'local'));
        },
        async remove(keys) { for (const key of [].concat(keys)) delete data[key]; }
      },
      onChanged: { addListener(fn) { storageListeners.push(fn); } }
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
    + '\n;globalThis.__saveStateTestHooksV0 = { v82Base: saveStateV82Base, v84Base: saveStateV84Base };';
  vm.runInContext(source, context, { filename: 'background.js' });
  assert.equal(typeof context.saveState, 'function', 'saveState must be exposed by background.js');

  // Spy handles for the layer side-effect bindings (resolved at call time).
  const spies = {
    v66: [], v81Sync: [], v82: [], v83: [], v84: [],
    sequence: []
  };
  const originalSyncV81 = context.syncAutomaticClientReviewJobsV81;
  context.syncAutomaticClientReviewJobsV81 = async (...a) => {
    spies.sequence.push('v81-sync-start');
    spies.v81Sync.push(a);
    await originalSyncV81(...a);
    spies.sequence.push('v81-sync-end');
  };
  context.scheduleAutomaticAiClientReviewSyncV82 = (...a) => { spies.v82.push(a); };
  context.scheduleAutomaticGeoAiOptimizationSyncV83 = (...a) => { spies.v83.push(a); };
  context.scheduleCloudSnapshotV84 = (...a) => { spies.v84.push(a); };
  context.scheduleDesktopSyncV66 = (...a) => { spies.v66.push(a); };

  return {
    data, writes, getLog, consoleWarnCalls, spies, deferredGet, context,
    set setBehavior(fn) { setBehavior = fn; },
    saveState: (...a) => {
      const p = context.saveState(...a);
      // The 13 return-value consumers await the resolved view; record when the
      // whole chain (incl. V81's awaited sync) has settled.
      return p;
    },
    hooks: context.__saveStateTestHooksV0
  };
}

function scanStateWrites(writes) {
  return writes.filter((w) => Object.prototype.hasOwnProperty.call(w, 'scanState'));
}

function latestPersisted(data) {
  return data.scanState;
}

(async () => {
  // ── A. Partial patch: shallow merge preserves unrelated fields, bumps updatedAt ──
  {
    const t = bootstrap();
    const before = Date.now();
    const view = await t.saveState({ status: 'paused' });
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.status, 'paused', 'patch key applied');
    assert.equal(persisted.customBaselineField, 'keepme', 'unrelated pre-existing field preserved');
    assert.equal(persisted.runId, 3, 'unrelated pre-existing field preserved (runId)');
    assert.ok(Array.isArray(persisted.results), 'unrelated pre-existing field preserved (results)');
    assert.ok(persisted.updatedAt >= before, 'updatedAt bumped to now');
    assert.equal(view.status, 'paused', 'returned view carries the patch');
  }

  // ── B. Return value is a VIEW; persisted object strips computed view fields ──
  {
    const t = bootstrap();
    const view = await t.saveState({ status: 'running' });
    const persisted = latestPersisted(t.data);
    for (const field of ['operatorAccountV1', 'businessResearchJobsV3Index', 'agencyBusinessCount', 'activeBusinessId']) {
      assert.equal(Object.prototype.hasOwnProperty.call(persisted, field), false, `persisted scanState must not contain view field ${field}`);
    }
    assert.ok('businessResearchJobsV3Index' in view, 'view exposes businessResearchJobsV3Index');
    assert.ok(Array.isArray(view.businessResearchJobsV3Index), 'view index is an array');
    assert.equal(view.activeBusinessId, null, 'self-scope view has null activeBusinessId');
    assert.equal(typeof view.agencyBusinessCount, 'number', 'view exposes agencyBusinessCount');
    assert.equal(persisted.status, 'running', 'persisted status is the merged value');
  }

  // ── C. Legacy Google-state keys are stripped from the persisted object ──
  {
    const t = bootstrap();
    const view = await t.saveState({ visibleKeywordJobV1340: { stale: true }, businessResearchJobV1800: { stale: true }, status: 'collecting' });
    const persisted = latestPersisted(t.data);
    for (const key of ['visibleKeywordJobV1340', 'businessResearchJobV1800']) {
      assert.equal(Object.prototype.hasOwnProperty.call(persisted, key), false, `retired key ${key} must be stripped from persisted scanState`);
    }
    assert.equal(persisted.status, 'collecting', 'non-legacy patch fields still persisted');
    assert.ok(view, 'save resolves after legacy-key strip path');
  }

  // ── D+E. results patches flow through V78 enrichment and V80 snapshot pre-transforms ──
  // (enrichAuditContractsV78 only ENRICHES items that already carry geoAudit /
  // localSeoAudit; it does not synthesize them — observed on the baseline.)
  {
    const t = bootstrap();
    const lead = makeLeadItem('k1');
    lead.geoAudit = { score: 54, research: { status: 'complete' } };
    lead.localSeoAudit = { score: 48 };
    await t.saveState({ results: [lead] });
    const item = latestPersisted(t.data).results[0];
    assert.ok(item.geoAudit, 'existing geoAudit preserved');
    assert.ok(item.geoAudit.measurement, 'V78 enrichment must attach the measurement contract');
    assert.equal(item.geoAudit.measurement.scoreType, 'AI-search foundation readiness', 'V78 measurement contract shape');
    assert.equal(item.geoAudit.aiVisibilityIntegration.status, 'not-configured', 'V78 adapter state without a connected adapter');
    assert.ok(item.localSeoAudit, 'existing localSeoAudit preserved');
    assert.ok(item.localSeoAudit.blocks, 'V78 enrichment must attach local contract blocks');
    assert.ok(item.clientVisibilityReview, 'V80 snapshot must attach clientVisibilityReview');
    // NOTE: the effective snapshot builder at runtime is clientReviewSnapshotV82
    // (clientReviewSnapshotV80 is re-patched at L14992/L15264 — separate helper
    // chain, untouched by this family). Its id contract is
    // `client-review:<leadIdentity>:<coreAiReviewRevisionV82>`, observed here.
    assert.equal(item.clientVisibilityReview.id, 'client-review:k1:1710000000000:0:0:seo-na:54:48', 'effective V80/V82 snapshot id contract (leadId:revision)');
    assert.equal(item.clientVisibilityReview.version, '8.2.0', 'effective snapshot version contract (V82-rebased builder)');
    assert.equal(item.name, 'Lead k1', 'original item fields preserved through both transforms');
  }
  {
    const t = bootstrap();
    await t.saveState({ results: [makeLeadItem('bare')] });
    const item = latestPersisted(t.data).results[0];
    assert.equal(item.geoAudit, null, 'V78 must not synthesize geoAudit content on items lacking it (baseline: the key is set to null)');
    assert.ok(item.clientVisibilityReview, 'V80 snapshot applies regardless of audit presence');
  }

  // ── F. V81 sync is awaited inside the save (before resolution), results-gated ──
  {
    const t = bootstrap();
    await t.saveState({ results: [makeLeadItem('k1')] });
    assert.deepEqual(t.spies.sequence, ['v81-sync-start', 'v81-sync-end'], 'V81 sync must complete before saveState resolves');
    assert.equal(t.spies.v81Sync.length, 1, 'V81 sync fires once for a non-empty results patch');
  }
  {
    const t = bootstrap();
    await t.saveState({ results: [] });
    assert.equal(t.spies.v81Sync.length, 0, 'V81 sync must NOT fire for an empty results array (its gate requires a non-empty array)');
    assert.equal(t.spies.v82.length, 1, 'V82 scheduler fires for ANY results array including empty (Array.isArray gate)');
    assert.equal(t.spies.v83.length, 1, 'V83 scheduler fires for ANY results array including empty (Array.isArray gate)');
    assert.equal(t.spies.v84.length, 1, 'V84 scheduler fires for ANY results array including empty');
    assert.equal(t.spies.v66.length, 1, 'V66 sync fires for ANY results key including empty');
  }

  // ── G. V82/V83 schedulers fire exactly once per results save ──
  {
    const t = bootstrap();
    await t.saveState({ results: [makeLeadItem('k1')] });
    assert.equal(t.spies.v82.length, 1, 'V82 scheduler fires for results patches');
    assert.equal(t.spies.v83.length, 1, 'V83 scheduler fires for results patches');
    assert.equal(t.spies.v84.length, 1, 'V84 scheduler fires for results patches');
    assert.equal(t.spies.v66.length, 1, 'V66 sync fires for results patches');
    assert.deepEqual(t.spies.v66[0][0], 'lead evidence changed', 'V66 reason string for results patches');
  }
  {
    const t = bootstrap();
    await t.saveState({ queue: [{ url: 'x' }] });
    assert.equal(t.spies.v82.length, 0, 'no V82 scheduling without results');
    assert.equal(t.spies.v83.length, 0, 'no V83 scheduling without results');
    assert.equal(t.spies.v84.length, 0, 'no V84 scheduling for queue-only patches');
    assert.equal(t.spies.v66.length, 0, 'no V66 scheduling for queue-only patches');
  }

  // ── H. V84 gate: status patches schedule; pull window suppresses scheduling ──
  {
    const t = bootstrap();
    await t.saveState({ status: 'running' });
    assert.equal(t.spies.v84.length, 1, 'V84 scheduler fires for status patches');
    assert.equal(t.spies.v82.length, 0, 'V82 is results-gated (status patch does not fire it)');
  }
  {
    const t = bootstrap();
    // cloudSyncApplyingPullV84 is set AFTER cloudInvokeV84 resolves, so the
    // deterministic observation window must open inside the pull's try block:
    // defer getReusableMemoryV78, which the pull awaits after the flag is set.
    let releaseMemory, reachedGate;
    const memoryGate = new Promise((res) => { releaseMemory = res; });
    // Signal when the pull is actually parked at the gate (flag set), instead
    // of assuming a fixed sleep is long enough; under load it was not.
    const atGate = new Promise((res) => { reachedGate = res; });
    const originalGetMemory = t.context.getReusableMemoryV78;
    t.context.getReusableMemoryV78 = async (...a) => {
      const value = await originalGetMemory(...a);
      reachedGate();
      await memoryGate;
      return value;
    };
    t.context.getCloudSettingsV84 = async () => ({ workspaceId: 'w1' });
    t.context.cloudInvokeV84 = async (settings, action) => {
      if (action !== 'pull') return { data: {} };
      return {
        data: { workspace: { leads: [{ clientKey: 'r1', payload: { _mapsKey: 'r1', name: 'Remote One', scanMeta: { capturedAt: 1710000000001, sources: [] } } }], artifacts: [], facts: [] }, manifest: {} },
        settings: {}
      };
    };
    // Local counting stubs (replace the bootstrap spies for this case so the
    // debounced work never actually fires; the bootstrap spies are restored
    // semantics-identically because these layers resolve globals at call time).
    let v82CallsDuringPull = 0;
    t.context.scheduleAutomaticAiClientReviewSyncV82 = () => { v82CallsDuringPull += 1; };
    t.context.scheduleAutomaticGeoAiOptimizationSyncV83 = () => {};
    t.context.syncAutomaticClientReviewJobsV81 = async () => {};
    const pull = t.context.pullCloudVaultV84();
    await atGate;
    assert.equal(t.spies.v84.length, 0, 'no V84 scheduling before pull resolves');
    // Concurrent save DURING the pull window (flag set, pull pending on the memory gate):
    // the V84 layer gate must suppress scheduling.
    await t.saveState({ results: [makeLeadItem('k2')] });
    assert.equal(t.spies.v84.length, 0, 'V84 layer must not schedule while cloudSyncApplyingPullV84 is set');
    assert.equal(v82CallsDuringPull, 1, 'V82 scheduler still fires during the pull window (sub-chain unaffected)');
    releaseMemory();
    const pullResult = await pull;
    assert.equal(pullResult.ok, true, 'pull completes');
    assert.equal(v82CallsDuringPull, 2, 'the pull checkpoint write also runs the V82 layer (V84Base sub-chain)');
    assert.equal(t.spies.v84.length, 0, 'the pull path itself writes through the V84Base checkpoint (no V84 layer scheduling)');
    const persisted = latestPersisted(t.data);
    assert.ok(persisted.results.some((r) => r._mapsKey === 'r1'), 'pull-applied results are persisted through the checkpoint');
    // After the window, normal scheduling resumes.
    await t.saveState({ status: 'paused' });
    assert.equal(t.spies.v84.length, 1, 'V84 scheduling resumes after the pull window');
  }

  // ── I. V66 reason strings (no-op sink, but its call contract is part of the chain) ──
  {
    const t = bootstrap();
    await t.saveState({ status: 'complete', results: [] });
    assert.deepEqual(t.spies.v66.map((c) => c[0]).sort(), ['lead evidence changed', 'scan complete'], 'V66 fires for results AND terminal status');
  }

  // ── J. V2300 fast path: irrelevant patches do exactly one scanState write ──
  {
    const t = bootstrap();
    await t.saveState({ unrelatedProjectionKey: 1 });
    assert.equal(scanStateWrites(t.writes).length, 1, 'no canonical second write without a relevant key');
  }

  // ── K. V2300 canonical projection: relevant patch with a schema-3 job does a SECOND full write ──
  {
    const t = bootstrap();
    const job = t.context.ScoutSystemContractV3.blankJob('biz-k');
    await t.saveState({ businessResearchJobV3: job, results: [makeLeadItem('k1')] });
    const stateWrites = scanStateWrites(t.writes);
    assert.equal(stateWrites.length, 2, 'canonical projection must perform the second durable write');
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.businessResearchJobV3?.schemaVersion, 3, 'canonical job persisted');
    assert.equal(persisted.businessResearchJobV3?.businessId, 'biz-k', 'canonical businessId persisted');
    assert.equal(persisted.legacyGoogleStateRetiredV2300, true, 'retirement flag persisted');
    assert.ok(persisted.canonicalGoogleStateAtV2300 > 0, 'canonical timestamp persisted');
    // The second write patch carries no results/status: schedulers fire exactly once (first write only).
    assert.equal(t.spies.v82.length, 1, 'V82 scheduler must not double-fire on the second write');
    assert.equal(t.spies.v83.length, 1, 'V83 scheduler must not double-fire on the second write');
    assert.equal(t.spies.v84.length, 1, 'V84 scheduler must not double-fire on the second write');
  }

  // ── L. V2300 projection failure is swallowed (warn + first-write result), not a rejection ──
  {
    const t = bootstrap();
    const badJob = { ...t.context.ScoutSystemContractV3.blankJob('biz-l'), stage: 'bogus-stage' };
    const view = await t.saveState({ businessResearchJobV3: badJob });
    assert.equal(scanStateWrites(t.writes).length, 1, 'failed projection must not leave the second write');
    assert.ok(t.consoleWarnCalls.some((line) => line.includes('[Scout contract rc.23] canonical Google-state projection failed')), 'projection failure warns');
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.legacyGoogleStateRetiredV2300, undefined, 'no retirement flag when validation fails');
    assert.equal(view.businessResearchJobV3?.businessId, 'biz-l', 'caller still receives the first-write merged view');
  }

  // ── M. Storage failures propagate through the whole chain (no swallowing) ──
  {
    const t = bootstrap();
    t.setBehavior = () => { throw new Error('QUOTA_BYTES quota exceeded'); };
    await assert.rejects(
      t.saveState({ status: 'running' }),
      /QUOTA_BYTES quota exceeded/,
      'storage.set failure must reject saveState'
    );
    assert.equal(t.spies.v84.length, 0, 'post-write schedulers must not fire when the write fails');
    assert.equal(t.spies.v82.length, 0, 'post-write schedulers must not fire when the write fails (V82)');
  }
  {
    const t = bootstrap();
    t.setBehavior = () => { throw new Error('storage unavailable'); };
    let caught = null;
    const p = t.saveState({ status: 'error', error: 'boom' });
    p.catch((e) => { caught = e; });
    await p.catch(() => {});
    assert.ok(caught && /storage unavailable/.test(String(caught.message)), 'fire-and-forget callers still receive real rejections via .catch');
  }

  // ── N. Agency-scope bookkeeping: jobs index updated, canonical job kept out of persisted scanState ──
  {
    const t = bootstrap();
    const account = t.context.ScoutSystemContractV3.normalizeOperatorAccount({
      operatorScope: 'agency',
      activeBusinessId: 'biz-n',
      businesses: [{ businessId: 'biz-n', displayName: 'Biz N', status: 'active' }]
    });
    t.data.operatorAccountV1 = clone(account);
    const job = t.context.ScoutSystemContractV3.blankJob('biz-n');
    const view = await t.saveState({ businessResearchJobV3: job });
    const persisted = latestPersisted(t.data);
    assert.equal(Object.prototype.hasOwnProperty.call(persisted, 'businessResearchJobV3'), false, 'agency scope persists the job in the jobs index, not scanState');
    assert.ok(t.data.businessResearchJobsV3?.['biz-n'], 'jobs index entry written');
    assert.equal(t.data.businessResearchJobsV3['biz-n'].businessId, 'biz-n', 'jobs index holds the canonical job');
    assert.equal(view.businessResearchJobV3?.businessId, 'biz-n', 'view resolves the job from the jobs index');
    assert.equal(t.data.operatorAccountV1.businesses.some((row) => row.businessId === 'biz-n'), true, 'account retains the registered business');
  }

  // ── O. saveStateV82Base checkpoint: skips V2300 projection and V82/V83/V84 scheduling; keeps V80/V78/V81 ──
  {
    const t = bootstrap();
    const job = t.context.ScoutSystemContractV3.blankJob('biz-o');
    await t.hooks.v82Base({ results: [makeLeadItem('k1')], businessResearchJobV3: job });
    const stateWrites = scanStateWrites(t.writes);
    assert.equal(stateWrites.length, 1, 'checkpoint write must NOT trigger the V2300 canonical second write');
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.businessResearchJobV3?.schemaVersion, 3, 'job persisted verbatim through the checkpoint');
    assert.equal(persisted.legacyGoogleStateRetiredV2300, undefined, 'checkpoint write must not stamp canonical flags');
    assert.equal(t.spies.v82.length, 0, 'checkpoint must not re-trigger the V82 scheduler');
    assert.equal(t.spies.v83.length, 0, 'checkpoint must not re-trigger the V83 scheduler');
    assert.equal(t.spies.v84.length, 0, 'checkpoint must not trigger the V84 scheduler');
    assert.equal(t.spies.v81Sync.length, 1, 'checkpoint still runs the V81 awaited sync');
    assert.ok(persisted.results[0].clientVisibilityReview, 'V80 snapshot still applies below the checkpoint');
  }

  // ── Q. Concurrent overlapping saves: the CURRENT unserialized last-write-wins contract ──
  {
    const t = bootstrap({ deferFirstCoreGet: true });
    const p1 = t.saveState({ saveMarker: 'first' });
    await new Promise((r) => hostSetTimeout(r, 5));
    const p2 = t.saveState({ saveMarker: 'second' });
    await p2;
    t.deferredGet.resolve();
    await p1;
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.saveMarker, 'first', 'the stale-then-late writer wins (documenting the preserved unserialized read-modify-write contract)');
  }

  // ── R. Malformed/missing persisted state recovers to EMPTY_STATE defaults ──
  {
    const t = bootstrap();
    t.data.scanState = null;
    const view = await t.saveState({ status: 'running' });
    const persisted = latestPersisted(t.data);
    assert.equal(persisted.status, 'running', 'patch applies over recovered defaults');
    assert.deepEqual(persisted.queue, [], 'EMPTY_STATE defaults restored');
    assert.equal(persisted.runId, 0, 'EMPTY_STATE defaults restored (runId)');
    assert.ok(view, 'save resolves on recovered state');
  }

  // ── S. No-op patch still rewrites scanState and bumps updatedAt (documented baseline) ──
  {
    const t = bootstrap();
    const before = Date.now();
    await t.saveState({});
    const stateWrites = scanStateWrites(t.writes);
    assert.equal(stateWrites.length, 1, 'no-op patch still performs the durable write');
    assert.ok(latestPersisted(t.data).updatedAt >= before, 'no-op patch still bumps updatedAt');
  }

  // ── T. Duplicate sequential calls: value-stable, updatedAt advances ──
  // NOTE: a fresh store also performs the ONE-TIME platform-migration writes
  // (mapsSeoPlatformRollbackV900 / migration ledger) inside the first saves'
  // window (observed on the baseline; out of family scope), so exact write
  // counts are asserted only in the single-save cases (J/S).
  {
    const t = bootstrap();
    const first = await t.saveState({ status: 'collecting', customRepeat: 'x' });
    const firstUpdated = latestPersisted(t.data).updatedAt;
    await new Promise((r) => hostSetTimeout(r, 3));
    const second = await t.saveState({ status: 'collecting', customRepeat: 'x' });
    assert.equal(second.status, first.status, 'repeated patch yields the same merged value');
    assert.equal(latestPersisted(t.data).customRepeat, 'x', 'repeat persists the same value');
    assert.ok(latestPersisted(t.data).updatedAt >= firstUpdated, 'updatedAt advances on the repeat');
    assert.ok(scanStateWrites(t.writes).length >= 2, 'each call performs its own durable write (plus any one-time migration writes)');
  }

  // ── V. Signature contract: async, promise-returning, tolerates a missing patch ──
  {
    const t = bootstrap();
    const p = t.saveState();
    assert.ok(p && typeof p.then === 'function', 'saveState returns a Promise');
    const view = await p;
    assert.ok(view && typeof view === 'object', 'missing patch resolves via the wrapper default');
    assert.equal(latestPersisted(t.data).customBaselineField, 'keepme', 'missing patch preserves existing state');
  }

  console.log('arch001-save-state-behavior: passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
