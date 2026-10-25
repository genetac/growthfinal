// Explicit opt-in live check. Human consent uses the regular-PowerShell entry point.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from './journey-fixture.mjs';
import { ensureMapsReady } from '../../scripts/lib/maps-readiness.mjs';
import { runBoundedLookup } from '../../scripts/lib/bounded-discovery.mjs';
const origin = process.env.GROWTH_OS_TEST_URL || 'http://127.0.0.1:4173';
const evidence = process.env.GROWTH_OS_LIVE_EVIDENCE_DIR || path.resolve(readFileSync('artifacts/verification/active-run.txt', 'utf8').trim(), 'alma-live', new Date().toISOString().replace(/[:.]/g, '-'));

test('Alma Chaab live Maps discovery stops at the identity picker', async ({ context, extensionId, fixtureApi }, testInfo) => {
  mkdirSync(evidence, { recursive: true });
  const maps = await context.newPage();
  const readiness = await ensureMapsReady(maps, { originalUrl: 'https://www.google.com/maps' });
  let report;
  if (readiness.state !== 'MAPS_READY') {
    report = { state: readiness.state, readiness, candidates: [], discoveryStarted: false, error: 'Use scripts/discover-alma-local.mjs in regular PowerShell for the headed manual-consent flow.' };
    await maps.screenshot({ path: path.join(evidence, 'readiness.png') }).catch(() => {});
    writeFileSync(path.join(evidence, 'discovery.json'), JSON.stringify(report, null, 2));
  } else {
    report = await runBoundedLookup({ context, extensionId, backendOrigin: fixtureApi.origin, appOrigin: origin, output: evidence, readiness });
  }
  await testInfo.attach('live-discovery-observations', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  expect(['AWAITING_IDENTITY_CONFIRMATION', 'NO_MATCHING_OBSERVED_RESULTS']).toContain(report.state);
});
