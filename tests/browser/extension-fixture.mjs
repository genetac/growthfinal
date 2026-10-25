import { test as base, expect, chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '../..');
const profileRoot = path.resolve(root, '.growth-os-browser-profile');
export const test = base.extend({
  loadScout: [true, { option: true }],
  context: async ({ loadScout }, provide, testInfo) => {
    mkdirSync(profileRoot, { recursive: true });
    const profile = mkdtempSync(path.join(profileRoot, 'test-'));
    let context;
    try {
      context = await chromium.launchPersistentContext(profile, {
        channel: 'chromium', headless: process.env.GROWTH_OS_BROWSER_HEADLESS !== '0',
        acceptDownloads: true, downloadsPath: path.join(profile, 'downloads'),
        viewport: { width: 1280, height: 800 },
        args: loadScout ? [`--disable-extensions-except=${root}`, `--load-extension=${root}`] : [],
      });
    } catch (error) {
      await testInfo.attach('launch-failure', { body: String(error.stack || error), contentType: 'text/plain' }).catch(() => {});
      if (path.resolve(profile).startsWith(profileRoot + path.sep)) rmSync(profile, { recursive: true, force: true });
      throw error;
    }
    const events = [];
    const watch = page => {
      page.on('console', message => events.push({ type: `console:${message.type()}`, text: message.text() }));
      page.on('pageerror', error => events.push({ type: 'pageerror', text: error.message }));
      page.on('requestfailed', request => events.push({ type: 'requestfailed', url: request.url(), error: request.failure() }));
    };
    context.pages().forEach(watch); context.on('page', watch);
    const watchWorker = worker => worker.on('console', message => events.push({ type: `worker-console:${message.type()}`, text: message.text() }));
    context.serviceWorkers().forEach(watchWorker); context.on('serviceworker', watchWorker);
    try {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
      await provide(context);
    } finally {
      try {
        if (testInfo.status !== testInfo.expectedStatus) {
        const pages = [];
        for (const [index, page] of context.pages().entries()) {
          if (!page.isClosed()) {
            pages.push({ index, url: page.url() });
            writeFileSync(testInfo.outputPath(`failure-${index}.html`), await page.content().catch(error => String(error)));
            const screenshot = await page.screenshot({ path: testInfo.outputPath(`failure-${index}.png`), fullPage: true }).catch(error => {
              events.push({ type: 'screenshot-failed', text: error.message });
              return null;
            });
            if (screenshot) await testInfo.attach(`failure-${index}`, { body: screenshot, contentType: 'image/png' });
          }
        }
          writeFileSync(testInfo.outputPath('failure-pages.json'), JSON.stringify(pages, null, 2));
          await context.tracing.stop({ path: testInfo.outputPath('trace.zip') });
        } else await context.tracing.stop();
      } finally {
        writeFileSync(testInfo.outputPath('browser-events.json'), JSON.stringify(events, null, 2));
        await testInfo.attach('browser-events', { body: JSON.stringify(events, null, 2), contentType: 'application/json' }).catch(() => {});
        try { await context.close(); }
        finally { if (path.resolve(profile).startsWith(profileRoot + path.sep)) rmSync(profile, { recursive: true, force: true }); }
      }
    }
  },
  extensionId: async ({ context }, provide) => {
    const isScout = worker => /^chrome-extension:\/\/[^/]+\/background\.js$/.test(worker.url());
    const worker = context.serviceWorkers().find(isScout) || await context.waitForEvent('serviceworker', { predicate: isScout, timeout: 20000 });
    await provide(new URL(worker.url()).hostname);
  },
});
export { expect };
