const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const recovery = read('extension-context-recovery.js');
const background = read('background.js');
const mapsToggle = read('maps-workspace-toggle-v9120.js');
const manifest = JSON.parse(read('manifest.json'));

assert.match(manifest.version, /^\d+\.\d+\.\d+\.\d+$/, 'context recovery must ship with the active runtime version');
assert.doesNotThrow(() => new vm.Script(recovery, { filename:'extension-context-recovery.js' }));

for (const page of ['sidepanel.html', 'dossier.html', 'lead-desk.html', 'launcher.html', 'artifact-view.html']) {
  const html = read(page);
  const recoveryIndex = html.indexOf('<script src="extension-context-recovery.js"></script>');
  const applicationIndex = html.search(/<script(?: type="module")? src="(?:mobile-zoom|launcher|phase-a1-runtime|lead-desk|dossier|artifact-view)\.js"><\/script>/);
  assert(recoveryIndex >= 0, `${page} must load the shared invalid-context guard`);
  assert(applicationIndex < 0 || recoveryIndex < applicationIndex, `${page} must recover before its application scripts execute`);
}

assert(/extension context invalidated\|context has been invalidated/i.test(recovery), 'the raw Chromium and Android-host errors must be recognized');
assert(recovery.includes('Your scans, reviews, settings and dossiers remain saved on this device.'), 'the recovery surface must explain that device-local work is preserved');
assert(recovery.includes('RELOAD_MARKER_V9151') && recovery.includes('12_000'), 'automatic reload must have a bounded loop guard');
assert(!/chrome\.storage\.(?:local|sync|session)\.clear\s*\(/.test(recovery), 'recovery must never erase stored work');
assert(background.includes('chrome.runtime.onInstalled.addListener'), 'a freshly installed worker must repair already-open extension tabs');
assert(background.includes('chrome.tabs.reload(tab.id)'), 'only extension-owned pages should reload into the new context');
assert(background.includes("files:['maps-workspace-toggle-v9120.js']"), 'Maps must retain its position while receiving a fresh mobile workspace control');
assert(mapsToggle.includes("const workspaceUrlV9151 = chrome.runtime.getURL('sidepanel.html?surface=mobile')"), 'Maps must cache the healthy workspace URL before an update');
assert(mapsToggle.includes("window.open(workspaceUrlV9151, '_blank', 'noopener')"), 'the Maps fallback must not call an invalidated runtime API');

const storageData = { preservedLead:{ id:'lead-1' } };
const sessionData = new Map();
const timers = [];
const appended = [];
let reloads = 0;
const button = { addEventListener() {}, focus() {} };
const documentElement = { setAttribute(name, value) { this[name] = value; } };
const document = {
  body: { appendChild(node) { appended.push(node); } },
  documentElement,
  getElementById(id) { return appended.find((node) => node.id === id) || null; },
  createElement() {
    return {
      id:'',
      innerHTML:'',
      setAttribute() {},
      querySelector(selector) { return selector.includes('button') || selector.includes('reload') ? button : null; }
    };
  },
  addEventListener() {}
};
const sandbox = {
  console,
  URL,
  Date,
  Error,
  Promise,
  document,
  location:{ href:'chrome-extension://context-test/sidepanel.html', reload() { reloads += 1; } },
  sessionStorage:{
    getItem(key) { return sessionData.get(key) || null; },
    setItem(key, value) { sessionData.set(key, String(value)); },
    removeItem(key) { sessionData.delete(key); }
  },
  setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; },
  addEventListener() {},
  dispatchEvent() {},
  CustomEvent:function CustomEvent(type, options) { this.type = type; this.detail = options?.detail; },
  chrome:{
    runtime:{
      id:'context-test',
      getURL:(pathValue = '') => `chrome-extension://context-test/${pathValue}`,
      getManifest:() => ({ version:'9.17.2.0' }),
      sendMessage:async () => { throw new Error('Extension context invalidated.'); },
      getPlatformInfo:async () => ({ os:'android' })
    },
    storage:{
      local:{ async get() { return { ...storageData }; }, async set(value) { Object.assign(storageData, value); }, async remove() {} },
      session:{}, sync:{}, managed:{}
    },
    tabs:{}, windows:{}
  }
};
sandbox.globalThis = sandbox;
vm.runInContext(recovery, vm.createContext(sandbox), { filename:'extension-context-recovery.js' });

(async () => {
  await assert.rejects(
    sandbox.chrome.runtime.sendMessage({ type:'test-invalidated-context' }),
    (error) => error?.name === 'GrowthOsExtensionReloadRequired'
  );
  assert.equal(documentElement['data-growth-os-context'], 'invalidated', 'the stale page must enter an explicit recovery state');
  assert.equal(appended.length, 1, 'one touch-safe recovery surface must be mounted');
  assert(timers.some((timer) => timer.delay === 650), 'one bounded automatic reload must be scheduled');
  assert.deepEqual(storageData, { preservedLead:{ id:'lead-1' } }, 'existing device-local records must remain byte-for-byte untouched');
  timers.find((timer) => timer.delay === 650)?.fn();
  assert.equal(reloads, 1, 'the old extension page must reload exactly once in this recovery attempt');
  console.log('extension-context-recovery-v9151: passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
