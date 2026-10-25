// Shared real app/Scout acquisition, with an isolated empty workspace backend.
// No candidate seeds, Maps interception, identity approval or paid enrichment.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inspectMapsPage } from './maps-readiness.mjs';

export async function startIsolatedBackend(root) {
  const child = fork(path.join(root, 'tests/browser/fixture-server.mjs'), [], { cwd: root, silent: true, windowsHide: true });
  let log = '';
  child.stdout.on('data', b => { log += b; }); child.stderr.on('data', b => { log += b; });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Isolated workspace did not start: ' + log)), 15000);
      child.once('message', value => { clearTimeout(timer); resolve(value.port); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(Error(`Isolated workspace exited ${code}: ${log}`)); });
    });
    const origin = `http://127.0.0.1:${port}`;
    // Initialize the real runtime schema before failure/statistics reads. The
    // migration-only fixture DB does not yet have runtime-added scan columns.
    const initialized = await fetch(origin + '/api/workspace', { signal: AbortSignal.timeout(15000) });
    if (!initialized.ok) throw Error(`Isolated workspace initialization failed: ${await initialized.text()}`);
    await initialized.arrayBuffer();
    return { origin, close: () => { if (child.connected) child.disconnect(); if (child.exitCode === null) child.kill(); }, log: () => log };
  } catch (error) { child.kill(); throw error; }
}

