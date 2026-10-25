const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const background = read('background.js');
const dossier = read('dossier.js');
const types = read('lib/types.ts');
const productData = read('lib/product-data.ts');
const presentation = read('lib/dossier-presentation.ts');
const app = read('app/growth-os-app.tsx');

test('v9.18.2 stores Maps as durable evidence beside Rekvizitai', () => {
  assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(root, 'product.config.json'), 'utf8')).extensionRuntimeVersion);
  assert.match(background, /function buildMapsEvidenceSnapshotV9182/);
  assert.match(background, /mapsEvidence:\s*buildMapsEvidenceSnapshotV9182\(item\)/);
  assert.match(background, /merged\.mapsEvidence\s*=\s*buildMapsEvidenceSnapshotV9182\(merged\)/);
  assert.match(background, /scannerVersion:\s*'1\.25\.0-first-analysis'/);
});

test('exact business scan reuses the selected Maps tab without navigating or clicking it', () => {
  assert.match(background, /visibleMapsTabIdV9184/);
  assert.match(background, /if \(preferred\?\.id && isSupportedMapsUrlV74\(preferred\.url \|\| ''\)\) tab = preferred/);
  assert.match(background, /for \(let attempt = 0; attempt < 4; attempt\+\+\)/);
  assert.match(background, /mergeMapsProfileObservationV9175\(strongest, result\)/);
  const start = background.indexOf('async function scrapeMapsPlace');
  const end = background.indexOf('// ─── Google search helpers', start);
  const source = background.slice(start, end);
  assert.doesNotMatch(source, /chrome\.tabs\.create|chrome\.tabs\.update|\.click\s*\(/);
});

test('Unified Dossier recovers Maps facts even when top-level scan fields were lost', () => {
  const start = dossier.indexOf('function mapsFactsV9182');
  const endMarker = '\n\n\n// v8.20';
  const end = dossier.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'mapsFactsV9182 must be present');
  const source = dossier.slice(start, end);
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${source}; result = mapsFactsV9182({\n    name: 'Alma Chaab',\n    address: '', phone: '', hours: '', mapsWebsite: '',\n    mapsEvidence: {\n      mapsUrl: 'https://www.google.com/maps/place/Alma+Chaab',\n      address: 'Didžioji g. 1, Kėdainiai',\n      phone: '+370 600 00000',\n      hours: 'Monday 11:00–22:00; Tuesday 11:00–22:00',\n      mapsWebsite: 'https://almachaab.example/',\n      rating: 4.8, reviewCount: 123,\n      observations: []\n    }\n  });`, context);
  assert.equal(context.result.address, 'Didžioji g. 1, Kėdainiai');
  assert.equal(context.result.phone, '+370 600 00000');
  assert.match(context.result.hours, /Monday 11:00/);
  assert.equal(context.result.mapsWebsite, 'https://almachaab.example/');
  assert.equal(context.result.rating, 4.8);
  assert.equal(context.result.reviewCount, 123);
});

test('extension dossier prints Maps profile facts directly', () => {
  assert.match(dossier, /GOOGLE MAPS PROFILE · OBSERVED BUSINESS FACTS/);
  assert.match(dossier, /Start with the facts customers can actually see/);
  assert.match(dossier, /Working hours/);
  assert.match(dossier, /Website on Maps/);
});

test('hosted Growth OS preserves Maps profile evidence through import and dossier presentation', () => {
  assert.match(types, /export type MapsProfileEvidence/);
  assert.match(types, /mapsProfile\?: MapsProfileEvidence/);
  assert.match(productData, /function extensionMapsProfileEvidence/);
  assert.match(productData, /mapsProfile,\n\s*coverage:/);
  assert.match(presentation, /const maps = bundle\.mapsProfile/);
  assert.match(presentation, /Google Maps working hours/);
  assert.match(app, /Google Maps profile · observed/);
  assert.match(app, /dossier\.identity\.hours/);
});
