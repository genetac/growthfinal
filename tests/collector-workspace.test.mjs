import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createBrowserWorkspace, mapsPageKind } from '../collector/browser-workspace.mjs';
import { createMapsBrowserCollector, waitForMapsConsent } from '../collector/maps-browser.mjs';
import { createCollectorServer } from '../collector/server.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
import { configureTestDb } from './helpers/stub-db.mjs';

registerHooks({ resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); } });
const shim = createD1Shim({ enforceD1Limits: true });
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
configureTestDb(shim);
const browserRoute = await import('../app/api/discovery/browser/route.ts');
const researchRoute = await import('../app/api/research-requests/route.ts');
const { standaloneDiscoveryStatus } = await import('../lib/standalone-discovery.ts');
const { ensureWorkspaceIdentity } = await import('../lib/product-data.ts');
const originalFetch = globalThis.fetch;
const owner = 'maps-workspace@growth-os.local', token = 'synthetic-browser-workspace-token-not-a-secret';
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = owner;
process.env.GROWTH_OS_REQUIRE_AUTH = 'false';
process.env.GROWTH_OS_LOCAL = 'true';

function fakePage(address = 'https://consent.google.com/m?continue=maps') {
  let url = address, closed = false;
  const inputs = [];
  return {
    inputs, setUrl: value => { url = value; }, url: () => url, isClosed: () => closed, close: () => { closed = true; },
    locator: () => ({ count: async () => 0 }), viewportSize: () => ({ width: 1280, height: 900 }),
    screenshot: async () => Buffer.from('controlled-jpeg-fixture'), waitForTimeout: async () => {},
    mouse: { click: async (x,y) => { inputs.push(['click',x,y]); }, move: async (x,y) => { inputs.push(['move',x,y]); }, wheel: async (_,deltaY) => { inputs.push(['scroll',deltaY]); } },
    keyboard: { press: async key => { inputs.push(['key',key]); }, insertText: async text => { inputs.push(['text',text]); } },
  };
}
const frameRequest = () => new Request('http://localhost/api/discovery/browser');
const inputRequest = (body, headers = {}) => new Request('http://localhost/api/discovery/browser', { method: 'POST', headers: { 'content-type': 'application/json', 'x-growth-os-browser': 'workspace', origin: 'http://localhost', ...headers }, body: JSON.stringify(body) });
async function withCollector(options, run) {
  const server = createCollectorServer({ token, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.GROWTH_OS_COLLECTOR_URL = 'http://127.0.0.1:' + server.address().port;
  process.env.GROWTH_OS_COLLECTOR_TOKEN = token;
  try { await run(process.env.GROWTH_OS_COLLECTOR_URL); }
  finally { delete process.env.GROWTH_OS_COLLECTOR_URL; delete process.env.GROWTH_OS_COLLECTOR_TOKEN; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('the live view exposes only the dedicated public Maps / consent / verification pages', async () => {
  const page = fakePage(); let current = null;
  const workspace = createBrowserWorkspace({ getPage: () => current });
  assert.equal((await workspace.frame()).ready, false);
  current = page;
  const frame = await workspace.frame(); assert.equal(frame.kind, 'consent'); assert.equal(frame.controllable, true); assert.match(frame.image, /^data:image\/jpeg;base64,/);
  for (const address of ['https://accounts.google.com/', 'https://www.google.com/search?q=private', 'https://www.google.com.evil.example/maps', 'file:///private', 'http://www.google.com/maps', 'https://wolt.com/']) {
    page.setUrl(address); assert.equal(mapsPageKind(address), 'unavailable'); assert.equal((await workspace.frame()).ready, false);
    await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'key', key: 'Enter' }), /page changed/);
  }
  assert.deepEqual(page.inputs, []);
});
test('manual input is bounded, navigation-bound, and locked while listings are being read', async () => {
  const page = fakePage(); let collecting = true;
  const workspace = createBrowserWorkspace({ getPage: () => page, isCollecting: () => collecting });
  let frame = await workspace.frame();
  await workspace.input({ frameId: frame.frameId, action: 'click', x: 100, y: 200 });
  assert.deepEqual(page.inputs[0], ['click',100,200]);
  page.setUrl('https://www.google.com/maps/search/synthetic');
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'click', x: 100, y: 200 }), /page changed/);
  frame = await workspace.frame(); assert.equal(frame.controllable, false);
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'key', key: 'Enter' }), /reading listings/);
  collecting = false; frame = await workspace.frame();
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'click', x: -1, y: 200 }), /inside/);
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'scroll', x: 10, y: 10, deltaY: 99999 }), /scroll/);
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'text', text: 'x'.repeat(501) }), /500/);
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'key', key: 'F12' }), /Unsupported/);
  await assert.rejects(workspace.input({ frameId: frame.frameId, action: 'navigate', url: 'http://private/' }), /Unknown/);
  await workspace.input({ frameId: frame.frameId, action: 'text', text: 'Synthetic Restaurant' });
  await workspace.input({ frameId: frame.frameId, action: 'key', key: 'Enter' });
  assert.deepEqual(page.inputs.slice(1), [['text','Synthetic Restaurant'],['key','Enter']]);
});
test('consent is never chosen automatically; an explicit user choice resumes the waiting search', async () => {
  const page = fakePage(); const progress = []; let elapsed = 0;
  page.waitForTimeout = async ms => { elapsed += ms; page.setUrl('https://www.google.com/maps/search/synthetic'); };
  assert.equal(await waitForMapsConsent(page, { deadline: 85000, now: () => elapsed, onProgress: value => progress.push(value) }), null);
  assert.equal(progress[0].stage, 'waiting-consent'); assert.equal(progress[1].stage, 'opening'); assert.deepEqual(page.inputs, []);
});
test('unanswered consent remains recoverable and is never recorded as an observed empty search', async () => {
  const page = fakePage(); let elapsed = 0; page.waitForTimeout = async ms => { elapsed += ms; };
  const result = await waitForMapsConsent(page, { deadline: 85000, now: () => elapsed, onProgress: () => {} });
  assert.equal(result.status, 'action-required'); assert.match(result.detail, /Continue saved search/); assert.equal(result.emptyObserved, undefined); assert.equal(elapsed,45000); assert.deepEqual(page.inputs,[]);
  await assert.rejects(waitForMapsConsent(page, { deadline: 85000, now: () => 0, onProgress: () => {}, signal: AbortSignal.abort() }), /abort/i);
});
test('the actual collector keeps the search alive for a manual consent choice and reuses the same open Maps page', async () => {
  const page = fakePage('about:blank'); let navigationCount = 0, entered;
  const waiting = new Promise(resolve => { entered = resolve; });
  page.goto = async () => { navigationCount++; page.setUrl('https://consent.google.com/m?continue=maps'); };
  page.waitForFunction = async () => {};
  page.waitForTimeout = ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 5)));
  page.locator = selector => ({ count: async () => selector === 'h1.DUwDvf' ? 1 : 0, innerText: async () => 'Synthetic profile' });
  page.evaluate = async reader => reader.name === 'readMapsSearchResults' ? [] : { name: 'Synthetic Resumed Profile', mapsUrl: page.url(), observedAt: new Date().toISOString() };
  page.mouse.click = async () => { page.setUrl('https://www.google.com/maps/place/synthetic-resumed-profile'); };
  const context = { pages: () => [page], on: () => {}, close: async () => page.close() };
  const collector = createMapsBrowserCollector({ launchContext: async (_profile, options) => { assert.equal(options.headless, true); return context; } });
  try {
    const pending = collector.collect({ textQuery: 'Synthetic', onProgress: progress => { if (progress.stage === 'waiting-consent') entered(); } });
    await waiting;
    const frame = await collector.frame(); assert.equal(frame.kind, 'consent'); assert.equal(frame.controllable,true);
    await collector.input({ frameId: frame.frameId, action:'click', x:100,y:200 });
    const result = await pending; assert.equal(result.status,'complete'); assert.equal(result.candidates[0].name,'Synthetic Resumed Profile'); assert.equal(navigationCount,1);
    const open = await collector.collect({ textQuery:'Synthetic',sourceMode:'current-view' }); assert.equal(open.status,'complete'); assert.equal(navigationCount,1,'Continue must not replace the user’s current Maps view');
  } finally { await collector.close(); }
});
test('actual app routes proxy frames and controls over authenticated HTTP without exposing the collector token', async () => {
  const page = fakePage(), workspace = createBrowserWorkspace({ getPage: () => page });
  await withCollector({ collect: async () => ({ status: 'action-required', candidates: [] }), ...workspace }, async origin => {
    const status = await standaloneDiscoveryStatus(true); assert.equal(status.workspaceView,true);
    assert.equal((await fetch(origin+'/v1/browser/frame')).status,401);
    assert.equal((await fetch(origin+'/v1/browser/frame',{headers:{authorization:'Bearer '+token,origin:'https://foreign.example'}})).status,403);
    const response = await browserRoute.GET(frameRequest()), frame = await response.json(); assert.equal(response.status,200); assert.equal(frame.kind,'consent'); assert.match(response.headers.get('cache-control'), /no-store/); assert.ok(!JSON.stringify(frame).includes(token));
    const input = await browserRoute.POST(inputRequest({ frameId:frame.frameId,action:'click',x:30,y:40,authorization:'should-not-forward',url:'http://private/' })); assert.equal(input.status,200); assert.deepEqual(page.inputs,[['click',30,40]]);
    for (const headers of [{ 'x-growth-os-browser':'' }, { origin:'https://foreign.example' }, { 'sec-fetch-site':'cross-site' }]) assert.equal((await browserRoute.POST(inputRequest({ frameId:frame.frameId,action:'key',key:'Enter' },headers))).status,400);
    assert.equal(page.inputs.length,1);
  });
});
test('hosted mode, viewers, admins and scoped members cannot read or control the server-global browser', async () => {
  let calls=0;
  await withCollector({ collect: async()=>({}), frame:async()=>{calls++;return {ready:false};},input:async()=>({ok:true}) }, async () => {
    process.env.GROWTH_OS_LOCAL='false';assert.equal((await browserRoute.GET(frameRequest())).status,400);assert.equal(calls,0);process.env.GROWTH_OS_LOCAL='true';
    const workspace=await ensureWorkspaceIdentity(owner), at=new Date().toISOString();
    shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[\"*\"]','active','test',?,?)").run('browser_viewer',workspace.id,'browser-viewer@example.com',at,at);
    process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='browser-viewer@example.com';
    try { for (const role of ['viewer','admin','member']) { shim.sqlite.prepare('UPDATE workspace_members SET role=? WHERE id=?').run(role,'browser_viewer'); assert.equal((await browserRoute.GET(frameRequest())).status,400); } assert.equal(calls,0); }
    finally { process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner; }
  });
});
test('Continue reads the existing collector view through the durable discovery gate and still requires identity approval', async () => {
  const sourceModes=[];
  await withCollector({ collect: async ({sourceMode}) => { sourceModes.push(sourceMode); return sourceMode==='search' ? {status:'action-required',candidates:[],detail:'Consent needs a choice.'} : {status:'complete',candidates:[{name:'Synthetic Open View',mapsUrl:'https://www.google.com/maps/place/synthetic-open-view',observedAt:new Date().toISOString()}]}; } }, async () => {
    const post=async body=>{const response=await researchRoute.POST(new Request('http://localhost/api/research-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));assert.equal(response.status,200);return(await response.json()).request;};
    await post({operation:'create',id:'browser-consent-resume',mode:'business',business:'Synthetic'});
    let request=await post({operation:'discover',requestId:'browser-consent-resume',revision:1});assert.equal(request.discovery_state,'action-required');assert.equal(request.jobs.length,0);
    request=await post({operation:'discover',requestId:request.id,revision:1,retry:true,sourceMode:'current-view'});assert.equal(request.discovery_state,'candidates');assert.equal(request.candidates[0].observation.name,'Synthetic Open View');assert.equal(request.jobs.length,0);assert.equal(request.identity_state,'unconfirmed');assert.deepEqual(sourceModes,['search','current-view']);
    request=await post({operation:'confirm-candidate',requestId:request.id,revision:1,businessId:request.candidates[0].id});assert.equal(request.jobs.length,1);assert.equal(request.identity_state,'confirmed');
  });
});
test('the workspace proxy refuses credential-bearing redirects rather than forwarding credentials', async () => {
  process.env.GROWTH_OS_COLLECTOR_URL='https://collector.example';process.env.GROWTH_OS_COLLECTOR_TOKEN=token;
  let calls=0;globalThis.fetch=async(_url,options)=>{calls++;assert.equal(options.redirect,'manual');return new Response('',{status:307,headers:{location:'https://foreign.example/'}});};
  try {const response=await browserRoute.GET(frameRequest());assert.equal(response.status,400);assert.match((await response.json()).error,/redirect.*not followed/);assert.equal(calls,1);}
  finally {globalThis.fetch=originalFetch;delete process.env.GROWTH_OS_COLLECTOR_URL;delete process.env.GROWTH_OS_COLLECTOR_TOKEN;}
});
