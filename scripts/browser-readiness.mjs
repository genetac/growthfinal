import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const run = process.env.GROWTH_OS_VERIFICATION_DIR || (existsSync(join(root, 'artifacts/verification/active-run.txt'))
  ? readFileSync(join(root, 'artifacts/verification/active-run.txt'), 'utf8').trim() : 'artifacts/verification/browser-readiness');
const output = resolve(root, run); mkdirSync(output, { recursive: true });
const stages = ['node-package', 'browser-binary', 'browser-control', 'extension-loading', 'scout-worker', 'extension-pages', 'app-origin', 'readiness-handshake'];
const report = { startedAt: new Date().toISOString(), node: process.version, liveSourcesVerified: false, stages: stages.map(name => ({ name, status: 'NOT_RUN' })), events: [] };
let stage, browser, context, profile;
const save = () => writeFileSync(join(output, 'browser-readiness.json'), JSON.stringify(report, null, 2));
const begin = name => { stage = report.stages.find(item => item.name === name); stage.status = 'RUNNING'; save(); };
const pass = detail => { stage.status = 'PASS'; stage.detail = detail; save(); };
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const expectedId = [...createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest().subarray(0, 16)]
  .map(byte => String.fromCharCode(97 + (byte >> 4), 97 + (byte & 15))).join('');
