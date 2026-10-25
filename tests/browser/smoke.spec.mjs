import { test, expect } from './extension-fixture.mjs';
import { readFileSync } from 'node:fs';
const product = JSON.parse(readFileSync(new URL('../../product.config.json', import.meta.url)));
const manifest = JSON.parse(readFileSync(new URL('../../manifest.json', import.meta.url)));
test.describe('Scout surfaces (local runtime; no live-source certification)', () => {
  for (const surface of ['sidepanel', 'lead-desk']) {
    test(`${surface} renders without runtime errors`, async ({ context, extensionId }, testInfo) => {
      const page = await context.newPage(); const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(`chrome-extension://${extensionId}/${surface}.html`);
      await expect(page.locator('body')).toBeVisible();
      if (surface !== 'sidepanel') await expect(page.locator('h1, h2').first()).toBeVisible();
      await expect.poll(() => page.locator('body').innerText()).not.toBe('');
      await testInfo.attach(surface, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
      expect(errors).toEqual([]);
    });
  }
  test('dossier without selection explains the required context', async ({ context, extensionId }) => {
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`chrome-extension://${extensionId}/dossier.html`);
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'no-selection');
    await expect(page.getByRole('heading', { name: 'Select a business to open its dossier' })).toBeVisible();
    await expect(page.locator('#leadTitle')).toHaveText('No business selected');
    await expect(page.locator('#refreshState')).toHaveText('Selection required');
    await expect(page.getByRole('link', { name: 'Choose a saved business' })).toHaveAttribute('href', 'lead-desk.html');
    await expect(page.locator('#downloadHtmlBtn')).toBeDisabled();
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'no-selection');
    expect(errors).toEqual([]);
  });
  test('dossier with an unavailable identifier reports the missing record', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dossier.html?leadId=synthetic-missing-record`);
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'unavailable');
    await expect(page.getByRole('heading', { name: 'Business dossier unavailable' })).toBeVisible();
    await expect(page.locator('#app')).toContainText('Lead was not found');
  });
  test('dossier renders the selected controlled business and recovers after interruption', async ({ context, extensionId }, testInfo) => {
    const worker = context.serviceWorkers().find(worker => worker.url().endsWith('/background.js'));
    await worker.evaluate(async () => {
      await chrome.storage.local.set({ scanState: {
        status: 'complete', results: [{ _mapsKey: 'synthetic-dossier-location', name: 'Synthetic Dossier Restaurant', category: 'Restaurant', address: 'Fixture Street 7, Fixture City', phone: '+000000000', mapsWebsite: 'https://synthetic.example/', mapsUrl: 'https://www.google.com/maps/place/synthetic-dossier-location', scanMeta: { capturedAt: 1792324800000, sources: ['Controlled browser fixture'] }, workflow: { stage: 'new' } }],
        queue: [], index: 0, runId: 1, stopRequested: false, error: null,
      } });
    });
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`chrome-extension://${extensionId}/dossier.html?leadId=synthetic-dossier-location`);
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'ready');
    await expect(page.locator('#leadTitle')).toContainText('Synthetic Dossier Restaurant');
    await expect(page.locator('#app')).toContainText('Fixture Street 7');
    await expect(page.locator('#refreshState')).toContainText('Live');
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'ready');
    await expect(page.locator('#leadTitle')).toContainText('Synthetic Dossier Restaurant');
    const original = await worker.evaluate(() => chrome.storage.local.get('scanState'));
    await worker.evaluate(original => chrome.storage.local.set({ scanState: { ...original.scanState, results: [] } }), original);
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'unavailable');
    await worker.evaluate(original => chrome.storage.local.set(original), original);
    expect(await worker.evaluate(() => chrome.storage.local.get('scanState'))).toEqual(original);
    await expect(page.locator('#app')).toHaveAttribute('data-dossier-state', 'ready');
    await expect(page.locator('#leadTitle')).toContainText('Synthetic Dossier Restaurant');
    await testInfo.attach('populated-fixture-dossier', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    const originalUrl = page.url();
    const downloaded = page.waitForEvent('download'); await page.locator('#downloadHtmlBtn').click();
    const file = await downloaded;
    expect(readFileSync(await file.path(), 'utf8')).toContain('Synthetic Dossier Restaurant');
    expect(page.url()).toBe(originalUrl); expect(page.isClosed()).toBe(false);
    expect(errors).toEqual([]);
  });
  test('manifest matches current product', () => {
    expect(manifest.version).toBe(product.extensionRuntimeVersion);
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background.service_worker).toBe('background.js');
  });
});
