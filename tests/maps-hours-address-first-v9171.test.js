const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const appPath = path.join(root, 'app/growth-os-app.tsx');
const app = fs.existsSync(appPath) ? fs.readFileSync(appPath, 'utf8') : '';

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((marker) => background.indexOf(marker)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const ends = [
    background.indexOf('\nfunction ', start + 1),
    background.indexOf('\nasync function ', start + 1),
  ].filter((index) => index > start);
  return background.slice(start, ends.length ? Math.min(...ends) : background.length);
}

function evaluate(names, additions = {}) {
  const context = { URL, Date, Math, Map, Set, console, ...additions };
  vm.createContext(context);
  vm.runInContext(names.map(declaration).join('\n'), context);
  return context;
}

test('reads the full weekly schedule from the Google Maps hours aria-label and preserves it on candidates', async () => {
  const node = (textContent = '', attributes = {}) => ({
    textContent,
    innerText:textContent,
    isConnected:true,
    getAttribute(name) { return attributes[name] || null; },
    matches() { return false; },
    closest() { return null; },
  });
  const heading = node('Alma Chaab');
  const address = node('Didžioji g. 25, LT-13132 Kėdainiai');
  const hoursLabel = 'Opening hours: Monday: 11:00–22:00; Tuesday: 11:00–22:00; Wednesday: 11:00–22:00; Thursday: 11:00–22:00; Friday: 11:00–23:00; Saturday: 11:00–23:00; Sunday: 11:00–22:00';
  const hours = node('Open · closes 22:00', { 'aria-label':hoursLabel });
  const document = {
    title:'Alma Chaab - Google Maps',
    body:{ innerText:'Alma Chaab Didžioji g. 25 Kėdainiai', textContent:'Alma Chaab Didžioji g. 25 Kėdainiai' },
    querySelector(selector) {
      if (/^meta|^link|^a\[/.test(selector)) return null;
      if (selector.includes('data-item-id="address"')) return address;
      if (selector.includes('data-item-id="oh"')) return hours;
      if (selector.includes('h1')) return heading;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '[aria-label]') return [hours];
      if (selector.includes('data-item-id="oh"')) return [hours];
      return [];
    },
  };
  const context = evaluate(['extractMapsPlaceDetails'], {
    document,
    location:{ href:'https://www.google.com/maps/place/Alma+Chaab' },
    navigator:{ userAgent:'desktop' },
    innerWidth:1280,
    matchMedia() { return { matches:false }; },
  });
  const result = await context.extractMapsPlaceDetails();
  assert.equal(result.name, 'Alma Chaab');
  assert.match(result.hours, /^Monday: 11:00–22:00/);
  assert.match(result.hours, /Sunday: 11:00–22:00$/);
  assert.doesNotMatch(result.hours, /^Open ·/);

  const gateway = evaluate(['businessLookupFallbackV9130', 'publicBusinessLookupCandidateV9130'], {
    businessLookupTextV9130(value, limit = 10_000) { return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit); },
    businessLookupGoogleResultsV9150(value) { return Array.isArray(value) ? value : []; },
    validBusinessLookupSourceInputV9163() { return ''; },
    businessLookupCompanyResearchV9160(value) { return value || {}; },
    canonicalBusinessLookupMapsUrlV9152(url) { return url; },
    mapsPlaceKey(url) { return url; },
  });
  const candidate = gateway.publicBusinessLookupCandidateV9130({
    url:'https://www.google.com/maps/place/Alma+Chaab',
    fallback:{ name:result.name, address:result.address, hours:result.hours },
  }, 0);
  assert.equal(candidate.hours, result.hours);
  assert.equal(candidate.mapsObservationStatus.hours, 'observed');
});

