const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const appPath = [
  path.join(root, 'app/growth-os-app.tsx'),
  path.resolve(root, '../app/growth-os-app.tsx'),
  path.resolve(root, '../../../app/growth-os-app.tsx'),
].find((candidate) => fs.existsSync(candidate));
assert.ok(appPath, 'growth-os-app.tsx must be reachable from the release or extension test tree');
const app = fs.readFileSync(appPath, 'utf8');

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((marker) => background.indexOf(marker)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const ends = [background.indexOf('\nfunction ', start + 1), background.indexOf('\nasync function ', start + 1)].filter((index) => index > start);
  return background.slice(start, ends.length ? Math.min(...ends) : background.length);
}

test('reads website hours and explicit online-order actions as separate observations', () => {
  const body = 'Alma Chaab\nMonday 11:00–22:00\nOrder online';
  const orderLink = {
    href:'https://almachaab.lt/order',
    textContent:'Order online',
    getAttribute(name) { return name === 'href' ? this.href : ''; },
  };
  const document = {
    title:'Alma Chaab',
    body:{ innerText:body, textContent:body },
    documentElement:{ innerText:body, textContent:body },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === 'a[href]') return [orderLink];
      if (selector === 'button, [role="button"], form[action]') return [];
      return [];
    },
  };
  const context = { document, location:{ href:'https://almachaab.lt/' }, Date, Set, Map, URL, console };
  vm.createContext(context);
  vm.runInContext(declaration('extractBusinessResearchSourcePageV9160'), context);
  const page = context.extractBusinessResearchSourcePageV9160();
  assert.ok(Array.from(page.openingHours).some((value) => /Monday 11:00/.test(value)));
  assert.equal(page.onlineOrderingObserved, true);
  assert.deepEqual(Array.from(page.orderLinks, (entry) => entry.url), ['https://almachaab.lt/order']);
  assert.equal(page.reservationObserved, false);
});

test('turns only missing Maps, company, social and website pieces into focused offers', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(declaration('businessResearchGapAnalysisV9172'), context);
  const analysis = context.businessResearchGapAnalysisV9172(
    { address:'Didžioji g. 25, Kėdainiai', phone:'', hours:'', website:'https://almachaab.lt/' },
    { phones:[], managers:[{ value:'Irina Eid' }], directors:[], founders:[], owners:[], socialProfiles:[{ value:'https://www.instagram.com/almachaab/' }] },
    { url:'https://almachaab.lt/', status:'matched', hoursObserved:false, onlineOrderingObserved:false, reservationObserved:false },
    { url:'https://rekvizitai.vz.lt/imone/chaab/' },
  );
  const ids = Array.from(analysis.missing, (gap) => gap.id);
  assert.ok(ids.includes('maps-phone'));
  assert.ok(ids.includes('maps-hours'));
  assert.ok(ids.includes('facebook'));
  assert.ok(ids.includes('website-hours'));
  assert.ok(ids.includes('website-conversion'));
  assert.ok(!ids.includes('maps-address'));
  assert.ok(!ids.includes('registry-match'));
  assert.ok(!ids.includes('decision-maker'));
  assert.ok(!ids.includes('instagram'));
  assert.ok(analysis.missing.every((gap) => gap.offer));
});

test('navigates the existing Google result tab to Rekvizitai instead of creating another tab', async () => {
  let creates = 0;
  const updates = [];
  const removed = [];
  const page = { finalUrl:'https://rekvizitai.vz.lt/imone/chaab/', fieldRows:[{ label:'Įmonės kodas', value:'307075624' }], contactLinks:[] };
  const context = {
    Date, Math, Set,
    activeWorkerTabs:new Set([81]),
    chrome:{ tabs:{
      async update(id, patch) { updates.push({ id, patch }); return { id }; },
      async create() { creates += 1; return { id:82 }; },
    } },
    businessLookupTextV9130(value) { return String(value || '').trim(); },
    businessLookupIsRekvizitaiV9161() { return true; },
    async waitForBusinessLookupTabV9150() {},
    async sleep() {},
    extractBusinessResearchSourcePageV9160() {},
    async executeScriptWithMobileRetryV9680() { return [{ frameId:0, result:page }]; },
    mergeBusinessResearchPageFragmentsV9168() { return page; },
    businessResearchRekvizitaiPageReadyV9168() { return true; },
    async extensionPlatformV9680() { return { isAndroid:false }; },
    async closeTab(id) { removed.push(id); context.activeWorkerTabs.delete(id); },
  };
  vm.createContext(context);
  vm.runInContext(declaration('readBusinessResearchSourceV9160'), context);
  const result = await context.readBusinessResearchSourceV9160(
    { url:'https://rekvizitai.vz.lt/imone/chaab/' },
    { reuseTabId:81, active:true },
  );
  assert.equal(result.status, 'observed');
  assert.equal(creates, 0);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].id, 81);
  assert.equal(updates[0].patch.url, 'https://rekvizitai.vz.lt/imone/chaab/');
  assert.equal(updates[0].patch.active, true);
  assert.deepEqual(removed, [81]);
});

test('ships the one-page registry, URL-only social and two-page fallback limits in Scout lead surfaces', () => {
  assert.match(background, /const registryRootQueue = allRegistryRoots\.slice\(0, registryCandidateLimitV1250\)/);
  assert.match(background, /rekvizitaiCandidateLimit/);
  assert.match(background, /const sourceQueue = \[\]/);
  assert.match(background, /Promise\.allSettled\(\[websiteTask, socialTask\]\)/);
  assert.match(background, /reuseTabId:registryLocatorTabId/);
  assert.match(background, /slice\(0, registrySelection \? 0 : 2\)/);
  assert.match(background, /sourceType:'social'.*readStatus:'snippet-only'/s);
  for (const surface of [sidepanel, dossier]) {
    assert.match(surface, /Missing pieces & focused offer/);
    assert.match(surface, /Hours on Maps website/);
    assert.match(surface, /Orders through website/);
  }
});
