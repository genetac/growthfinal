const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const mapsGateway = fs.readFileSync(path.join(root, 'maps-workspace-toggle-v9120.js'), 'utf8');

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((marker) => background.indexOf(marker)).filter((i) => i >= 0).sort((a,b)=>a-b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const ends = [background.indexOf('\nfunction ', start + 1), background.indexOf('\nasync function ', start + 1)].filter((i) => i > start);
  return background.slice(start, ends.length ? Math.min(...ends) : background.length);
}

function evaluate(names) {
  const context = { Date, Math, Map, Set, console };
  vm.createContext(context);
  vm.runInContext(names.map(declaration).join('\n'), context);
  return context;
}

test('incomplete reopened Maps DOM cannot erase phone/hours/browser research already observed', () => {
  const context = evaluate(['safeBusinessCategoryV9161', 'mergeMapsProfileObservationV9175']);
  const fallback = {
    name:'Alma Chaab',
    address:'Didžioji g. 25, Kėdainiai',
    phone:'+370 612 34 567',
    hours:'Monday–Sunday 11:00–22:00',
    mapsWebsite:'https://almachaab.example/',
    mapsObservationStatus:{ name:'observed', address:'observed', phone:'observed', hours:'observed', website:'observed' },
    companyResearch:{ status:'review-ready', suggestions:{ legalName:{ value:'UAB Chaab' } } }
  };
  const reopened = {
    name:'Alma Chaab',
    address:'Didžioji g. 25, Kėdainiai',
    phone:null,
    hours:null,
    mapsWebsite:null,
    mapsObservationStatus:{ name:'observed', address:'observed', phone:'not-observed', hours:'not-observed', website:'not-observed' },
    mapsCapture:{ source:'browser-dom' }
  };
  const merged = context.mergeMapsProfileObservationV9175(fallback, reopened);
  assert.equal(merged.phone, '+370 612 34 567');
  assert.equal(merged.hours, 'Monday–Sunday 11:00–22:00');
  assert.equal(merged.mapsWebsite, 'https://almachaab.example/');
  assert.equal(merged.companyResearch.status, 'review-ready');
  assert.equal(merged.mapsObservationStatus.phone, 'observed');
  assert.equal(merged.mapsObservationStatus.hours, 'observed');
  assert.equal(merged.mapsCapture.preservedPriorObservation, true);
});

test('field-level Maps observations are surfaced in Evidence and Overview', () => {
  assert.match(background, /browserObservations:\s*mapsBrowserObservations/);
  assert.match(background, /Google Maps profile \(browser observation\).*observations: mapsBrowserObservations/s);
  assert.match(dossier, /Google Maps browser observations/);
  assert.match(dossier, /Maps browser evidence:/);
  assert.match(dossier, /Maps phone:/);
  assert.match(dossier, /Working hours:/);
  assert.match(sidepanel, /Browser observation/);
});

test('persistent Maps gateway reads semantic phone and hours fields from visible cards', () => {
  assert.match(mapsGateway, /data-item-id\^="phone"/);
  assert.match(mapsGateway, /data-item-id="oh"/);
  assert.match(mapsGateway, /darbo valandos/);
});
