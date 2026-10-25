const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const gateway = fs.readFileSync(path.join(root, 'maps-workspace-toggle-v9120.js'), 'utf8');

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((m) => background.indexOf(m)).filter((i) => i >= 0).sort((a,b)=>a-b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const ends = [background.indexOf('\nfunction ', start + 1), background.indexOf('\nasync function ', start + 1)].filter((i)=>i>start);
  return background.slice(start, ends.length ? Math.min(...ends) : background.length);
}

function node(text = '', attrs = {}) {
  return {
    textContent:text, innerText:text, isConnected:true,
    getAttribute(name){ return attrs[name] ?? null; },
    querySelector(){ return null; },
    matches(){ return false; }, closest(){ return null; },
    click() {},
  };
}

test('v9.18.3 aggregates separate Maps weekday accessibility rows into working hours', async () => {
  const heading = node('Alma Chaab');
  const address = node('Address: Didžioji g. 25, Kėdainiai', {'aria-label':'Address: Didžioji g. 25, Kėdainiai'});
  const control = node('Atidaryta · Uždaroma 22:00', {'data-item-id':'oh', 'aria-label':'Atidaryta · Uždaroma 22:00'});
  const weekdayRows = [
    node('', {'aria-label':'Pirmadienis, 11:00–22:00'}),
    node('', {'aria-label':'Antradienis, 11:00–22:00'}),
    node('', {'aria-label':'Trečiadienis, 11:00–22:00'}),
    node('', {'aria-label':'Ketvirtadienis, 11:00–22:00'}),
    node('', {'aria-label':'Penktadienis, 11:00–23:00'}),
    node('', {'aria-label':'Šeštadienis, 11:00–23:00'}),
    node('', {'aria-label':'Sekmadienis, 11:00–22:00'}),
  ];
  const document = {
    title:'Alma Chaab - Google Maps',
    body:{ innerText:'Alma Chaab\nAtidaryta · Uždaroma 22:00', textContent:'Alma Chaab Atidaryta Uždaroma 22:00' },
    querySelector(selector) {
      if (selector.includes('data-item-id="address"')) return address;
      if (selector.includes('data-item-id="oh"') || selector.includes('data-item-id*="oh"')) return control;
      if (selector.includes('h1')) return heading;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') return [];
      if (selector.includes('[aria-label], [data-tooltip]')) return [control, ...weekdayRows];
      if (selector.includes('[aria-label]')) return [control, ...weekdayRows];
      if (selector.includes('data-item-id="oh"') || selector.includes('data-item-id*="oh"')) return [control];
      if (selector.includes('table tr') || selector.includes('[role="table"]')) return [];
      if (selector.includes('a[href^="http"]')) return [];
      return [];
    },
  };
  const context = { document, location:{href:'https://www.google.com/maps/search/Alma+Chaab'}, navigator:{userAgent:'desktop'}, innerWidth:1200, matchMedia:()=>({matches:false}), URL, console, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(declaration('extractMapsPlaceDetails'), context);
  const result = await context.extractMapsPlaceDetails();
  assert.equal(result.name, 'Alma Chaab');
  assert.match(result.hours, /Pirmadienis, 11:00–22:00/);
  assert.match(result.hours, /Sekmadienis, 11:00–22:00/);
  assert.equal(result.mapsObservationStatus.hours, 'observed');
});

test('persistent Maps gateway keeps live hours but never clicks Maps UI', () => {
  assert.match(gateway, /liveActiveProfile/);
  assert.match(gateway, /readActiveProfileHours/);
  assert.match(gateway, /expandHoursAndRefresh/);
  assert.match(gateway, /activeProfile:\s*liveActiveProfile/);
  assert.match(background, /gateway\?\.activeProfile\?\.name/);
  assert.doesNotMatch(gateway.slice(gateway.indexOf('const expandHoursAndRefresh'), gateway.indexOf('const live = new Map')), /\.click\(/);
  assert.doesNotMatch(background, /expandHours:true/);
});

test('v9.42 rejects Maps action label "Opens 360 view" as working hours', async () => {
  const heading = node('Alma Chaab');
  const address = node('Address: Didžioji g. 25, Kėdainiai', {'aria-label':'Address: Didžioji g. 25, Kėdainiai'});
  const fakeHoursAction = node('Opens 360 view', {'aria-label':'Opens 360 view'});
  const document = {
    title:'Alma Chaab - Google Maps',
    body:{ innerText:'Alma Chaab\nOpens 360 view\nDidžioji g. 25, Kėdainiai', textContent:'Alma Chaab Opens 360 view Didžioji g. 25, Kėdainiai' },
    querySelector(selector) {
      if (selector.includes('data-item-id="address"')) return address;
      if (selector.includes('h1')) return heading;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') return [];
      if (selector.includes('[aria-label], [data-tooltip]')) return [fakeHoursAction];
      if (selector.includes('[aria-label]')) return [fakeHoursAction];
      if (selector.includes('table tr') || selector.includes('[role="table"]')) return [];
      if (selector.includes('a[href^="http"]')) return [];
      return [];
    },
  };
  const context = { document, location:{href:'https://www.google.com/maps/place/Alma+Chaab'}, navigator:{userAgent:'Android Mobile'}, innerWidth:420, matchMedia:()=>({matches:true}), URL, console, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(declaration('extractMapsPlaceDetails'), context);
  const result = await context.extractMapsPlaceDetails();
  assert.equal(result.name, 'Alma Chaab');
  assert.equal(result.hours, null);
  assert.equal(result.mapsObservationStatus.hours, 'not-observed');
});

test('v9.42 reads Maps business category from semantic aria-label on mobile', async () => {
  const heading = node('Alma Chaab');
  const address = node('Address: Didžioji g. 25, Kėdainiai', {'aria-label':'Address: Didžioji g. 25, Kėdainiai'});
  const category = node('', {'aria-label':'Category: Lebanese restaurant'});
  const document = {
    title:'Alma Chaab - Google Maps',
    body:{ innerText:'Alma Chaab\nLebanese restaurant\nDidžioji g. 25, Kėdainiai', textContent:'Alma Chaab Lebanese restaurant Didžioji g. 25, Kėdainiai' },
    querySelector(selector) {
      if (selector.includes('data-item-id="address"')) return address;
      if (selector.includes('h1')) return heading;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') return [];
      if (selector.includes('pane.rating.category') || selector.includes('aria-label^="Category:"') || selector.includes('aria-label*="category"')) return [category];
      if (selector.includes('[aria-label], [data-tooltip]')) return [category];
      if (selector.includes('[aria-label]')) return [category];
      if (selector.includes('table tr') || selector.includes('[role="table"]')) return [];
      if (selector.includes('a[href^="http"]')) return [];
      return [];
    },
  };
  const context = { document, location:{href:'https://www.google.com/maps/place/Alma+Chaab'}, navigator:{userAgent:'Android Mobile'}, innerWidth:420, matchMedia:()=>({matches:true}), URL, console, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(declaration('extractMapsPlaceDetails'), context);
  const result = await context.extractMapsPlaceDetails();
  assert.equal(result.category, 'Lebanese restaurant');
  assert.equal(result.mapsObservationStatus.category, 'observed');
});

test('v9.42 persistent Maps gateway and merge layer reject 360-view UI as hours', () => {
  assert.match(gateway, /suspiciousHoursUiV1260/);
  assert.match(gateway, /nonHoursUiPattern/);
  assert.match(gateway, /360\\s\*view/);
  assert.match(gateway, /if \(suspiciousHoursUiV1260\(value\)\) continue/);
  const merge = declaration('mergeMapsProfileObservationV9175');
  assert.match(merge, /suspiciousHours/);
  assert.match(merge, /out\.hours = null/);
  assert.match(merge, /status\.hours = 'not-observed'/);
});