test('recognizes Lithuanian cities with diacritics and summarizes equal versus other-city addresses', () => {
  const context = evaluate([
    'businessLookupTextV9130',
    'businessLookupComparableV9160',
    'businessLookupDomainV9160',
    'businessLookupCityV9161',
    'businessLookupIsRekvizitaiV9161',
    'businessLookupRekvizitaiCompanyRootV9163',
    'businessLookupAddressScoreV9160',
    'extractCompanyFactsV9160',
    'businessLookupLithuanianCityFromTextV9171',
    'businessResearchRegistryCandidateV9171',
  ]);
  assert.equal(context.businessLookupLithuanianCityFromTextV9171('Įmonės adresas: Šiauliai, Lietuva'), 'Šiauliai');

  const candidate = { name:'Alma Chaab', address:'Didžioji g. 25, LT-13132 Kėdainiai' };
  const source = (slug, addressValue, code) => ({
    title:`${slug}, UAB - Rekvizitai.lt`,
    url:`https://rekvizitai.vz.lt/imone/${slug}/`,
    sourceType:'registry',
    identityScore:92,
    readStatus:'observed',
    page:{
      title:`${slug}, UAB`, description:'', text:addressValue, lines:[], emails:[], phones:[], phoneDetails:[], openingHours:[], socialLinks:[],
      fieldRows:[{ label:'Adresas', value:addressValue }, { label:'Įmonės kodas', value:code }],
    },
  });
  const local = context.businessResearchRegistryCandidateV9171(candidate, source('chaab', 'Didžioji g. 25, LT-13132 Kėdainiai', '307075624'));
  const other = context.businessResearchRegistryCandidateV9171(candidate, source('chaab-vilnius', 'Vilniaus g. 3, LT-01102 Vilnius', '399999999'));
  assert.equal(local.sameAddress, true);
  assert.equal(local.otherCity, false);
  assert.equal(local.city, 'Kėdainiai');
  assert.equal(other.sameAddress, false);
  assert.equal(other.otherCity, true);
  assert.equal(other.city, 'Vilnius');
});

test('never merges codes, people, phones or addresses from an alternate Rekvizitai company', () => {
  const context = evaluate([
    'businessLookupTextV9130',
    'businessLookupComparableV9160',
    'businessLookupDomainV9160',
    'businessLookupIsRekvizitaiV9161',
    'businessLookupFactV9160',
    'extractCompanyFactsV9160',
    'mergeBusinessResearchFactsV9160',
  ]);
  const source = (slug, role, rows) => ({
    title:`${slug}, UAB - Rekvizitai.lt`, url:`https://rekvizitai.vz.lt/imone/${slug}/`, sourceType:'registry', registryMatchRole:role,
    identityScore:95, confidenceBand:'confirmed', readStatus:'observed', capturedAt:1,
    page:{ title:`${slug}, UAB`, description:'', text:'', lines:[], fieldRows:rows, emails:[], phones:[], phoneDetails:[], openingHours:[], socialLinks:[], observedAt:1 },
  });
  const suggestions = context.mergeBusinessResearchFactsV9160([
    source('chaab', 'selected', [
      { label:'Įmonės kodas', value:'307075624' },
      { label:'Adresas', value:'Didžioji g. 25, LT-13132 Kėdainiai' },
      { label:'Vadovas', value:'Irina Eid, vadovas' },
      { label:'Vadovo telefonas', value:'+370 647 28580' },
    ]),
    source('chaab-vilnius', 'alternate', [
      { label:'Įmonės kodas', value:'399999999' },
      { label:'Adresas', value:'Vilniaus g. 3, Vilnius' },
      { label:'Vadovas', value:'Wrong Person, vadovas' },
      { label:'Vadovo telefonas', value:'+370 600 00000' },
    ]),
  ], { name:'Alma Chaab' });
  assert.equal(suggestions.companyCode.value, '307075624');
  assert.deepEqual(Array.from(suggestions.managers, (fact) => fact.value), ['Irina Eid']);
  assert.deepEqual(Array.from(suggestions.phones, (fact) => fact.value), ['+370 647 28580']);
  assert.ok(suggestions.addresses.every((fact) => !/Vilnius/.test(fact.value)));
});