try {
  begin('node-package');
  const { chromium } = await import('@playwright/test');
  report.playwright = JSON.parse(readFileSync(join(root, 'node_modules/@playwright/test/package.json'), 'utf8')).version;
  pass(report.playwright);
  begin('browser-binary');
  if (!existsSync(chromium.executablePath())) throw new Error(`Matching Chromium is missing: ${chromium.executablePath()}. Run npx.cmd playwright install chromium.`);
  pass(chromium.executablePath());
  begin('browser-control');
  browser = await chromium.launch({ channel: 'chromium', headless: true });
  const deterministic = await browser.newContext();
  await deterministic.tracing.start({ screenshots: true, snapshots: true });
  const plain = await deterministic.newPage();
  await plain.setContent('<button id="probe">Control probe</button><output id="result">waiting</output><script>document.querySelector("button").onclick=()=>document.querySelector("output").textContent="controlled"</script>');
  await plain.locator('#probe').click();
  if (await plain.locator('#result').textContent() !== 'controlled') throw new Error('Deterministic browser control failed');
  await plain.screenshot({ path: join(output, 'browser-control.png') });
  await deterministic.tracing.stop({ path: join(output, 'browser-control-trace.zip') });
  report.chromium = browser.version();
  await browser.close(); browser = null; pass(report.chromium);
  begin('extension-loading');
  const profileRoot = join(root, '.growth-os-browser-profile'); mkdirSync(profileRoot, { recursive: true });
  profile = mkdtempSync(join(profileRoot, 'readiness-'));
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: process.env.GROWTH_OS_BROWSER_HEADLESS !== '0',
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  const watch = page => {
    page.on('pageerror', error => report.events.push({ type: 'pageerror', text: error.message }));
    page.on('console', message => { if (message.type() === 'error') report.events.push({ type: 'console-error', text: message.text() }); });
    page.on('requestfailed', request => report.events.push({ type: 'requestfailed', url: request.url().split('?')[0], failure: request.failure() }));
  };
  context.pages().forEach(watch); context.on('page', watch);
  await context.tracing.start({ screenshots: true, snapshots: true });
  pass({ absoluteSource: root, expectedId, profile });
  begin('scout-worker');
  const matches = worker => worker.url() === `chrome-extension://${expectedId}/background.js`;
  const worker = context.serviceWorkers().find(matches) || await context.waitForEvent('serviceworker', { predicate: matches, timeout: 20000 });
  worker.on('console', message => report.events.push({ type: 'worker-console', text: message.text() }));
  // Reuse the handle across normal MV3 idle suspension; no second worker event is required.
  const identity = await worker.evaluate(() => ({ id: chrome.runtime.id, manifest: chrome.runtime.getManifest() }));
  if (identity.id !== expectedId || identity.manifest.version !== manifest.version) throw new Error('Loaded Scout does not match the intended root source');
  const appSource = readFileSync(join(root, 'app/research/research-workspace.tsx'), 'utf8');
  if (!appSource.includes(expectedId)) throw new Error('App bridge ID differs from the manifest-key-derived Scout ID');
  pass({ id: identity.id, version: identity.manifest.version });
  begin('extension-pages');
  for (const name of ['sidepanel', 'dossier', 'lead-desk']) {
    const page = await context.newPage(); const start = report.events.length;
    await page.goto(`chrome-extension://${expectedId}/${name}.html`);
    await page.locator('body').waitFor();
    if (!(await page.locator('body').innerText()).trim()) throw new Error(`${name} rendered no content`);
    await page.screenshot({ path: join(output, `extension-${name}.png`), fullPage: true });
    if (report.events.slice(start).some(event => ['pageerror', 'console-error'].includes(event.type))) throw new Error(`${name} emitted runtime errors; inspect browser-readiness.json`);
    await page.close();
  }
  pass('Three extension pages rendered');
  begin('app-origin');
  const origin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4173';
  const target = new URL(origin);
  // A running preview can belong to a different checkout. Never certify that
  // preview as the local working tree merely because its app returns HTTP 200.
  if (['localhost', '127.0.0.1'].includes(target.hostname)) {
    const served = await fetch(`${target.origin}/app/commercial-workspace.tsx?raw`);
    const raw = (await served.text()).match(/^export default ("(?:[^"\\]|\\.)*");\s*$/s);
    if (!served.ok || !raw || JSON.parse(raw[1]) !== readFileSync(join(root, 'app/commercial-workspace.tsx'), 'utf8')) {
      throw new Error(`Development server ${target.origin} does not serve this repository's current commercial workspace. Start this checkout on an unused port and set GROWTH_OS_TEST_URL.`);
    }
    report.serverSourceVerified = true;
  }
  const permitted = manifest.externally_connectable.matches.some(pattern => {
    const allowed = new URL(pattern.replace('*', ''));
    return allowed.protocol === target.protocol && allowed.hostname === target.hostname;
  });
  if (!permitted) throw new Error(`App origin ${target.origin} is not permitted for external messaging`);
  const page = await context.newPage();
  const response = await page.goto(`${target.origin}/app?view=scan`);
  if (!response?.ok()) throw new Error(`App returned HTTP ${response?.status()}`);
  pass({ origin: target.origin, httpStatus: response.status() });
  begin('readiness-handshake');
  const handshake = await page.evaluate(extensionId => new Promise((accept, reject) => {
    const timer = setTimeout(() => reject(new Error('Scout handshake timed out')), 15000);
    if (!globalThis.chrome?.runtime?.sendMessage) { clearTimeout(timer); reject(new Error('Chrome external messaging is unavailable')); return; }
    chrome.runtime.sendMessage(extensionId, { type: 'growth-os-ping-v9640' }, response => {
      clearTimeout(timer);
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message)); else accept(response);
    });
  }), expectedId);
  if (!handshake?.ok || handshake.extensionId !== expectedId) throw new Error('Real Scout handshake returned no matching readiness receipt');
  // Retain readiness only; do not export the operator's stored business state.
  pass({ ok: handshake.ok, extensionId: handshake.extensionId, version: handshake.version });
  report.status = 'PASS';
} catch (error) {
  if (stage) { stage.status = 'BLOCKED'; stage.error = String(error.stack || error); }
  report.status = 'BLOCKED'; process.exitCode = 1;
} finally {
  if (context) {
    for (const [index, page] of context.pages().entries()) {
      if (!page.isClosed()) await page.screenshot({ path: join(output, `readiness-final-${index}.png`) }).catch(() => {});
    }
    await context.tracing.stop({ path: join(output, 'extension-readiness-trace.zip') }).catch(() => {});
    await context.close().catch(() => {});
  }
  await browser?.close().catch(() => {});
  if (profile && resolve(profile).startsWith(resolve(root, '.growth-os-browser-profile') + sep)) rmSync(profile, { recursive: true, force: true });
  report.finishedAt = new Date().toISOString(); save();
}
console.log(JSON.stringify({ status: report.status, stages: report.stages, evidence: output }, null, 2));
