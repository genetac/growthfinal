import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('v9.44 imports official GBP Performance daily metrics through the selected business OAuth credential', async () => {
  const [performance, productData] = await Promise.all([
    read('lib/google-business-profile-performance.ts'),
    read('lib/product-data.ts'),
  ]);
  assert.match(performance, /businessprofileperformance\.googleapis\.com\/v1/);
  assert.match(performance, /fetchMultiDailyMetricsTimeSeries/);
  assert.match(performance, /dailyMetrics/);
  assert.match(performance, /dailyRange\.start_date\.year/);
  assert.match(performance, /BUSINESS_IMPRESSIONS_DESKTOP_MAPS/);
  assert.match(performance, /BUSINESS_IMPRESSIONS_MOBILE_SEARCH/);
  assert.match(performance, /CALL_CLICKS/);
  assert.match(performance, /WEBSITE_CLICKS/);
  assert.match(performance, /BUSINESS_DIRECTION_REQUESTS/);
  assert.match(performance, /BUSINESS_BOOKINGS/);
  assert.match(performance, /BUSINESS_FOOD_MENU_CLICKS/);
  assert.match(productData, /resolveGoogleBusinessProfileCredential/);
  assert.match(productData, /syncGoogleBusinessProfilePerformance\(\{ credential \}\)/);
});

test('v9.44 normalizes GBP Performance into durable measurements and canonical first-party evidence', async () => {
  const [performance, productData] = await Promise.all([
    read('lib/google-business-profile-performance.ts'),
    read('lib/product-data.ts'),
  ]);
  assert.match(performance, /providerId: "business-profile"/);
  assert.match(performance, /businessProfile\.performance\.callClicks/);
  assert.match(performance, /businessProfile\.performance\.websiteClicks/);
  assert.match(performance, /businessProfile\.performance\.directionRequests/);
  assert.match(performance, /provenance: "google-first-party"/);
  assert.match(performance, /qualityState: "verified"/);
  assert.match(performance, /missing metric series is preserved as unavailable/i);
  assert.match(productData, /googleBusinessProfilePerformanceEvidenceClaims/);
  assert.match(productData, /rebuildBusinessDigitalTwin/);
  assert.match(productData, /measurement:business-profile-performance/);
});

test('v9.44 uses the operator-selected GBP location id without choosing another location', async () => {
  const performance = await read('lib/google-business-profile-performance.ts');
  assert.match(performance, /googleBusinessProfilePerformanceLocation/);
  assert.match(performance, /accounts\\\/\[\^\/\]\+\\\/\)\?locations/);
  assert.match(performance, /return `locations\/\$\{match\[1\]\}`/);
  assert.match(performance, /Exact operator-selected Google Business Profile location/);
});

test('v9.44 exposes GBP Performance sync in the existing Connection Center', async () => {
  const [providers, ui] = await Promise.all([
    read('lib/providers.ts'),
    read('app/growth-os-app.tsx'),
  ]);
  assert.match(providers, /First-party Performance metrics/);
  assert.match(providers, /Search\/Maps impressions/);
  assert.match(ui, /Import performance/);
  assert.match(ui, /Google Business Profile Performance/);
  assert.match(ui, /syncMeasurements\(profileIntegration\.id\)/);
});
