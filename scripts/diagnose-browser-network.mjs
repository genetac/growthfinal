// Read-only network comparison. No routes, fixtures, proxy overrides, security
// changes, user profiles or discovery/research calls. Safe to run from regular PS.
import { chromium } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectMapsPage } from './lib/maps-readiness.mjs';

const root = path.resolve(import.meta.dirname, '..');
const labelIndex = process.argv.indexOf('--execution-label');
const label = labelIndex < 0 ? 'unspecified' : process.argv[labelIndex + 1];
if (!/^[a-z0-9-]+$/i.test(label || '')) throw Error('Use a simple --execution-label such as agent or regular-powershell.');
const output = path.join(root, 'artifacts/verification', `${new Date().toISOString().replace(/[:.]/g, '-')}-network-${label}`);
mkdirSync(output, { recursive: true });
const targets = ['https://example.com', 'https://www.google.com', 'https://www.google.com/maps'];
function redact(value) {
  return String(value).replace(/(https?:\/\/|socks\d?:\/\/)([^\s/@]+)@/gi, '$1[REDACTED]@')
    .replace(/(^|[=;\s/])[^/;\s@]+@/g, '$1[REDACTED]@')
    .replace(/([?&](?:[^=&]*(?:token|secret|password|authorization|session|signature|api[_-]?key)[^=&]*)=)[^&\s]*/gi, '$1[REDACTED]')
    .replace(/((?:https?|socks\d?)=)([^\s;@]+)@/gi, '$1[REDACTED]@');
}
const clean = value => JSON.parse(JSON.stringify(value, (_key, item) => typeof item === 'string' ? redact(item) : item));
const save = () => writeFileSync(path.join(output, 'comparison.json'), JSON.stringify(clean(report), null, 2));
const executable = chromium.executablePath();
const report = {
  startedAt: new Date().toISOString(), executionLabel: label, output,
  scope: 'network diagnostics only; no business discovery or enrichment',
  environment: {
    node: process.version, nodeExecutable: process.execPath, nodePid: process.pid, parentPid: process.ppid,
    cwd: process.cwd(), repository: root, platform: process.platform, architecture: process.arch, osRelease: os.release(),
    playwright: JSON.parse(readFileSync(path.join(root, 'node_modules/@playwright/test/package.json'))).version,
    safeFlags: Object.fromEntries(['CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CI', 'TERM_PROGRAM', 'GROWTH_OS_BROWSER_HEADLESS', 'PLAYWRIGHT_BROWSERS_PATH'].filter(k => process.env[k] !== undefined).map(k => [k, process.env[k]])),
    codexEnvironmentVariableNamesOnly: Object.keys(process.env).filter(k => /^CODEX_/.test(k)).sort(),
  },
  executable: { path: executable, exists: existsSync(executable) },
  proxy: {
    playwrightOption: 'not set; matches the existing extension fixture',
    environment: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(https?_proxy|all_proxy|no_proxy|node_use_env_proxy)$/i.test(k)).map(([k, v]) => [k, redact(v)])),
  },
  previousLiveRequestFailures: [], comparisons: [],
};
if (report.executable.exists) report.executable.sha256 = createHash('sha256').update(readFileSync(executable)).digest('hex');
const previous = path.join(root, 'artifacts/browser/live-results');
if (existsSync(previous)) for (const dir of readdirSync(previous, { withFileTypes: true }).filter(e => e.isDirectory())) {
  const file = path.join(previous, dir.name, 'browser-events.json');
  if (existsSync(file)) report.previousLiveRequestFailures.push(...JSON.parse(readFileSync(file)).filter(e => e.type === 'requestfailed'));
}

