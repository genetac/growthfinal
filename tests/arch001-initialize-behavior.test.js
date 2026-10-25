const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// ARCH-001 Phase B (ledger F-16, family 5 of 5) — behavioral contract of the
// initialize family, recorded on the PRE-REFACTOR baseline. Loads the REAL
// background.js in a vm slice with a fake chrome and asserts on the boot
// sequence — call order, alarm creation, state seeding, fire-and-forget
// contracts and listener registration — never on source text.
//
// Harness notes:
// - `context.initialize` is the effective chain head after load (V9574,
//   whose assignment lives in the unconditional v9.5.7.4 load-time IIFE).
// - Every boot dependency is a top-level `async function` declaration and is
//   resolved at CALL time, so replacing it on the context after load
//   intercepts the chain without touching source. `backfillKeywordResearch…`
//   (IIFE-scoped, NOT top-level) is observed indirectly through the
//   `getState` spy — it is the only initialize-chain caller of getState once
//   every other dependency is spied.
// - chrome.runtime.onInstalled/onStartup listener callbacks are recorded and
//   invoked to pin the register-time and fire-and-forget contracts.
// - Alarm creation is asserted as a POST-LOAD DELTA so unrelated load-time
//   alarm activity cannot destabilize the case.

const root = path.resolve(__dirname, '..');
const hostSetTimeout = setTimeout;

function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

function createDeferred() {
  let resolve;
  const promise = new Promise((res) => { resolve = res; });
  return { promise, resolve };
}

