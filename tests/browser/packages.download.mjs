// Real generated local ZIP delivery; workspace data remains an isolated fixture.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { test, expect, routeFixtureApi } from './journey-fixture.mjs';
const root = path.resolve(import.meta.dirname, '../..');
const config = JSON.parse(readFileSync(path.join(root, 'product.config.json')));
const origin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4174';
test.use({ loadScout: false });
async function receiveDownload(context, action) {
  let received; const done = new Promise(resolve => { received = resolve; });
  const handlers = new Map();
  const watch = page => { const handler = download => received(download); handlers.set(page, handler); page.once('download', handler); };
  context.pages().forEach(watch); context.on('page', watch);
  try { await action(); return await done; }
  finally { context.off('page', watch); handlers.forEach((handler, page) => page.off('download', handler)); }
}
test('visible install/download controls deliver both real packages while preserving the platform workspace', async ({ context, fixtureApi }) => {
  await routeFixtureApi(context, fixtureApi);
  const post = async body => {
    const response = await fetch(fixtureApi.origin + '/api/research-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect(response.ok).toBe(true); return (await response.json()).request;
  };
  const id = 'installer_controlled_request';
  await post({ operation: 'create', id, business: 'Synthetic Installer Business' });
  const captured = await post({ operation: 'capture', requestId: id, candidates: [{ name: 'Synthetic Installer Business', mapsUrl: 'https://www.google.com/maps/place/synthetic-installer', address: 'Fixture Street 1' }] });
  const businessId = captured.candidates[0].id;
  await post({ operation: 'select', requestId: id, businessId });
  await post({ operation: 'confirm', requestId: id, businessId, revision: 1 });
  const page = await context.newPage(); await page.goto(origin + '/app/advanced?view=controls');
  for (const filename of [`Growth-OS-Unified-v${config.unifiedVersion}.zip`, `Growth-OS-Scout-v${config.scoutVersion}.zip`]) {
    const link = page.locator(`a[href="/downloads/${filename}"]`).first();
    await expect(link).toBeVisible(); await expect(link).toHaveAttribute('target', '_blank');
    const before = page.url();
    const downloaded = await receiveDownload(context, () => link.click());
    const actual = readFileSync(await downloaded.path());
    expect(actual.subarray(0, 2).toString()).toBe('PK');
    expect(actual.length).toBeGreaterThan(1000);
    expect(createHash('sha256').update(actual).digest('hex')).toBe(createHash('sha256').update(readFileSync(path.join(root, 'public/downloads', filename))).digest('hex'));
    expect(page.url()).toBe(before); expect(page.isClosed()).toBe(false);
  }
  expect((await fixtureApi.stats()).scans).toHaveLength(0);
});
