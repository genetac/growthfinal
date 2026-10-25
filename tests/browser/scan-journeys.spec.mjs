// Synthetic source pages and isolated D1. These do not certify live Maps access.
import { readFileSync } from 'node:fs';
import { test, expect, routeFixtureApi, sendScout } from './journey-fixture.mjs';
const origin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4173';
const mapsFixture = readFileSync(new URL('../fixtures/google-maps-mobile-results.html', import.meta.url), 'utf8')
  .replaceAll('Amber Table', 'Synthetic Branch').replaceAll('No Site Bistro', 'Synthetic Branch')
  .replaceAll('Vilniaus g. 1, Vilnius', 'Fixture Street 1, Fixture City')
  .replace('<span>47 reviews</span>', '<span>47 reviews</span><span aria-label="Address: Fixture Street 2, Fixture City">Fixture Street 2, Fixture City</span>');
async function prepare(context, api, html = mapsFixture) {
  await context.route('https://**/*', route => route.abort('blockedbyclient'));
  await context.route('https://www.google.com/maps**', route => route.fulfill({ contentType: 'text/html', body: html }));
  await routeFixtureApi(context, api);
  const page = await context.newPage();
  await page.goto(origin + '/app?view=scan');
  await expect(page.getByTestId('research-workspace')).toBeVisible();
  await expect(page.getByLabel('Discovery method')).toBeEnabled();
  return page;
}
async function marketForm(page) {
  await page.getByLabel('Discovery method').selectOption('market');
  await page.getByLabel('Market category').fill('Synthetic restaurants');
  await page.getByLabel('City hint').fill('Fixture City');
  await page.getByLabel('Country hint').fill('Fixture Country');
}
const discover = async page => {
  await page.getByRole('button', { name: 'Discover candidates', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Discover candidates', exact: true })).toBeEnabled();
};
test.describe('Unified scan journeys — controlled sources', () => {
  test('market capture retries persistence, preserves branches and offers confirmation after one scan', async ({ context, extensionId, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    expect((await sendScout(page, extensionId, { type: 'growth-os-ping-v9640' })).ok).toBe(true);
    await page.evaluate(() => fetch('https://external.synthetic.example/api/network-scope-probe').catch(() => null));
    expect((await fixtureApi.stats()).calls.some(c => c.path === '/api/network-scope-probe')).toBe(false);
    await fixtureApi.control({ failPersistence: 1 });
    await marketForm(page); await discover(page);
    await expect(page.getByTestId('workflow-state')).toHaveText('Candidates awaiting confirmation');
    await expect(page.getByRole('button', { name: 'Confirm Synthetic Branch', exact: true })).toHaveCount(2);
    const first = await fixtureApi.stats();
    expect(first.businesses).toHaveLength(2); expect(first.scans).toHaveLength(0); expect(first.researchJobs).toHaveLength(0);
    expect(first.businesses.every(b => b.status === 'pending-approval')).toBe(true);
    expect(new Set(first.businesses.map(b => JSON.parse(b.discovery_json).address)).size).toBe(2);
    await discover(page);
    expect((await fixtureApi.stats()).businesses.map(b => b.id).sort()).toEqual(first.businesses.map(b => b.id).sort());
    await page.getByRole('button', { name: 'Confirm Synthetic Branch', exact: true }).first().click();
    await expect(page.getByTestId('accepted-research')).toBeVisible();
    await expect(page.getByTestId('workflow-state')).toHaveText('Research partially completed');
    expect((await fixtureApi.stats()).researchJobs).toHaveLength(1);
    await page.reload(); await expect(page.getByTestId('accepted-research')).toBeVisible();
    expect((await fixtureApi.stats()).researchJobs).toHaveLength(1);
  });
  test('internal controls use the same business lookup and show ambiguous matches without research', async ({ context, extensionId, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    await page.goto(origin + '/app/advanced?view=scan');
    await page.getByLabel('Business query', { exact: true }).fill('Synthetic Branch');
    await discover(page);
    await expect(page.getByRole('button', { name: 'Select candidate', exact: true })).toHaveCount(2);
    const lookup = await sendScout(page, extensionId, { type: 'growth-os-get-business-lookup-v9160' });
    expect(lookup.lookup.candidates.every(c => !c.operatorApproved && c.researchStatus === 'not-run')).toBe(true);
    expect((await fixtureApi.stats()).scans).toHaveLength(0);
    expect(context.pages().filter(p => /rekvizitai|google.com\/search/.test(p.url()))).toHaveLength(0);
  });
  test('embedded website discovery waits for confirmation then persists real fixture evidence', async ({ context, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    await page.getByLabel('Discovery method').selectOption('website');
    await page.getByLabel('Website URL', { exact: true }).fill('https://synthetic.example/');
    await discover(page);
    expect((await fixtureApi.stats()).scans).toHaveLength(0);
    await page.getByRole('button', { name: 'Select candidate', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm this business', exact: true }).click();
    await expect(page.getByTestId('workflow-state')).toHaveText('Research partially completed');
    const stats = await fixtureApi.stats(); expect(stats.scans).toHaveLength(1);
    expect(stats.scans[0].evidence_hash).toBeTruthy(); expect(stats.claimCount).toBeGreaterThan(0);
  });
  test('unavailable website produces a failure state and no substitute scan', async ({ context, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    await page.getByLabel('Discovery method').selectOption('website');
    await page.getByLabel('Website URL', { exact: true }).fill('https://unavailable.synthetic.example/');
    await discover(page);
    await expect(page.getByTestId('workflow-state')).toHaveText('Discovery blocked or failed');
    await expect(page.getByRole('alert')).toContainText('Controlled fixture source unavailable');
    expect((await fixtureApi.stats()).scans).toHaveLength(0);
  });
  test('observed empty Maps source is distinct from blocked discovery', async ({ context, fixtureApi }) => {
    const page = await prepare(context, fixtureApi, '<main role="main"><div role="feed" aria-label="Results">No results found</div></main>');
    await marketForm(page); await discover(page);
    await expect(page.getByTestId('workflow-state')).toHaveText('Discovery completed with no matches');
    expect((await fixtureApi.stats()).businesses).toHaveLength(0);
  });
  test('blocked Maps source is a failure with no business or scan', async ({ context, fixtureApi }) => {
    const page = await prepare(context, fixtureApi, '<main role="main">Google Maps cannot reach the internet. Check your internet connection.</main>');
    await marketForm(page); await discover(page);
    await expect(page.getByTestId('workflow-state')).toHaveText('Discovery blocked or failed');
    expect((await fixtureApi.stats()).businesses).toHaveLength(0); expect((await fixtureApi.stats()).scans).toHaveLength(0);
  });
  test('cancellation preserves Scout research and resumes the saved discovery request', async ({ context, extensionId, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    const worker = context.serviceWorkers().find(worker => worker.url().endsWith('/background.js'));
    const sentinel = { status: 'complete', results: [{ name: 'Synthetic prior research', _mapsKey: 'synthetic-prior-result' }], runId: 'synthetic-prior-research' };
    await worker.evaluate(scanState => chrome.storage.local.set({ scanState }), sentinel);
    await sendScout(page, extensionId, { type: 'growth-os-get-scan-state-v9640' });
    const baseline = await worker.evaluate(() => chrome.storage.local.get('scanState'));
    let release, observed;
    const held = new Promise(resolve => { release = resolve; }); const requested = new Promise(resolve => { observed = resolve; });
    await context.route('https://www.google.com/maps**', async route => { observed(); await held; await route.fulfill({ contentType: 'text/html', body: mapsFixture }); });
    await marketForm(page); await page.getByRole('button', { name: 'Discover candidates', exact: true }).click(); await requested;
    await page.getByRole('button', { name: 'Cancel discovery', exact: true }).click(); release();
    await expect(page.getByTestId('workflow-state')).toHaveText('Consent or user action required');
    expect(await worker.evaluate(() => chrome.storage.local.get('scanState'))).toEqual(baseline);
    await page.getByRole('button', { name: 'Resume saved discovery', exact: true }).click();
    await expect(page.getByTestId('workflow-state')).toHaveText('Candidates awaiting confirmation');
    expect((await fixtureApi.stats()).researchJobs).toHaveLength(0);
  });
});

test.describe('Unavailable browser adapter', () => {
  test.use({ loadScout: false });
  test('disconnected Scout limits acquisition without claiming an empty successful search', async ({ context, fixtureApi }) => {
    const page = await prepare(context, fixtureApi);
    await marketForm(page); await discover(page);
    await expect(page.getByTestId('workflow-state')).toHaveText('Consent or user action required');
    await expect(page.getByRole('alert')).toContainText(/disconnected|receiving end|Could not establish connection/);
    expect((await fixtureApi.stats()).businesses).toHaveLength(0); expect((await fixtureApi.stats()).researchJobs).toHaveLength(0);
  });
});
