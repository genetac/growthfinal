import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=(p)=>fs.readFileSync(p,'utf8');

test('rc.30.3 enforces Unified as the only editable Scout source',()=>{
  assert.equal(fs.existsSync('manifest.json'),true);
  assert.equal(fs.existsSync('chrome-extension'),false);
  assert.equal(fs.existsSync('growth-os-core/apps/extension'),false);
  const contract=read('scripts/scout-source-contract.mjs');
  const scout=read('scripts/package-scout-release.mjs');
  const unified=read('scripts/package-unified-release.mjs');
  assert.match(contract,/source: 'unified-root'/);
  assert.match(contract,/sourceFingerprint/);
  assert.match(scout,/discoverScoutSourceFiles/);
  assert.match(scout,/SCOUT_PROVENANCE_FILE/);
  assert.match(unified,/SCOUT_PROVENANCE_FILE/);
  assert.match(scout,/Duplicate Scout tree detected/);
  assert.doesNotMatch(scout,/chrome-extension\//);
});

test('Unified and standalone Scout have a mandatory pair-verification path',()=>{
  const pkg=JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['package:all'],'node scripts/package-all-releases.mjs');
  assert.equal(pkg.scripts['verify:release-pair'],'node scripts/verify-release-pair.mjs');
  const all=read('scripts/package-all-releases.mjs');
  const pair=read('scripts/verify-release-pair.mjs');
  assert.match(all,/package-unified-release\.mjs/);
  assert.match(all,/package-scout-release\.mjs/);
  assert.match(all,/verify-release-pair\.mjs/);
  assert.match(pair,/sourceFingerprint/);
  assert.match(pair,/Packaged Scout file differs between Unified and standalone archives/);
});

test('runtime release truth is derived rather than pinned to stale 9.63.0.0',()=>{
  const config=JSON.parse(read('product.config.json'));
  const manifest=JSON.parse(read('manifest.json'));
  const safety=JSON.parse(read('release-safety-manifest-v9584.json'));
  assert.match(config.extensionRuntimeVersion,/^\d+\.\d+\.\d+\.\d+$/);
  assert.equal(manifest.version,config.extensionRuntimeVersion);
  assert.equal(safety.version,config.extensionRuntimeVersion);
  assert.doesNotMatch(safety.manualGate,/Load manifest 9\.63\.0\.0/);
  assert.match(safety.manualGate,/product\.config\.json/);
});
