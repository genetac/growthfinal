// Controlled source fixture: exercises the shared post-consent acquisition driver.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from './extension-fixture.mjs';
import { runBoundedLookup, startIsolatedBackend } from '../../scripts/lib/bounded-discovery.mjs';

test('post-consent driver uses Scout observations and stops before identity approval', async ({ context, extensionId }, testInfo) => {
  const html = readFileSync(new URL('../fixtures/google-maps-mobile-results.html', import.meta.url), 'utf8');
  await context.route('https://**/*', route => route.abort('blockedbyclient'));
  await context.route('https://www.google.com/maps**', route => route.fulfill({ contentType: 'text/html', body: html }));
  const backend = await startIsolatedBackend(path.resolve(import.meta.dirname, '../..'));
  try {
  const initial = await fetch(backend.origin + '/fixture/stats').then(r => r.json());
  expect(initial.businesses).toEqual([]); expect(initial.scans).toEqual([]);
  const report = await runBoundedLookup({
    context, extensionId, backendOrigin: backend.origin,
    appOrigin: process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4174',
    output: testInfo.outputPath('controlled-acquisition'),
    readiness: { state: 'MAPS_READY', source: 'controlled prerequisite; real consent separately tested' },
    sourceMode: 'CONTROLLED_FIXTURE',
  });
  expect(report.sourceMode).toBe('CONTROLLED_FIXTURE');
  expect(report.state).toBe('AWAITING_IDENTITY_CONFIRMATION');
  expect(report.candidates).toHaveLength(2);
  expect(report.candidates.every(c => c.mapsUrl && c.observedAt && c.researchStatus === 'not-run')).toBe(true);
  expect(report.backendState.scans).toHaveLength(0);
  expect(report.backendState.businesses).toHaveLength(2);
  expect(report.backendState.businesses.every(b => b.status === 'pending-approval')).toBe(true);
  expect(report.backendState.researchJobs).toHaveLength(0);
  expect(report.requestId).toBeTruthy();
  } finally { backend.close(); }
});
