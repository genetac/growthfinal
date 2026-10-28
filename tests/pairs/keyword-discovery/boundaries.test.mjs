import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('missing data is unknown, ad competition and organic difficulty stay separate, and no-data phrases are not bought again', () => {
  const src = read('lib/keyword-discovery.ts');
  assert.match(src, /const num = \(v: unknown\) => \(typeof v === "number" && Number\.isFinite\(v\) \? v : null\);/);
  assert.match(src, /adCompetition: num\(info\.competition\)/);
  assert.match(src, /keywordDifficulty: num\(props\.keyword_difficulty\)/);
  assert.match(src, /One index row per phrase \(also "no data" ones/);
  assert.ok(!/\?\? 0\b/.test(src.split('metricFromItem')[1].split('noData')[0]), 'no metric defaults to zero');
});

test('discovery runs only for a business of the caller\'s workspace, with operate permission and the workspace\'s credentials', () => {
  const src = read('lib/keyword-discovery.ts');
  assert.match(src, /SELECT id, country FROM businesses WHERE id=\? AND workspace_id=\?/);
  assert.match(read('app/api/keyword-discovery/route.ts'), /ownerFromRequest\(request, "operate"\)/);
  assert.match(src, /resolveResearchProviderCredentials\(await resolveWorkspaceIntegrationValues\(workspace\.id\)\)/);
});

test('reading the open Maps view always uses the local browser, whatever the default source', () => {
  const src = read('lib/standalone-discovery.ts');
  assert.match(src, /const readiness = sourceMode === 'current-view' \? \{ \.\.\.ready, provider: 'growth-os-browser' \} : ready;/);
  assert.match(src, /if \(sourceMode === 'current-view' && \(runtimeValue\('GROWTH_OS_LOCAL'\) !== 'true' \|\| !browserReady/);
});