// Query, never change, Windows proxy policy and the inherited process token.
const windowsProbe = String.raw`
$ErrorActionPreference = 'Stop'
$result = [ordered]@{}
try { $result.winHttp = (netsh winhttp show proxy | Out-String).Trim() } catch { $result.winHttpError = $_.Exception.Message }
try {
  $p = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
  $result.winInet = [ordered]@{ ProxyEnable=$p.ProxyEnable; ProxyServer=$p.ProxyServer; ProxyOverride=$p.ProxyOverride; AutoConfigURL=$p.AutoConfigURL; AutoDetect=$p.AutoDetect }
} catch { $result.winInetError = $_.Exception.Message }
$result.browserPolicies = @()
foreach ($key in @('HKCU:\Software\Policies\Chromium','HKLM:\Software\Policies\Chromium','HKCU:\Software\Policies\Google\Chrome','HKLM:\Software\Policies\Google\Chrome')) {
  if (Test-Path -LiteralPath $key) {
    try {
      $p = Get-ItemProperty -LiteralPath $key
      $result.browserPolicies += [ordered]@{ path=$key; ProxyMode=$p.ProxyMode; ProxyServer=$p.ProxyServer; ProxyPacUrl=$p.ProxyPacUrl }
    } catch { $result.browserPolicies += [ordered]@{ path=$key; error=$_.Exception.Message } }
  }
}
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GrowthNetworkToken {
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool OpenProcessToken(IntPtr p, uint access, out IntPtr h);
  [DllImport("advapi32.dll")] static extern bool IsTokenRestricted(IntPtr h);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool GetTokenInformation(IntPtr h, int c, IntPtr b, int n, out int len);
  [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr s);
  [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr s, uint i);
  public static string Read() {
    IntPtr token; if (!OpenProcessToken(GetCurrentProcess(),8,out token)) throw new Exception("Token query denied: " + Marshal.GetLastWin32Error());
    try {
      int length; IntPtr b=Marshal.AllocHGlobal(4); int container=-1;
      try { if(GetTokenInformation(token,29,b,4,out length)) container=Marshal.ReadInt32(b); } finally {Marshal.FreeHGlobal(b);}
      GetTokenInformation(token,25,IntPtr.Zero,0,out length); b=Marshal.AllocHGlobal(length); int rid=-1;
      try {if(GetTokenInformation(token,25,b,length,out length)){IntPtr sid=Marshal.ReadIntPtr(b);byte count=Marshal.ReadByte(GetSidSubAuthorityCount(sid));rid=Marshal.ReadInt32(GetSidSubAuthority(sid,(uint)(count-1)));}}finally{Marshal.FreeHGlobal(b);}
      return "{\"restrictedToken\":"+IsTokenRestricted(token).ToString().ToLowerInvariant()+",\"appContainer\":"+container+",\"integrityRid\":"+rid+"}";
    } finally {CloseHandle(token);}
  }
}
'@
  $result.inheritedProcessToken = ([GrowthNetworkToken]::Read() | ConvertFrom-Json)
} catch { $result.tokenProbeError = $_.Exception.Message }
$result | ConvertTo-Json -Depth 6 -Compress
`;
if (process.platform === 'win32') {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', windowsProbe], { encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 512000 });
  try { report.proxy.windows = JSON.parse(result.stdout.trim()); }
  catch { report.proxy.windows = { exitCode: result.status, error: result.error?.message, stdout: redact(result.stdout || ''), stderr: redact(result.stderr || '') }; }
}
save();

