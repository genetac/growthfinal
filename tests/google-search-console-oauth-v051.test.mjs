import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const connections = fs.readFileSync('lib/google-search-console-connections.ts','utf8');
const providers = fs.readFileSync('lib/providers.ts','utf8');
const product = fs.readFileSync('lib/product-data.ts','utf8');

test('v0.51 Search Console uses per-business read-only OAuth with exact property selection', () => {
  assert.match(connections, /webmasters\.readonly/);
  assert.match(connections, /status: "needs_property"/);
  assert.match(connections, /Choose a Search Console property returned by the authorized Google account/);
  assert.match(connections, /refreshTokenEncrypted/);
  assert.match(product, /resolveGoogleSearchConsoleCredential/);
  assert.match(product, /syncSearchConsoleMeasurements\(business, credential\)/);
  assert.match(providers, /credential\?\.accessToken \|\| runtimeValue\("SEARCH_CONSOLE_ACCESS_TOKEN"\)/);
});