function bootstrap({ seedScanState = true, scanState = { results: [], status: 'idle' } } = {}) {
  const data = {};
  if (seedScanState) data.scanState = clone(scanState);
  const writes = [];
  const alarmCreates = [];
  const listenerHandles = { onInstalled: [], onStartup: [] };
  const consoleWarnCalls = [];
  const consoleErrorCalls = [];
  const order = [];
  const loadTimers = [];
  let loadDone = false;
  const chrome = {
    runtime: {
      lastError: null,
      getURL: (p) => `chrome-extension://test/${p}`,
      getManifest: () => ({ version: '9.67.1.0' }),
      onMessage: { addListener() {} },
      onInstalled: { addListener(fn) { listenerHandles.onInstalled.push(fn); } },
      onStartup: { addListener(fn) { listenerHandles.onStartup.push(fn); } }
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
    alarms: {
      create(name, info) { alarmCreates.push({ name: String(name), info: clone(info) }); },
      clear: async () => true,
      onAlarm: { addListener() {} }
    },
    notifications: { create: async () => {}, onClicked: { addListener() {} } }
  };
  const context = {
    chrome,
    crypto: require('node:crypto').webcrypto,
    console: {
      log() {},
      warn(...a) { consoleWarnCalls.push(a.map(String).join(' ')); },
      error(...a) { consoleErrorCalls.push(a.map(String).join(' ')); }
    },
    // Load-era timers are RECORDED, NOT FIRED: the v7.3 separated-audits
    // migration (setTimeout(…, 0) at background.js load) fires inside every
    // settle window and its callback closes over an IIFE-local binding that
    // cannot be spied — stack evidence in logs/phase-b-stray-stack.txt.
    // Chain assembly and every initialize step are timer-free (census +
    // dependency map), so dropping load-era timers is determinism-neutral
    // (same discipline as the family-3/4 timer caps, applied stricter).
    setTimeout: (fn, delay, ...args) => {
      const d = Number(delay) || 0;
      if (!loadDone) { loadTimers.push({ delay: d }); return 0; }
      if (d > 20) return 0;
      const t = hostSetTimeout(fn, Math.min(d, 10), ...args); t.unref?.(); return t;
    },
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
    + '\n;globalThis.__initTestHooksV0 = { SCAN_WATCHDOG_ALARM, AI_QUEUE_ALARM, STATE_KEY };';
  vm.runInContext(source, context, { filename: 'background.js' });
  loadDone = true; // load-era timers scheduled from here on are simply capped (>20ms dropped)
  assert.equal(typeof context.initialize, 'function', 'initialize must be exposed by background.js');
  const hooks = context.__initTestHooksV0;

  // Boot-dependency spies — order-tagged, resolved at call time.
  context.migrateLegacyDeploymentPresetA1 = async () => { order.push('migrateLegacyDeploymentPresetA1'); return null; };
  context.configureSidePanelLaunchV9610 = async () => { order.push('configureSidePanelLaunchV9610'); return null; };
  context.getAgencyOperatingSystemV62 = async () => { order.push('getAgencyOperatingSystemV62'); return null; };
  context.getLeadCommandAdminV63 = async () => { order.push('getLeadCommandAdminV63'); return null; };
  context.recoverScanIfNeeded = async (args) => { order.push('recoverScanIfNeeded'); return { args: clone(args) }; };
  context.recoverAiQueue = async () => { order.push('recoverAiQueue'); return null; };
  context.restorePlacesLiveRatingCacheV9559 = async () => { order.push('restorePlacesLiveRatingCacheV9559'); return null; };
  context.pauseOrphanedRunningAiJobs = async () => { order.push('pauseOrphanedRunningAiJobs'); return null; };
  context.ensureAiAutomationAlarmV61 = async () => { order.push('ensureAiAutomationAlarmV61'); return null; };
  context.getState = async () => { order.push('getState'); return { results: clone(bootstrap.getStateResults || []) }; };
  context.dispatchAiQueue = async () => { order.push('dispatchAiQueue'); if (bootstrap.dispatchBehavior === 'hang') return bootstrap.dispatchDeferred.promise; if (bootstrap.dispatchBehavior === 'reject') throw new Error('dispatch unavailable'); return null; };
  // Load-era stray: the v7.3 separated-audits migration is scheduled with
  // setTimeout(…, 0) at load (background.js migrateSeparatedAuditsV73) and
  // fires during every settle window regardless of which listener ran —
  // stack-proven outside the initialize chain. Neutralized so boot-order
  // assertions stay exact (same determinism discipline as the family-3/4
  // timer caps).
  context.migrateSeparatedAuditsV73 = async () => {};

  return {
    data, writes, alarmCreates, listenerHandles, consoleWarnCalls, consoleErrorCalls, order, context, hooks,
    loadTimers,
    scanState: () => clone(data.scanState),
    settle: () => new Promise((res) => hostSetTimeout(res, 25))
  };
}

const EXPECTED_ORDER = [
  'getState',                            // V9574 pre-step: backfillKeywordResearchWorkspacesV9574
  'getLeadCommandAdminV63',              // V63 pre-step
  'getAgencyOperatingSystemV62',         // V62 pre-step
  'migrateLegacyDeploymentPresetA1',     // original core, step 1
  'configureSidePanelLaunchV9610',       // step 2
  'ensureAiAutomationAlarmV61',          // step 6 (after the two storage/alarms steps)
  'recoverScanIfNeeded',                 // step 7
  'recoverAiQueue',                      // step 8
  'restorePlacesLiveRatingCacheV9559',   // step 9
  'pauseOrphanedRunningAiJobs',          // step 10
  'dispatchAiQueue'                      // step 11 (fire-and-forget)
];

// Other subsystems also register onInstalled/onStartup listeners, so the
// initialize listeners are located BEHAVIORALLY: each candidate index is
// invoked in a throwaway bootstrap and the one reproducing the exact boot
// order wins. Registration order is deterministic for a given source.
async function selectInitializeListener(kind) {
  const probe = bootstrap();
  const count = probe.listenerHandles[kind].length;
  assert.ok(count >= 1, `at least one ${kind} listener registered at load`);
  for (let i = 0; i < count; i++) {
    const t = bootstrap();
    try { t.listenerHandles[kind][i](); } catch { continue; }
    await t.settle();
    const match = t.order.length === EXPECTED_ORDER.length
      && EXPECTED_ORDER.every((step, j) => t.order[j] === step);
    if (match) return { index: i, count };
  }
  throw new Error(`initialize ${kind} listener not found among ${count} candidates`);
}

(async () => {
  const installListener = await selectInitializeListener('onInstalled');
  const startupListener = await selectInitializeListener('onStartup');

  // ── A. onInstalled boot: exact chain order V9574→V63→V62→original ──
  {
    const t = bootstrap();
    assert.ok(installListener.count >= 1, 'onInstalled listeners registered at load');
    assert.equal(typeof t.listenerHandles.onInstalled[installListener.index], 'function', 'initialize onInstalled registration is a function');
    t.listenerHandles.onInstalled[installListener.index]();
    await t.settle();
    assert.deepEqual(t.order, EXPECTED_ORDER, 'boot call order (V9574 backfill → V63 admin → V62 agency OS → core)');
    assert.deepEqual(t.order.filter((x) => x === 'recoverScanIfNeeded').length, 1, 'recoverScanIfNeeded runs once');
  }

  // ── B. Alarm creation delta: watchdog + ai-queue, periodInMinutes 1 ──
  {
    const t = bootstrap();
    const afterLoad = t.alarmCreates.length;
    t.listenerHandles.onInstalled[0]();
    await t.settle();
    const delta = t.alarmCreates.slice(afterLoad);
    assert.equal(delta.length, 2, 'initialize creates exactly two alarms');
    assert.equal(delta[0].name, t.hooks.SCAN_WATCHDOG_ALARM, 'first alarm is the scan watchdog');
    assert.equal(delta[1].name, t.hooks.AI_QUEUE_ALARM, 'second alarm is the ai queue');
    for (const a of delta) assert.deepEqual(a.info, { periodInMinutes: 1 }, 'each alarm has periodInMinutes 1');
  }

  // ── C. Missing state: original core seeds STATE_KEY ──
  {
    const t = bootstrap({ seedScanState: false });
    assert.equal(t.scanState(), undefined, 'precondition: no state stored');
    await t.context.initialize();
    await t.settle();
    const seeded = t.scanState();
    assert.equal(seeded != null && typeof seeded === 'object', true, 'state seeded by core');
    assert.equal(typeof seeded.updatedAt, 'number', 'seeded state carries updatedAt');
    const stateWrite = t.writes.find((w) => t.hooks.STATE_KEY in w);
    assert.ok(stateWrite, 'seed write persisted through chrome.storage.local.set');
  }

  // ── D. Existing state: never clobbered by the boot path ──
  {
    const t = bootstrap({ scanState: { status: 'running', updatedAt: 424242, results: [] } });
    await t.context.initialize();
    await t.settle();
    assert.equal(t.scanState().updatedAt, 424242, 'existing updatedAt untouched');
    assert.equal(t.scanState().status, 'running', 'existing status untouched');
    assert.equal(t.writes.some((w) => t.hooks.STATE_KEY in w), false, 'no state write when state exists');
  }

  // ── E. onStartup path: identical chain, startup flag true ──
  {
    const t = bootstrap();
    assert.ok(startupListener.count >= 1, 'onStartup listeners registered at load');
    t.listenerHandles.onStartup[startupListener.index]();
    await t.settle();
    assert.deepEqual(t.order, EXPECTED_ORDER, 'onStartup boots the same chain');
  }

  // ── F. dispatchAiQueue is fire-and-forget: hang and reject both tolerated ──
  {
    const t = bootstrap();
    bootstrap.dispatchBehavior = 'hang';
    bootstrap.dispatchDeferred = createDeferred();
    await t.context.initialize(); // must resolve while dispatch is still in flight
    assert.equal(t.order[t.order.length - 1], 'dispatchAiQueue', 'dispatch launched last');
    assert.equal(t.order.includes('pauseOrphanedRunningAiJobs'), true, 'pause step ran before dispatch launched');
    bootstrap.dispatchDeferred.resolve();
    await t.settle();
    bootstrap.dispatchBehavior = undefined;
  }
  {
    const t = bootstrap();
    bootstrap.dispatchBehavior = 'reject';
    await t.context.initialize(); // internal .catch(console.warn) swallows the rejection
    await t.settle();
    assert.equal(t.consoleWarnCalls.some((m) => m.includes('start failed')), true, 'dispatch rejection lands in the warn catch');
    assert.equal(t.consoleErrorCalls.length, 0, 'listener-level error catch not involved for direct calls');
    bootstrap.dispatchBehavior = undefined;
  }

  // ── G. Listener-level rejection isolation: chain failure → console.error, no crash ──
  {
    const t = bootstrap();
    const original = t.context.configureSidePanelLaunchV9610;
    t.context.configureSidePanelLaunchV9610 = async () => { throw new Error('side panel unavailable'); };
    t.listenerHandles.onInstalled[installListener.index]();
    await t.settle();
    t.context.configureSidePanelLaunchV9610 = original;
    assert.equal(t.consoleErrorCalls.length, 1, 'listener catch reports exactly one console.error');
    assert.equal(t.order.includes('ensureAiAutomationAlarmV61'), false, 'chain aborted at the failing step');
  }

  // ── H. Repeated invocation: full chain each time, no cross-call leakage ──
  {
    const t = bootstrap();
    await t.context.initialize();
    await t.context.initialize();
    await t.settle();
    assert.equal(t.order.length, EXPECTED_ORDER.length * 2, 'both invocations ran the full chain');
    for (const step of EXPECTED_ORDER) {
      assert.equal(t.order.filter((x) => x === step).length, 2, `step ran exactly twice: ${step}`);
    }
  }

  // ── I. Effective head is the composed chain (V9574 pre-step observable first) ──
  {
    const t = bootstrap();
    assert.equal(typeof t.context.initialize, 'function', 'head resolves to a function');
    await t.context.initialize();
    assert.equal(t.order[0], 'getState', 'head delegates through the V9574 backfill pre-step, not the bare original');
  }

  // ── J. Backfill write path: stored scans gain a provider-required workspace ──
  {
    const t = bootstrap();
    bootstrap.getStateResults = [{
      _mapsKey: 'k1', name: 'Lead k1', address: 'Vilnius, Lithuania',
      scanMeta: { capturedAt: 1710000000000, sources: [{ url: 'https://example.com' }] }
    }];
    await t.context.initialize();
    await t.settle();
    // saveState merges patches into the canonical state object — the write
    // lands under the STATE_KEY (scanState), not as a top-level results patch.
    const backfillWrite = t.writes.find((w) => {
      const state = w[t.hooks.STATE_KEY];
      return Array.isArray(state?.results) && state.results[0]?.keywordResearch;
    });
    assert.ok(backfillWrite, 'backfill persisted normalized results');
    assert.equal(backfillWrite[t.hooks.STATE_KEY].results[0].keywordResearch.status, 'provider-required', 'workspace is provider-required before research runs');
    bootstrap.getStateResults = undefined;
  }

  console.log('arch001-initialize-behavior: passed (A–J)');
})().catch((error) => {
  console.error('arch001-initialize-behavior: FAILED');
  console.error(error);
  process.exit(1);
});
