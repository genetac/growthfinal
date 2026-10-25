import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Dependency-free CDP smoke fallback for installed Chrome. Isolated, reusable
// profile; never uses an operator's default profile or submits research jobs.
const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'artifacts/browser/cdp');
const profile = resolve(root, '.growth-os-browser-profile/cdp');
mkdirSync(out, { recursive: true }); mkdirSync(profile, { recursive: true });
const report = { kind: 'local-browser-runtime', liveSourcesVerified: false, startedAt: new Date().toISOString(), checks: [], events: [] };
const executable = process.env.GROWTH_OS_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let browser, socket;
const pending = new Map(); let sequence = 0;
const delay = ms => new Promise(done => setTimeout(done, ms));
function command(method, params = {}, sessionId) {
  const id = ++sequence;
  return new Promise((accept, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(id, { accept, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}
try {
  const portFile = resolve(profile, 'DevToolsActivePort');
  browser = spawn(executable, [
    `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging', '--headless=new', '--disable-gpu', '--in-process-gpu', '--no-first-run',
    '--no-default-browser-check', `--disable-extensions-except=${root}`, `--load-extension=${root}`, 'about:blank',
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let launchError;
  browser.on('error', error => { launchError = error; });
  browser.stderr.on('data', chunk => writeFileSync(resolve(out, 'chrome.log'), chunk, { flag: 'a' }));
  let endpoint;
  for (let i = 0; i < 100; i++) {
    if (launchError) throw launchError;
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      try { const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) }); if (response.ok) { endpoint = `ws://127.0.0.1:${port}${path}`; break; } } catch {}
    }
    await delay(200);
  }
  if (!endpoint) throw new Error('Chrome remote debugging did not become ready');
  socket = new WebSocket(endpoint);
  await new Promise((accept, reject) => { socket.addEventListener('open', accept, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id); if (!item) return;
      clearTimeout(item.timer); pending.delete(message.id);
      if (message.error) item.reject(new Error(JSON.stringify(message.error))); else item.accept(message.result);
    } else if (/exceptionThrown|consoleAPICalled|loadingFailed|workerErrorReported/.test(message.method)) report.events.push(message);
  });
  report.browser = await command('Browser.getVersion');
  const diagnosticTarget = await command('Target.createTarget', { url: 'about:blank' });
  const diagnosticSession = await command('Target.attachToTarget', { targetId: diagnosticTarget.targetId, flatten: true });
  await command('ServiceWorker.enable', {}, diagnosticSession.sessionId);
  let targets = (await command('Target.getTargets')).targetInfos;
  let worker = targets.find(target => target.type === 'service_worker' && target.url.startsWith('chrome-extension://'));
  if (!worker) {
    const loaded = await command('Extensions.loadUnpacked', { path: root });
    report.extensionId = loaded.id;
  }
  for (let i = 0; i < 50; i++) {
    targets = (await command('Target.getTargets')).targetInfos;
    worker = targets.find(target => target.type === 'service_worker' && target.url.endsWith('/background.js') && target.url.startsWith('chrome-extension://'));
    if (worker) break;
    await delay(200);
  }
  const extensionId = worker ? new URL(worker.url).hostname : report.extensionId;
  if (!extensionId) throw new Error('Scout extension ID is unavailable');
  report.extensionId = extensionId;
  report.checks.push({ name: 'Scout service worker', status: worker ? 'PASS' : 'FAIL', url: worker?.url });
  for (const surface of ['sidepanel', 'dossier', 'lead-desk']) {
    const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    await command('Page.enable', {}, sessionId); await command('Runtime.enable', {}, sessionId); await command('Network.enable', {}, sessionId);
    const start = report.events.length;
    await command('Page.navigate', { url: `chrome-extension://${extensionId}/${surface}.html` }, sessionId);
    await delay(2500);
    const { result } = await command('Runtime.evaluate', { expression: 'JSON.stringify({url:location.href,title:document.title,text:document.body?.innerText,html:document.documentElement.outerHTML})', returnByValue: true }, sessionId);
    const dom = JSON.parse(result.value);
    writeFileSync(resolve(out, `${surface}.html`), dom.html);
    const shot = await command('Page.captureScreenshot', { captureBeyondViewport: true }, sessionId);
    writeFileSync(resolve(out, `${surface}.png`), Buffer.from(shot.data, 'base64'));
    const errors = report.events.slice(start).filter(event => event.sessionId === sessionId && (event.method === 'Runtime.exceptionThrown' || event.params?.type === 'error'));
    report.checks.push({ name: surface, status: dom.url.startsWith(`chrome-extension://${extensionId}/`) && dom.text?.trim() && !errors.length ? 'PASS' : 'FAIL', title: dom.title, errors });
    await command('Target.closeTarget', { targetId });
  }
  const origin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4173';
  const response = await fetch(`${origin}/app?view=scan`, { signal: AbortSignal.timeout(60000) });
  report.checks.push({ name: 'Growth OS dev server', url: origin, status: response.ok ? 'PASS' : 'FAIL', httpStatus: response.status });
  report.status = report.checks.every(check => check.status === 'PASS') ? 'PASS' : 'FAIL';
} catch (error) { report.status = 'BLOCKED'; report.error = String(error.stack || error); }
finally {
  report.finishedAt = new Date().toISOString();
  writeFileSync(resolve(out, 'report.json'), JSON.stringify(report, null, 2));
  if (socket?.readyState === WebSocket.OPEN) { await command('Browser.close').catch(() => {}); socket.close(); }
  else browser?.kill();
}
console.log(JSON.stringify({ status: report.status, checks: report.checks.map(({ name, status }) => ({ name, status })), error: report.error, report: resolve(out, 'report.json') }, null, 2));
process.exitCode = report.status === 'PASS' ? 0 : 1;