test('checks both lookup steps, selects the equal Kėdainiai address and keeps Vilnius separate', async () => {
  const queries = [];
  const opened = [];
  const localRoot = 'https://rekvizitai.vz.lt/imone/chaab/';
  const otherRoot = 'https://rekvizitai.vz.lt/imone/chaab-vilnius/';
  const comparable = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const companyRoot = (url) => {
    if (String(url || '').includes('/imone/chaab-vilnius/')) return otherRoot;
    if (String(url || '').includes('/imone/chaab/')) return localRoot;
    return '';
  };
  const city = (value) => /kėdainiai/i.test(String(value || '')) ? 'Kėdainiai' : /vilnius/i.test(String(value || '')) ? 'Vilnius' : '';
  const registrySummary = (candidate, source, selectedRoot = '') => {
    const url = companyRoot(source.url);
    if (!url) return null;
    const rows = source.page?.fieldRows || [];
    const address = rows.find((row) => row.label === 'Adresas')?.value || (/Vilnius/.test(source.snippet || '') ? 'Vilniaus g. 3, Vilnius' : /Kėdainiai/.test(source.snippet || '') ? 'Didžioji g. 25, LT-13132 Kėdainiai' : '');
    const observedCity = city(address || source.snippet);
    const targetCity = city(candidate.address);
    const sameAddress = comparable(address) === comparable(candidate.address);
    return {
      title:source.title || '', legalName:rows.find((row) => row.label === 'Oficialus pavadinimas')?.value || '', url, address, city:observedCity,
      companyCode:rows.find((row) => row.label === 'Įmonės kodas')?.value || '', identityScore:Number(source.identityScore || 0),
      addressMatchScore:sameAddress ? 40 : 0, sameAddress, otherCity:Boolean(targetCity && observedCity && targetCity !== observedCity),
      matchState:sameAddress ? 'same-address' : observedCity !== targetCity ? 'other-city' : 'different-or-unverified-address',
      matchBasis:sameAddress ? 'equal Maps address' : 'different city', readStatus:source.readStatus || 'snippet-only', selected:url === selectedRoot,
    };
  };
  const facts = {
    legalName:{ value:'Chaab, UAB', sourceUrl:localRoot }, companyCode:{ value:'307075624', sourceUrl:localRoot }, vatCode:null,
    registeredAddress:null, ownershipSummary:null, website:null, emails:[], phones:[{ value:'+370 647 28580', sourceUrl:localRoot }],
    addresses:[{ value:'Didžioji g. 25, LT-13132 Kėdainiai', sourceUrl:localRoot }], managers:[{ value:'Irina Eid', sourceUrl:localRoot }],
    directors:[], founders:[], owners:[], openingHours:[], socialProfiles:[],
  };
  const context = {
    URL, Date, Math, console,
    BUSINESS_RESEARCH_VERSION_V9171:'9.17.2',
    BUSINESS_SCAN_REKVIZITAI_VERSION_V9171:'9.17.2-missing-pieces-single-pass',
    publicBusinessLookupCandidateV9130(value) { return { ...value, mapsUrl:value.mapsUrl || value.url, name:value.name || 'Alma Chaab', address:value.address || '', website:value.website || '' }; },
    businessLookupTextV9130(value, limit = 60_000) { return String(value || '').replace(/\s+/g, ' ').trim().slice(0, limit); },
    businessLookupComparableV9160:comparable,
    businessLookupCityV9161:city,
    businessLookupLooksLithuanianV9167() { return true; },
    async assertRunActive() {}, async touchScan() {},
    businessLookupResearchQueriesV9160() { return [
      { id:'rekvizitai-name-address', queryGroup:'registry', query:'Alma Chaab Didžioji g. 25 Kėdainiai rekvizitai', maxPages:1, maxResults:8 },
      { id:'rekvizitai-name-city', queryGroup:'registry', query:'Alma Chaab rekvizitai Kėdainiai', maxPages:1, maxResults:8, deferred:true },
    ]; },
    async collectBusinessLookupGooglePageV9160(query) {
      queries.push(query.id);
      if (query.id === 'rekvizitai-name-address') return [{ id:'wrong', queryId:query.id, query:query.query, rank:1, title:'Chaab Vilnius, UAB', url:otherRoot, snippet:'Vilniaus g. 3, Vilnius' }];
      return [{ id:'local', queryId:query.id, query:query.query, rank:1, title:'Chaab, UAB', url:localRoot, snippet:'Didžioji g. 25, LT-13132 Kėdainiai' }];
    },
    businessLookupRekvizitaiResultMatchesV9162() { return true; },
    businessLookupRekvizitaiCompanyRootV9163:companyRoot,
    businessLookupRekvizitaiAliasContextV9166() { return { locatorAlias:true, sharedNameTokens:['chaab'], city:'Kėdainiai' }; },
    scoreBusinessIdentitySourceV9160(_candidate, source, page) {
      const local = companyRoot(page?.finalUrl || source.url) === localRoot;
      return { score:page ? 92 : 70, confidenceBand:page ? 'confirmed' : 'probable', sourceType:'registry', matchState:local ? 'address' : 'alias-locality', matchBasis:local ? 'name and address' : 'same name', sharedNameTokens:['chaab'], anchors:{ address:local ? 40 : 0, city:local ? 20 : 0 } };
    },
    businessLookupDomainV9160(url) { return new URL(url).hostname; },
    businessLookupIsRekvizitaiV9161(url) { return /rekvizitai/.test(String(url || '')); },
    businessResearchRegistryCandidateV9171:registrySummary,
    businessLookupRekvizitaiCompanionSourcesV9163(source) {
      const rootUrl = companyRoot(source.url);
      return [
        { ...source, url:rootUrl, companionType:'company' },
        { ...source, url:`${rootUrl}juridinis-asmuo/`, companionType:'registered-entity' },
        { ...source, url:`${rootUrl}vadovas/`, companionType:'management' },
      ];
    },
    async readBusinessResearchSourceV9160(source) {
      opened.push(source.url);
      const local = companyRoot(source.url) === localRoot;
      return { status:'observed', page:{
        title:local ? 'Chaab, UAB' : 'Chaab Vilnius, UAB', finalUrl:source.url, description:'', text:local ? 'Alma Chaab Kėdainiai' : 'Alma Chaab Vilnius', lines:[], emails:[], phones:[], phoneDetails:[], openingHours:[], socialLinks:[], observedAt:Date.now(),
        fieldRows:local ? [
          { label:'Oficialus pavadinimas', value:'Chaab, UAB' }, { label:'Įmonės kodas', value:'307075624' },
          { label:'Adresas', value:'Didžioji g. 25, LT-13132 Kėdainiai' }, { label:'Vadovas', value:'Irina Eid, vadovas' },
        ] : [
          { label:'Oficialus pavadinimas', value:'Chaab Vilnius, UAB' }, { label:'Įmonės kodas', value:'399999999' },
          { label:'Adresas', value:'Vilniaus g. 3, Vilnius' }, { label:'Vadovas', value:'Wrong Person, vadovas' },
        ],
      } };
    },
    businessResearchFieldCoverageV9168() { return { rootComplete:true, companyCode:true, address:true, manager:true, phone:true }; },
    mergeBusinessResearchFactsV9160(sources) {
      assert.ok(sources.some((source) => companyRoot(source.url) === otherRoot && source.registryMatchRole === 'alternate'));
      assert.ok(sources.some((source) => companyRoot(source.url) === localRoot && source.registryMatchRole === 'selected'));
      return facts;
    },
    businessLookupFactV9160({ field, value, role, source }) { return { field, value, role, sourceUrl:source.url, sourceTitle:source.title, sourceType:source.sourceType, identityScore:100, confidence:100, confidenceBand:'confirmed', observedAt:Date.now() }; },
    businessLookupGoogleResultsV9150(value) { return value; },
    businessLookupCompanyResearchV9160(value) { return value; },
  };
  vm.createContext(context);
  vm.runInContext(`${declaration('strictRegistryBridgeV1250')}\n${declaration('researchSelectedBusinessV9160')}`, context);
  const result = await context.researchSelectedBusinessV9160({
    name:'Alma Chaab', address:'Didžioji g. 25, LT-13132 Kėdainiai', hours:'Monday–Sunday 11:00–22:00', mapsUrl:'https://www.google.com/maps/place/Alma+Chaab',
  }, 'Lithuania', {}, { persistLookup:false, registryOnly:true, includeRegistry:true, includePublicWeb:false, runId:0 });

  assert.deepEqual(queries, ['rekvizitai-name-address', 'rekvizitai-name-city']);
  assert.equal(result.candidate.companyResearch.registrySelection.url, localRoot);
  assert.equal(result.candidate.companyResearch.registrySelection.sameAddress, true);
  assert.equal(result.candidate.companyResearch.registryAlternatives.length, 1);
  assert.equal(result.candidate.companyResearch.registryAlternatives[0].url, otherRoot);
  assert.equal(result.candidate.companyResearch.registryAlternatives[0].otherCity, true);
  assert.equal(result.candidate.companyResearch.suggestions.companyCode.value, '307075624');
  assert.equal(result.candidate.companyResearch.suggestions.managers[0].value, 'Irina Eid');
  assert.match(result.candidate.companyResearch.suggestions.openingHours[0].value, /Monday–Sunday/);
  assert.deepEqual(opened, [localRoot], 'only the best address-ranked company root should be opened');
  assert.ok(!opened.includes(otherRoot), 'other-city results stay listed without being opened');
});

test('shows Maps hours, selected address match and unmerged alternatives in every lead surface', () => {
  for (const source of [sidepanel, dossier]) {
    assert.match(source, /Opening hours|Hours/);
    assert.match(source, /Selected Rekvizitai company/);
    assert.match(source, /Other Rekvizitai companies/);
    assert.match(source, /not merged|never merged|kept separate/i);
  }
  assert.match(sidepanel, /Other Rekvizitai companies \(not merged\)/);
});
