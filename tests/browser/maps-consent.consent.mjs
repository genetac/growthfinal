// Controlled consent fixtures only. No live Google requests or business research.
import { chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { test, expect } from './extension-fixture.mjs';
import { ensureMapsReady } from '../../scripts/lib/maps-readiness.mjs';
const root = path.resolve(import.meta.dirname, '../..');
const originalUrl = 'https://www.google.com/maps/search/?api=1&query=Synthetic+Consent+Business';
const consentUrl = 'https://consent.google.com/m?continue=' + encodeURIComponent(originalUrl);
const consentHtml = '<!doctype html><main><h1>Controlled consent fixture</h1><form action="https://consent.google.com/save"><button type="button" onclick="document.cookie=\'fixtureConsent=chosen; Max-Age=3600; Domain=.google.com; Path=/; Secure; SameSite=Lax\'; window.fixtureChoices=(window.fixtureChoices||0)+1">Choose fixture preference</button></form></main>';
const mapsHtml = '<!doctype html><main role="main"><input id="searchboxinput" aria-label="Search Google Maps"><div id="scene"></div><div role="feed" aria-label="Controlled Maps results">Synthetic source results</div></main>';
async function install(context) {
  const requests = [];
  await context.route('https://**/*', route => route.abort('blockedbyclient'));
  await context.route('https://consent.google.com/**', route => route.fulfill({ contentType: 'text/html', body: consentHtml }));
  await context.route('https://www.google.com/maps**', async route => {
    requests.push(route.request().url());
    const chosen = (await context.cookies(originalUrl)).some(cookie => cookie.name === 'fixtureConsent' && cookie.value === 'chosen');
    if (chosen) await route.fulfill({ contentType: 'text/html', body: mapsHtml });
    // Use a browser navigation: interception of a server redirect chain can
    // bypass the next route and would leak this controlled fixture to the net.
    else await route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(consentUrl)})</script>` });
  });
  return requests;
}

test('HTTP 200 consent is distinct from network failure and never chooses automatically', async ({ context }) => {
  const requests = await install(context); const page = await context.newPage();
  const state = await ensureMapsReady(page, { originalUrl, timeoutMs: 2000, pollMs: 20 });
  expect(state.state).toBe('CONSENT_REQUIRED'); expect(state.url).toBe(consentUrl);
  expect(await page.evaluate(() => window.fixtureChoices || 0)).toBe(0);
  expect(requests).toEqual([originalUrl]);
});

test('operator choice resumes the original URL and verifies Maps controls before continuing', async ({ context }) => {
  const requests = await install(context); const page = await context.newPage(); const states = [];
  let choices = 0;
  const result = await ensureMapsReady(page, {
    originalUrl, timeoutMs: 2000, pollMs: 20, onState: state => states.push(state.state),
    chooseConsent: async () => { choices++; await page.getByRole('button', { name: 'Choose fixture preference' }).click(); return true; },
  });
  expect(states).toEqual(['CONSENT_REQUIRED', 'MAPS_READY']); expect(choices).toBe(1);
  expect(requests).toEqual([originalUrl, originalUrl]); expect(page.url()).toBe(originalUrl);
  expect(result.main && result.search && result.scene).toBe(true);
});

test('HTTP 200 and a Maps URL alone never establish interface readiness', async ({ context }) => {
  await context.route('https://www.google.com/maps**', route => route.fulfill({ contentType: 'text/html', body: '<main>Maps is still loading</main>' }));
  const page = await context.newPage();
  const result = await ensureMapsReady(page, { originalUrl, timeoutMs: 100, pollMs: 10 });
  expect(result.state).toBe('MAPS_NOT_READY'); expect(result.main).toBe(true); expect(result.search).toBe(false);
});

test('network-denied navigation cannot enter the consent callback or start discovery', async ({ context }) => {
  await context.route('https://www.google.com/maps**', route => route.abort('internetdisconnected'));
  const page = await context.newPage();
  const result = await ensureMapsReady(page, { originalUrl, timeoutMs: 1000, pollMs: 20, chooseConsent: () => { throw Error('Must never request a consent choice after network failure'); } });
  expect(result.state).toBe('NETWORK_FAILED'); expect(result.navigationError).toMatch(/ERR_INTERNET_DISCONNECTED/);
});

test('consent survives closing and reopening the same isolated persistent profile', async ({}, testInfo) => {
  const profileRoot = path.join(root, '.growth-os-browser-profile'); mkdirSync(profileRoot, { recursive: true });
  const profile = mkdtempSync(path.join(profileRoot, 'consent-persistence-'));
  const options = { channel: 'chromium', headless: true, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`] };
  let context;
  const observation = {};
  const record = () => writeFileSync(testInfo.outputPath('persistent-cookie-observation.json'), JSON.stringify(observation, null, 2));
  const cookieMetadata = () => {
    const file = path.join(profile, 'Default/Network/Cookies');
    if (!existsSync(file)) return { databaseMissing: true };
    const db = new DatabaseSync(file, { readOnly: true });
    try { return db.prepare("SELECT host_key,name,is_persistent,has_expires,expires_utc,length(value) valueLength,length(encrypted_value) encryptedLength FROM cookies WHERE name='fixtureConsent'").all(); }
    finally { db.close(); }
  };
  try {
    context = await chromium.launchPersistentContext(profile, options); await install(context);
    let page = await context.newPage();
    const first = await ensureMapsReady(page, { originalUrl, timeoutMs: 2000, pollMs: 20, chooseConsent: async () => { await page.getByRole('button', { name: 'Choose fixture preference' }).click(); return true; } });
    expect(first.state).toBe('MAPS_READY');
    observation.beforeClose = (await context.cookies(originalUrl)).map(({ name, domain, expires }) => ({ name, domain, expires }));
    record();
    expect(observation.beforeClose.find(c => c.name === 'fixtureConsent').expires).toBeGreaterThan(Date.now() / 1000);
    await context.close(); context = null;
    observation.persistedDatabase = cookieMetadata();
    record();
    context = await chromium.launchPersistentContext(profile, options); const requests = await install(context);
    observation.afterRestart = (await context.cookies(originalUrl)).map(({ name, domain, expires }) => ({ name, domain, expires }));
    record();
    page = await context.newPage();
    const next = await ensureMapsReady(page, { originalUrl, timeoutMs: 2000, pollMs: 20 });
    expect(next.state).toBe('MAPS_READY'); expect(requests).toEqual([originalUrl]);
  } finally {
    await context?.close();
    observation.finalDatabase = cookieMetadata();
    record();
    if (path.resolve(profile).startsWith(profileRoot + path.sep)) rmSync(profile, { recursive: true, force: true });
  }
});
