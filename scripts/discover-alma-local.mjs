// Interactive live flow: run ONLY in regular PowerShell, outside agent execution.
import { chromium } from '@playwright/test';
import { createInterface } from 'node:readline/promises';
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, appendFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { ensureMapsReady } from './lib/maps-readiness.mjs';
import { startIsolatedBackend, runBoundedLookup } from './lib/bounded-discovery.mjs';

const root = path.resolve(import.meta.dirname, '..');
if (process.env.CODEX_SANDBOX_NETWORK_DISABLED === '1') throw Error('Live execution requires regular Windows PowerShell outside the network-restricted agent process. No live navigation was attempted.');
if (!process.stdin.isTTY) throw Error('Use an interactive regular PowerShell terminal so you can make the Google consent choice.');
const profileRoot = path.join(root, '.growth-os-browser-profile');
const profile = path.join(profileRoot, 'local-discovery');
const lock = path.join(profileRoot, 'local-discovery.lock');
mkdirSync(profile, { recursive: true });
function acquire() {
  try { const fd = openSync(lock, 'wx'); writeFileSync(fd, JSON.stringify({ pid: process.pid, profile, at: new Date().toISOString() })); closeSync(fd); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const prior = JSON.parse(readFileSync(lock));
    try { process.kill(prior.pid, 0); } catch (check) {
      if (check.code === 'ESRCH') { unlinkSync(lock); return acquire(); }
    }
    throw Error('The dedicated local-discovery profile is already in use. Close its other flow before starting another.');
  }
}
acquire();
const output = path.join(root, 'artifacts/verification', `${new Date().toISOString().replace(/[:.]/g, '-')}-alma-consent-local`);
mkdirSync(output, { recursive: true });
const originalUrl = 'https://www.google.com/maps';
const appOrigin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4174';
const launchOptions = { channel: 'chromium', headless: false, viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`] };
const report = { startedAt: new Date().toISOString(), source: 'LIVE_MAPS', profile, originalUrl, appOrigin, executable: chromium.executablePath(), launchOptions, states: [], runtimeEvents: [], discovery: { state: 'NOT_RUN' } };
const redact = value => String(value).replace(/(https?:\/\/)[^\s/@]+@/gi, '$1[REDACTED]@').replace(/([?&][^=&]*(?:token|secret|password|authorization|session|signature|api[_-]?key)[^=&]*=)[^&\s]*/gi, '$1[REDACTED]');
const save = () => writeFileSync(path.join(output, 'flow.json'), JSON.stringify(report, (_key, value) => typeof value === 'string' ? redact(value) : value, 2));
const terminal = createInterface({ input: process.stdin, output: process.stdout });
let context, backend;
try {
  console.log(`Evidence: ${output}\nDedicated persistent profile: ${profile}\nGoogle consent choices are yours. The script never selects Accept or Reject.`);
  const server = await fetch(appOrigin + '/app?view=scan', { signal: AbortSignal.timeout(15000) });
  if (!server.ok) throw Error(`Growth OS server is unavailable at ${appOrigin}: HTTP ${server.status}`);
  context = await chromium.launchPersistentContext(profile, launchOptions);
  const watch = page => {
    page.on('pageerror', error => report.runtimeEvents.push({ type: 'pageerror', message: error.message }));
    page.on('requestfailed', request => report.runtimeEvents.push({ type: 'requestfailed', url: request.url(), failure: request.failure() }));
  };
  context.pages().forEach(watch); context.on('page', watch);
  const watchWorker = worker => worker.on('console', message => report.runtimeEvents.push({ type: `worker:${message.type()}`, message: message.text() }));
  context.serviceWorkers().forEach(watchWorker); context.on('serviceworker', watchWorker);
  const page = await context.newPage();
  const ready = await ensureMapsReady(page, {
    originalUrl,
    onState: async snapshot => {
      report.states.push({ at: new Date().toISOString(), ...snapshot }); save();
      await page.screenshot({ path: path.join(output, `readiness-${report.states.length}.png`) }).catch(() => {});
      console.log(`Maps state: ${snapshot.state}`);
    },
    chooseConsent: async () => {
      await page.bringToFront();
      const answer = await terminal.question('CONSENT_REQUIRED: make your Google consent choice in the open browser, then press Enter here to resume the original Maps URL (q cancels): ');
      return answer.trim().toLowerCase() !== 'q';
    },
  });
  if (ready.state !== 'MAPS_READY') {
    report.discovery = { state: 'NOT_RUN', reason: ready.state }; save();
    await terminal.question(`Discovery has not started (${ready.state}). Browser remains open for inspection. Press Enter to close it; the test profile is retained. `);
    process.exitCode = 1;
  } else {
    console.log('Actual Maps interface verified. Starting bounded Growth OS/Scout discovery in this same open browser context.');
    const match = worker => worker.url().endsWith('/background.js');
    const worker = context.serviceWorkers().find(match) || await context.waitForEvent('serviceworker', { predicate: match, timeout: 15000 });
    const extensionId = await worker.evaluate(() => chrome.runtime.id);
    backend = await startIsolatedBackend(root);
    const evidence = path.join(output, 'actual-discovery');
    const findings = await runBoundedLookup({ context, extensionId, backendOrigin: backend.origin, appOrigin, output: evidence, readiness: ready });
    const code = ['AWAITING_IDENTITY_CONFIRMATION', 'NO_MATCHING_OBSERVED_RESULTS'].includes(findings.state) ? 0 : 1;
    report.discovery = { exitCode: code, evidence };
    const findingsFile = path.join(evidence, 'discovery.json');
    if (existsSync(findingsFile)) {
      const findings = JSON.parse(readFileSync(findingsFile));
      report.discovery.state = findings.state;
      const candidates = findings.candidates || [];
      console.log(`\nObserved state: ${findings.state}. ${candidates.length} candidate(s).`);
      candidates.forEach((candidate, index) => console.log(JSON.stringify({ candidate: index + 1, name: candidate.name || 'unknown', observedAddress: candidate.address || 'unknown', publicPhone: candidate.phone || 'unknown', website: candidate.website || 'unknown', websiteState: candidate.websiteState || 'unknown', mapsUrl: candidate.mapsUrl || 'unknown', observedAt: candidate.observedAt || 'unknown', identity: 'UNCONFIRMED; location hints are not observed facts' }, null, 2)));
      writeFileSync(path.join(output, 'candidates.json'), JSON.stringify(candidates, null, 2));
    }
    console.log(`\nStopped before identity confirmation. Do not start research or select a candidate yet. Return the observations for confirmation. Evidence: ${output}`);
    await terminal.question('The browser remains open with research API writes blocked. Press Enter to close it; consent/profile data will be retained. ');
    process.exitCode = code;
  }
} catch (error) {
  report.error = error.message; process.exitCode = 1; console.error(error.message);
  for (const [index, page] of (context?.pages() || []).entries()) {
    if (page.isClosed()) continue;
    await page.screenshot({ path: path.join(output, `failure-${index}.png`) }).catch(() => {});
    writeFileSync(path.join(output, `failure-${index}.html`), await page.content().catch(() => 'Unavailable'));
  }
}
finally {
  await context?.close().catch(() => {});
  if (backend) { writeFileSync(path.join(output, 'isolated-backend.log'), redact(backend.log())); backend.close(); }
  terminal.close(); report.finishedAt = new Date().toISOString(); save();
  const discoveryFile = path.join(output, 'actual-discovery/discovery.json');
  const findings = existsSync(discoveryFile) ? JSON.parse(readFileSync(discoveryFile, 'utf8')) : null;
  const observations = (findings?.candidates || []).map(candidate => ({
    businessId: candidate.businessId || 'unknown', name: candidate.name || 'unknown', address: candidate.address || 'unknown',
    publicPhone: candidate.phone || 'unknown', website: candidate.website || 'unknown', websiteState: candidate.websiteVerification || candidate.websiteState || 'unknown',
    sourceUrl: candidate.mapsUrl || candidate.sourceUrl || 'unknown', sourceId: candidate.placeId || 'unknown', observedAt: candidate.observedAt || 'unknown',
    identity: 'Unconfirmed; no paid enrichment or deeper research authorized', uncertainty: candidate.identityUncertainty || 'Operator confirmation required',
  }));
  appendFileSync(path.join(root, 'Summarylive.md'), redact(`\n## Regular-PowerShell discovery run — ${report.finishedAt}\n\nSource: actual Growth OS / Scout Maps acquisition; isolated workspace, no seeded candidates.\n\nReadiness: ${report.states.map(s => s.state).join(' → ') || 'Not reached'}. Discovery: ${findings?.state || report.discovery.state || 'NOT_RUN'}.\n\n${findings?.error || report.error || report.discovery.reason || 'Stopped before identity confirmation.'}\n\nActual observations awaiting confirmation (${observations.length}):\n\n\`\`\`json\n${JSON.stringify(observations, null, 2)}\n\`\`\`\n\nEvidence: ${output}\n\nNo candidate was approved. Review these actual findings before confirming identity. This diagnostic workspace is isolated; its browser and backend close when the terminal flow finishes.\n`));
  if (existsSync(lock) && JSON.parse(readFileSync(lock)).pid === process.pid) unlinkSync(lock);
  // Keep local-discovery intact: consent persists. Never remove the user's profile.
}
