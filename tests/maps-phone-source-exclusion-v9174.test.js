const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((marker) => background.indexOf(marker)).filter((i) => i >= 0).sort((a,b)=>a-b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const ends = [background.indexOf('\nfunction ', start + 1), background.indexOf('\nasync function ', start + 1)].filter((i) => i > start);
  return background.slice(start, ends.length ? Math.min(...ends) : background.length);
}

function evaluate(names, additions = {}) {
  const context = { URL, URLSearchParams, Date, Math, Map, Set, console, ...additions };
  vm.createContext(context);
  vm.runInContext(names.map(declaration).join('\n'), context);
  return context;
}

test('blocks kedainiutvic.lt from business fallback evidence', () => {
  const context = evaluate(['businessLookupTextV9130','businessLookupDomainV9160','businessResearchBlockedDomainV9174','businessLookupGoogleResultsV9150']);
  assert.equal(context.businessResearchBlockedDomainV9174('https://kedainiutvic.lt/turizmas/lt/apie-mus/kontaktai'), true);
  assert.equal(context.businessResearchBlockedDomainV9174('https://www.kedainiutvic.lt/anything'), true);
  assert.equal(context.businessResearchBlockedDomainV9174('https://alma-chaab.example/'), false);
  const results = context.businessLookupGoogleResultsV9150([
    { rank:1, title:'Kėdainių TVIC', url:'https://kedainiutvic.lt/turizmas/lt/apie-mus/kontaktai', snippet:'many unrelated contacts' },
    { rank:2, title:'Official business', url:'https://alma-chaab.example/', snippet:'official' },
  ]);
  assert.equal(results.length, 1);
  assert.equal(results[0].domain, 'alma-chaab.example');
});

test('reads Maps phone from phone:tel data-item-id without a tel anchor', async () => {
  const node = (textContent = '', attributes = {}) => ({
    textContent, innerText:textContent, isConnected:true,
    getAttribute(name) { return attributes[name] || null; },
    matches() { return false; }, closest() { return null; },
  });
  const heading = node('Alma Chaab');
  const address = node('Didžioji g. 25, Kėdainiai');
  const phoneButton = node('', { 'data-item-id':'phone:tel:+370 612 34 567', 'aria-label':'Phone: +370 612 34 567' });
  const document = {
    title:'Alma Chaab - Google Maps',
    body:{ innerText:'Alma Chaab\nDidžioji g. 25, Kėdainiai', textContent:'Alma Chaab Didžioji g. 25 Kėdainiai' },
    querySelector(selector) {
      if (/^meta|^link|^a\[/.test(selector)) return null;
      if (selector.includes('data-item-id="address"')) return address;
      if (selector.includes('data-item-id^="phone"')) return phoneButton;
      if (selector.includes('h1')) return heading;
      return null;
    },
    querySelectorAll(selector) {
      if (selector.includes('[data-item-id^="phone"]')) return [phoneButton];
      return [];
    },
  };
  const context = evaluate(['extractMapsPlaceDetails'], {
    document,
    location:{ href:'https://www.google.com/maps/place/Alma+Chaab' },
    navigator:{ userAgent:'desktop' }, innerWidth:1280,
    matchMedia() { return { matches:false }; },
    setTimeout(fn) { fn(); return 0; },
  });
  const result = await context.extractMapsPlaceDetails();
  assert.equal(result.name, 'Alma Chaab');
  assert.equal(result.phone, '+370 612 34 567');
  assert.equal(result.activeProfileDetected, true);
});