const profileRoot = path.join(root, '.growth-os-browser-profile'); mkdirSync(profileRoot, { recursive: true });
for (const scout of [false, true]) {
  const mode = scout ? 'with-scout' : 'without-scout';
  const profile = mkdtempSync(path.join(profileRoot, `network-${mode}-`));
  const options = { channel: 'chromium', headless: process.env.GROWTH_OS_BROWSER_HEADLESS !== '0', viewport: { width: 1280, height: 800 }, args: scout ? [`--disable-extensions-except=${root}`, `--load-extension=${root}`] : [] };
  const comparison = { mode, profile, launchOptions: options, explicitRoutes: 'none', offlineOverride: 'none', navigations: [], runtimeErrors: [] };
  report.comparisons.push(comparison); save();
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, options);
    comparison.browserVersion = context.browser()?.version();
    const probe = context.pages()[0] || await context.newPage();
    const session = await context.newCDPSession(probe);
    try {
      comparison.actualBrowserCommandLine = (await session.send('Browser.getBrowserCommandLine')).arguments;
      comparison.commandLineSource = 'CDP Browser.getBrowserCommandLine';
    } catch (error) {
      // Current Chromium can omit --enable-automation. Read its own version
      // page instead of changing launch flags merely to enable diagnostics.
      comparison.commandLineProbeNote = error.message;
      await probe.goto('chrome://version/');
      comparison.actualBrowserCommandLine = await probe.locator('#command_line').innerText();
      comparison.actualExecutable = await probe.locator('#executable_path').innerText();
      comparison.commandLineSource = 'chrome://version';
    }
    comparison.actualProxyArguments = Array.isArray(comparison.actualBrowserCommandLine)
      ? comparison.actualBrowserCommandLine.filter(a => /proxy|pac-url|host-resolver|host-rules|offline/i.test(a))
      : comparison.actualBrowserCommandLine.match(/--(?:proxy[^\s]*|[^\s]*pac-url[^\s]*|host-resolver[^\s]*|host-rules[^\s]*|offline[^\s]*)/gi) || [];
    await session.detach();
    if (scout) {
      const match = worker => worker.url().endsWith('/background.js');
      const worker = context.serviceWorkers().find(match) || await context.waitForEvent('serviceworker', { predicate: match, timeout: 15000 });
      comparison.scout = await worker.evaluate(() => ({ id: chrome.runtime.id, version: chrome.runtime.getManifest().version }));
    }
    for (const [index, target] of targets.entries()) {
      const page = await context.newPage();
      const result = { requestedUrl: target, startedAt: new Date().toISOString(), requestFailures: [], cdpFailures: [] };
      comparison.navigations.push(result);
      page.on('requestfailed', request => result.requestFailures.push({ url: request.url(), resourceType: request.resourceType(), navigation: request.isNavigationRequest(), failure: request.failure() }));
      page.on('pageerror', error => comparison.runtimeErrors.push(error.message));
      const cdp = await context.newCDPSession(page); const requests = new Map();
      await cdp.send('Network.enable');
      cdp.on('Network.requestWillBeSent', event => requests.set(event.requestId, event.request.url));
      cdp.on('Network.loadingFailed', event => result.cdpFailures.push({ url: requests.get(event.requestId), errorText: event.errorText, blockedReason: event.blockedReason, canceled: event.canceled, type: event.type }));
      try {
        const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 20000 });
        result.httpStatus = response?.status(); result.responseUrl = response?.url(); result.navigation = 'loaded';
      } catch (error) { result.navigation = 'failed'; result.error = error.message; }
      result.urlImmediatelyAfterGoto = page.url();
      result.navigatorOnline = await page.evaluate(() => navigator.onLine).catch(() => null);
      result.bodyExcerpt = (await page.locator('body').innerText({ timeout: 2000 }).catch(() => 'Unavailable')).slice(0, 8000);
      await page.screenshot({ path: path.join(output, `${mode}-${index}.png`) }).catch(error => { result.screenshotError = error.message; });
      // Chromium commits its internal error document after goto rejects. Record
      // the final document after it renders, not the earlier about:blank race.
      result.finalUrl = page.url();
      result.documentUrl = await page.evaluate(() => document.URL).catch(() => null);
      result.title = await page.title().catch(() => 'Unavailable');
      result.mapsReadiness = await inspectMapsPage(page, result.error);
      result.accessState = result.mapsReadiness.state === 'CONSENT_REQUIRED' ? 'CONSENT_REQUIRED' : result.navigation === 'failed' ? 'NETWORK_FAILED' : 'NAVIGATED';
      result.finishedAt = new Date().toISOString(); save();
      console.log(JSON.stringify(clean({ mode, target, status: result.httpStatus, navigation: result.navigation, finalUrl: result.finalUrl, failure: result.requestFailures.filter(r => r.navigation) })));
      await page.close();
    }
  } catch (error) { comparison.error = error.stack || error.message; }
  finally {
    await context?.close().catch(error => { comparison.closeError = error.message; });
    const prefs = path.join(profile, 'Default/Preferences');
    if (existsSync(prefs)) { const p = JSON.parse(readFileSync(prefs)); comparison.profileProxyPreference = p.proxy || null; }
    // Delete only the disposable directory this process created inside the repo.
    if (path.resolve(profile).startsWith(path.resolve(profileRoot) + path.sep)) rmSync(profile, { recursive: true, force: true });
    save();
  }
}
report.finishedAt = new Date().toISOString();
const scoutMaps = report.comparisons.find(c => c.mode === 'with-scout')?.navigations.find(n => n.requestedUrl === targets[2]);
report.mapsState = scoutMaps?.mapsReadiness?.state || 'MAPS_NOT_READY';
report.mapsLoaded = report.mapsState === 'MAPS_READY';
report.consentRequired = report.mapsState === 'CONSENT_REQUIRED';
report.status = report.comparisons.every(c => c.navigations.length === 3 && !c.error) ? 'DIAGNOSTIC_COMPLETE' : 'DIAGNOSTIC_INCOMPLETE';
save();
console.log(JSON.stringify({ status: report.status, mapsLoaded: report.mapsLoaded, mapsState: report.mapsState, consentRequired: report.consentRequired, evidence: output }));
// A completed diagnostic is successful even when it demonstrates blocked access.
process.exitCode = report.status === 'DIAGNOSTIC_COMPLETE' ? 0 : 1;
if (process.argv.includes('--discover-if-ready')) {
  if (report.mapsLoaded || report.consentRequired) {
    console.log(`${report.mapsState}: opening the interactive headed flow with its retained test profile.`);
    const args = ['scripts/discover-alma-local.mjs'];
    const result = spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, GROWTH_OS_TEST_URL: process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4174' }, stdio: 'inherit', windowsHide: true });
    report.boundedDiscovery = { command: [process.execPath, ...args], exitCode: result.status, error: result.error?.message };
    process.exitCode = result.status ?? 1;
  } else {
    report.boundedDiscovery = { state: 'NOT_RUN', reason: 'Maps did not load with Scout; diagnostics do not count as discovery.' };
    console.log('Bounded discovery not run: Maps is not ready. See comparison.json before changing any configuration.');
  }
  save();
}