export async function runBoundedLookup({ context, extensionId, backendOrigin, appOrigin, output, readiness, sourceMode = 'LIVE_MAPS' }) {
  mkdirSync(output, { recursive: true });
  const report = { startedAt: new Date().toISOString(), sourceMode, backend: 'isolated empty workspace; real lookup preparation service', origin: appOrigin, extensionId, readiness, input: { business: 'Alma Chaab', country: 'Lithuania', city: 'Kėdainiai' }, state: 'NOT_EXECUTED', candidates: [], runtimeEvents: [] };
  const watch = page => {
    page.on('pageerror', error => report.runtimeEvents.push({ type: 'pageerror', error: error.message }));
    page.on('requestfailed', request => report.runtimeEvents.push({ type: 'requestfailed', url: request.url(), failure: request.failure() }));
  };
  context.pages().forEach(watch); context.on('page', watch);
  const workspaceApi = url => url.origin === new URL(appOrigin).origin && url.pathname.startsWith('/api/');
  const guard = async route => {
    const request = route.request(), url = new URL(request.url());
    let operation; try { operation = request.postDataJSON()?.operation; } catch { /* Non-JSON writes are denied. */ }
    const discoveryWrite = request.method() === 'POST' && url.pathname === '/api/research-requests' && ['create', 'state', 'capture', 'select', 'cancel-discovery', 'discover-website'].includes(operation);
    if (request.method() !== 'GET' && !discoveryWrite) {
      report.runtimeEvents.push({ type: 'blocked-mutation', path: url.pathname });
      await route.fulfill({ status: 403, json: { error: 'Identity confirmation is required; live research is not authorized.' } }); return;
    }
    const response = await fetch(backendOrigin + url.pathname + url.search, { method: request.method(), headers: { 'content-type': 'application/json' }, ...(request.method() === 'POST' ? { body: request.postData() } : {}) });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
  };
  await context.route(workspaceApi, guard);
  try {
    assert.equal(readiness.state, 'MAPS_READY', 'Actual Maps interface must be verified before discovery');
    const page = await context.newPage();
    await page.goto(appOrigin + '/research');
    await page.getByLabel('Business query', { exact: true }).fill(report.input.business);
    await page.getByLabel('City hint').fill(report.input.city);
    await page.getByLabel('Country hint').fill(report.input.country);
    report.state = 'SEARCHING';
    await page.getByRole('button', { name: 'Discover candidates', exact: true }).click();
    await page.getByRole('button', { name: 'Discover candidates', exact: true }).waitFor({ state: 'visible', timeout: 45000 });
    const response = await page.evaluate(extensionId => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Scout lookup receipt timed out')), 15000);
      chrome.runtime.sendMessage(extensionId, { type: 'growth-os-get-business-lookup-v9160' }, response => {
        clearTimeout(timer); if (chrome.runtime.lastError) reject(Error(chrome.runtime.lastError.message)); else resolve(response);
      });
    }), extensionId);
    if (!response?.ok) throw Error(response?.error || 'Scout returned no lookup receipt');
    report.lookup = response.lookup;
    const observedAt = new Date(response.lookup?.updatedAt || Date.now()).toISOString();
    report.candidates = (response.lookup?.candidates || []).map(candidate => ({ ...candidate, observedAt: candidate.observedAt || observedAt, observationTimeSource: 'Scout lookup completion', websiteState: candidate.website ? 'observed-url-unverified' : 'unknown' }));
    if (report.candidates.length) {
      assert.ok(report.candidates.every(c => !c.identityLocked && !c.operatorApproved && c.researchStatus === 'not-run'));
      assert.equal(await page.getByRole('button', { name: 'Select candidate', exact: true }).count(), report.candidates.length);
      const persisted = await fetch(backendOrigin + '/api/research-requests').then(r => r.json());
      const request = persisted.requests?.[0];
      assert.equal(request?.identity_state, 'unconfirmed'); assert.equal(request.jobs.length, 0);
      assert.equal(request.candidates.length, report.candidates.length);
      report.requestId = request.id;
      report.candidates = request.candidates.map(c => ({ ...c.observation, businessId: c.id, identityLocked: false, operatorApproved: false, researchStatus: 'not-run' }));
      report.state = 'AWAITING_IDENTITY_CONFIRMATION';
    } else {
      const sources = await Promise.all(context.pages().map(p => inspectMapsPage(p)));
      const consent = sources.find(s => s.state === 'CONSENT_REQUIRED');
      const denied = sources.find(s => s.state === 'NETWORK_FAILED' || s.state === 'VERIFICATION_REQUIRED');
      if (consent || denied) { report.state = (consent || denied).state; report.error = 'Source requires operator action; no candidates acquired'; }
      else if (response.lookup?.status === 'no-results' && sources.some(s => s.state === 'MAPS_READY' && /no results found|couldn['’]t find|could not find|nerasta|jokių rezultatų/i.test(s.text))) report.state = 'NO_MATCHING_OBSERVED_RESULTS';
      else throw Error('No candidates and no explicit empty Maps result observed; source acquisition is unverified');
    }
  } catch (error) { report.error = error.message; report.state = 'BLOCKED_OR_FAILED'; }
  finally {
    report.backendState = await fetch(backendOrigin + '/fixture/stats').then(r => r.json()).catch(error => ({ error: error.message }));
    if (!Array.isArray(report.backendState.scans) || !Array.isArray(report.backendState.businesses) || report.backendState.scans.length || report.backendState.businesses.some(b => b.status !== 'pending-approval') || report.backendState.researchJobs?.length || report.backendState.calls?.some(c => c.path === '/api/actions' || c.path === '/api/scan/intake')) {
      report.state = 'BLOCKED_OR_FAILED'; report.error = 'Isolated workspace mutation invariant failed';
    }
    report.finishedAt = new Date().toISOString(); report.pages = [];
    for (const [index, page] of context.pages().entries()) {
      if (page.isClosed()) continue;
      report.pages.push({ url: page.url(), observedAt: new Date().toISOString(), text: await page.locator('body').innerText({ timeout: 2000 }).catch(() => 'Unavailable') });
      await page.screenshot({ path: path.join(output, `page-${index}.png`), fullPage: true }).catch(() => {});
      writeFileSync(path.join(output, `page-${index}.html`), await page.content().catch(() => 'Unavailable'));
    }
    writeFileSync(path.join(output, 'discovery.json'), JSON.stringify(report, null, 2));
    // Keep the guard installed while the operator views the picker. Research stays blocked.
  }
  return report;
}
