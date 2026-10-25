const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const productConfig = JSON.parse(fs.readFileSync(path.join(root, 'product.config.json'), 'utf8'));

function declaration(name) {
  const markers = [`function ${name}`, `async function ${name}`];
  const start = markers.map((marker) => background.indexOf(marker)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  assert.ok(Number.isInteger(start), `${name} must exist`);
  const candidates = [
    background.indexOf('\nfunction ', start + 1),
    background.indexOf('\nasync function ', start + 1),
  ].filter((index) => index > start);
  const end = candidates.length ? Math.min(...candidates) : background.length;
  return background.slice(start, end);
}

test('cleans every common quote wrapper and never adds Google quote operators', () => {
  const context = { URL, console };
  vm.createContext(context);
  vm.runInContext([
    declaration('businessLookupTextV9130'),
    declaration('businessLookupCityV9161'),
    declaration('businessLookupCleanCompanyNameV9162'),
    declaration('businessLookupGoogleQueryV9150'),
    declaration('buildQueries'),
  ].join('\n'), context);

  for (const input of [',,Alma Chaab"', '"Alma Chaab"', '„Alma Chaab“', '«Alma Chaab»', '&quot;Alma Chaab&quot;']) {
    assert.equal(context.businessLookupCleanCompanyNameV9162(input), 'Alma Chaab');
  }
  assert.equal(
    context.businessLookupGoogleQueryV9150({ name:'„Alma Chaab“', address:'Didžioji g. 25, Kėdainiai, Lithuania' }),
    'Alma Chaab rekvizitai Kėdainiai',
  );
  const websiteQueries = Array.from(context.buildQueries(',,Alma Chaab"', 'Didžioji g. 25, Kėdainiai, Lithuania'));
  assert.ok(websiteQueries.length > 0);
  websiteQueries.forEach((query) => assert.doesNotMatch(query, /["“”„«»]/));
});

test('finds a Rekvizitai company link even when Google wraps it in a redirect URL', () => {
  const target = 'https://rekvizitai.vz.lt/imone/chaab/';
  const href = `https://www.google.com/url?q=${encodeURIComponent(target)}&sa=U`;
  const anchor = {
    href,
    textContent:'Chaab, UAB - Rekvizitai.lt',
    parentElement:null,
    getAttribute(name) { return name === 'href' ? href : name === 'aria-label' ? 'Chaab, UAB - Rekvizitai.lt' : ''; },
    closest() { return null; },
    querySelector() { return null; },
  };
  const context = {
    URL,
    location:{ href:'https://www.google.com/search?q=Alma+Chaab+rekvizitai+Kedainiai' },
    document:{
      querySelectorAll() { return [anchor]; },
      documentElement:{ innerHTML:'' },
    },
  };
  vm.createContext(context);
  vm.runInContext(declaration('extractGoogleRekvizitaiResultsV9167'), context);
  const results = context.extractGoogleRekvizitaiResultsV9167();
  assert.equal(results.length, 1);
  assert.equal(results[0].url, target);
  assert.match(results[0].title, /Chaab, UAB/);
});

test('runs API-free Rekvizitai identity research inside the deterministic First Analysis scan', () => {
  assert.equal(manifest.version, productConfig.extensionRuntimeVersion);
  const scanEntry = declaration('scanEntry');
  const registryIndex = scanEntry.indexOf('researchScannedBusinessRekvizitaiV9167');
  assert.ok(registryIndex > 0, 'scanEntry must invoke public Rekvizitai research');
  assert.doesNotMatch(scanEntry, /Finding the likely official website/);
  assert.match(scanEntry, /First Analysis complete · Maps \+ strict Rekvizitai identity \+ website\/profile diagnostics saved · AI Review optional/);
  assert.match(background, /persistLookup:false, registryOnly:true, includeRegistry:registryEligible, includePublicWeb:false/);
  assert.match(background, /visibleRegistryTab:options\?\.visibleRegistryTab !== false, visibleSourceTabs:false/);
  assert.match(background, /rekvizitaiCandidateLimit:Math\.max\(1, Math\.min\(3/);
  assert.match(background, /BUSINESS_SCAN_REKVIZITAI_VERSION_V9171/);
  assert.match(background, /businessScanHasCurrentRekvizitaiV9167\(item\)/);
  assert.match(background, /extractGoogleRekvizitaiResultsV9167/);
  assert.match(background, /Discovery stops at identity confirmation/);
});

test('executes the real name lookup with a clean Maps name and waits for confirmation', async () => {
  let openedMapsUrl = '';
  let researchCall = null;
  const context = {
    URL,
    URLSearchParams,
    console,
    BUSINESS_LOOKUP_STATE_KEY_V9130:'growthOsBusinessLookupV9130',
    chrome:{ storage:{ local:{ async set() {} } } },
    validBusinessLookupMapsInputV9130(value) { return /^https:\/\/www\.google\.com\/maps/.test(String(value || '')) ? value : ''; },
    validBusinessLookupSourceInputV9163() { return ''; },
    businessLookupSearchUrlV9150() { return true; },
    async readBusinessSourceSeedV9163() { return null; },
    async openNormalBrowserTabV9680(url) { openedMapsUrl = url; return { id:7, url }; },
    async waitForGrowthOsMapsTabV9640() { return { id:7, url:openedMapsUrl }; },
    async rememberMapsTabV74() {},
    async collectActiveBusinessLookupCandidateV9150() { return null; },
    directMapsPlaceUrlV9130() { return false; },
    async collectBusinessLookupCandidatesV9130() {
      return [{ name:'Alma Chaab', address:'Didžioji g. 25, Kėdainiai, Lithuania', mapsUrl:'https://www.google.com/maps/place/Alma+Chaab' }];
    },
    mergeBusinessLookupCandidatesV9150(values) { return values; },
    businessLookupCountryIsLithuaniaV9160() { return true; },
    businessLookupLooksLithuanianV9167() { return true; },
    businessLookupCompanyResearchV9160(value) { return value || {}; },
    async projectBusinessLookupToScanV1250(candidate, phase) { return { candidate, phase }; },
    async persistBusinessLookupProgressV9150(base, candidates, status) { return { ...base, candidates, status }; },
    async researchSelectedBusinessV9160(candidate, country, base) {
      researchCall = { candidate, country, base };
      return { candidate:{ ...candidate, identityLocked:true, companyResearch:{ status:'review-ready' } }, lookup:{ status:'company-review-ready' } };
    },
  };
  vm.createContext(context);
  const runLookupDeclaration = declaration('runBusinessLookupV9130').split('\nchrome.runtime.onMessage.addListener')[0];
  vm.runInContext([
    declaration('businessLookupTextV9130'),
    declaration('businessLookupComparableV9160'),
    declaration('businessLookupCleanCompanyNameV9162'),
    runLookupDeclaration,
  ].join('\n'), context);
  const result = await context.runBusinessLookupV9130({ companyName:',,Alma Chaab"', country:'Lithuania' });
  const mapsQuery = new URL(openedMapsUrl).searchParams.get('query');
  assert.equal(mapsQuery, 'Alma Chaab, Lithuania');
  assert.doesNotMatch(mapsQuery, /["“”„«»]/);
  assert.equal(result.mode, 'candidates');
  assert.equal(result.candidates[0].name, 'Alma Chaab');
  assert.equal(result.candidates[0].identityLocked, false);
  assert.equal(result.candidates[0].operatorApproved, false);
  assert.equal(researchCall, null, 'discovery must not invoke registry research');
});

test('executes scanEntry through Maps + strict registry identity into deterministic First Analysis', async () => {
  const stages = [];
  const context = {
    console,
    Date,
    chrome:{ permissions:{ async contains() { return false; } } },
    async touchScan(_runId, stage) { stages.push(stage); },
    async scrapeMapsPlace() { return { name:'Alma Chaab', address:'Didžioji g. 25, Kėdainiai, Lithuania', mapsWebsite:'' }; },
    async assertRunActive() {},
    businessLookupIdentityMatchesV9152() { return true; },
    normalizeItem(value) { return { ...value, contacts:Array.isArray(value.contacts) ? value.contacts : [] }; },
    mapsPlaceKey(value) { return value; },
    businessLookupLooksLithuanianV9167() { return true; },
    async researchScannedBusinessRekvizitaiV9167(item) {
      stages.push('registry-function-called');
      return { ...item, companyResearch:{ scanIntegrationVersion:'1.25.0-strict-rekvizitai-first-analysis', registryAttempted:true, suggestions:{} }, registryEvidence:{ eligible:true, status:'unavailable' } };
    },
    isCancelledError() { return false; },
    businessLookupGoogleQueryV9150() { return 'Alma Chaab rekvizitai Kėdainiai'; },
    businessLookupCompanyResearchV9160(value) { return value; },
    businessLookupTextV9130(value) { return String(value || ''); },
    businessResearchRegistryEvidenceV9167() { return {}; },
    scanAnalysisDepthV1250() { return 'peer-fast'; },
    ownedWebsiteCandidateV1250() { return null; },
    websiteAuditBuildersV9570() { return { buildGeoAudit() { return { score:20 }; }, buildLocalSeoAudit() { return { score:40 }; } }; },
    buildOpportunityScore() { return { score:55, coveragePercent:50 }; },
    buildDeterministicFirstAnalysisV1250(item, mode) { return { status:'complete', mode, generatedWithoutAi:true, scores:{ opportunityGap:55, geoAnswerReadiness:item.geoAudit?.score ?? null, localSearchReadiness:item.localSeoAudit?.score ?? null } }; },
    buildGbpAudit() { return {}; },
    buildReviewAudit() { return {}; },
    needsLookup() { return false; },
    buildEvidenceMeta() { return {}; },
    applyMapsEvidenceSnapshotV9182(value) { return value; },
    buildMapsEvidenceSnapshotV9182(value) { return { name:value.name || null, address:value.address || null, phone:value.phone || null, hours:value.hours || null, mapsWebsite:value.mapsWebsite || null }; },
    async hydrateLeadWorkflow(value) { return value; },
  };
  vm.createContext(context);
  vm.runInContext(declaration('scanEntry'), context);
  const output = await context.scanEntry({ url:'https://www.google.com/maps/place/Alma+Chaab', fallback:{} }, 11);
  assert.equal(output.companyResearch.registryAttempted, true);
  assert.ok(stages.indexOf('registry-function-called') > stages.indexOf('Reading Google Maps business profile'));
  assert.ok(stages.findIndex((stage) => /First Analysis complete/.test(stage)) > stages.indexOf('registry-function-called'));
  assert.equal(output.firstAnalysis.status, 'complete');
  assert.equal(output.firstAnalysis.generatedWithoutAi, true);
  assert.equal(output.geoAudit.score, 20);
  assert.equal(output.localSeoAudit.score, 40);
  assert.equal(output.seoAudit, null);
  assert.equal(output.pageSpeed, null);
  assert.equal(output.competitorData, null);
});

test('executes selected-company research and opens the ranked Rekvizitai company page once without APIs', async () => {
  const opened = [];
  const context = {
    URL,
    Date,
    Math,
    BUSINESS_RESEARCH_VERSION_V9171:'9.17.2',
    BUSINESS_SCAN_REKVIZITAI_VERSION_V9171:'9.17.2-missing-pieces-single-pass',
    publicBusinessLookupCandidateV9130(value) { return { ...value, mapsUrl:value.mapsUrl || value.url, name:value.name || 'Alma Chaab', address:value.address || 'Didžioji g. 25, Kėdainiai, Lithuania', website:value.website || '' }; },
    businessLookupTextV9130(value) { return String(value || '').replace(/\s+/g, ' ').trim(); },
    businessLookupComparableV9160(value) { return String(value || '').toLowerCase(); },
    businessLookupCityV9161(value) { return /kėdainiai/i.test(String(value || '')) ? 'Kėdainiai' : ''; },
    async assertRunActive() {},
    businessLookupLooksLithuanianV9167() { return true; },
    async persistSelectedBusinessResearchV9160() { throw new Error('scan-integrated research must not overwrite the candidate-picker state'); },
    businessLookupResearchQueriesV9160() { return [{ id:'rekvizitai-name-city', queryGroup:'registry', intent:'registry-public-details-name-city', query:'Alma Chaab rekvizitai Kėdainiai', maxPages:1, maxResults:8 }]; },
    async collectBusinessLookupGooglePageV9160() {
      return [{ id:'q:1', queryId:'rekvizitai-name-city', query:'Alma Chaab rekvizitai Kėdainiai', rank:1, title:'Chaab, UAB - Rekvizitai.lt', url:'https://rekvizitai.vz.lt/imone/chaab/', snippet:'Kėdainiai' }];
    },
    businessLookupRekvizitaiResultMatchesV9162() { return true; },
    businessLookupRekvizitaiCompanyRootV9163(url) { return /\/imone\/chaab\//.test(String(url || '')) ? 'https://rekvizitai.vz.lt/imone/chaab/' : ''; },
    scoreBusinessIdentitySourceV9160(_candidate, _source, page) { return { score:page ? 90 : 46, confidenceBand:page ? 'confirmed' : 'weak', sourceType:'registry', matchState:page ? 'alias-locality' : 'unverified', matchBasis:'Chaab + Kėdainiai', sharedNameTokens:['chaab'], anchors:{} }; },
    businessLookupDomainV9160(url) { return new URL(url).hostname; },
    businessLookupRekvizitaiAliasContextV9166() { return { locatorAlias:true, sharedNameTokens:['chaab'], city:'Kėdainiai' }; },
    businessLookupIsRekvizitaiV9161(url) { return /rekvizitai/.test(String(url || '')); },
    businessLookupRekvizitaiCompanionSourcesV9163(source) {
      const root = 'https://rekvizitai.vz.lt/imone/chaab/';
      return [
        { ...source, url:root, companionType:'company' },
        { ...source, url:`${root}juridinis-asmuo/`, companionType:'registered-entity' },
        { ...source, url:`${root}vadovas/`, companionType:'management' },
      ];
    },
    businessResearchRegistryCandidateV9171(candidate, source, selectedRoot = '') {
      const url = /\/imone\/chaab\//.test(String(source.url || '')) ? 'https://rekvizitai.vz.lt/imone/chaab/' : '';
      return url ? { title:'Chaab, UAB', legalName:'Chaab, UAB', url, address:candidate.address || '', city:'Kėdainiai', companyCode:'307075624', identityScore:Number(source.identityScore || 0), addressMatchScore:40, sameAddress:true, otherCity:false, matchState:'same-address', matchBasis:'equal Maps address', readStatus:source.readStatus || 'snippet-only', selected:url === selectedRoot } : null;
    },
    async touchScan() {},
    async readBusinessResearchSourceV9160(source, options) {
      opened.push({ url:source.url, active:Boolean(options?.active) });
      return { status:'observed', page:{ title:'Chaab, UAB', finalUrl:source.url, text:'Alma Chaab Kėdainiai', description:'', observedAt:Date.now() } };
    },
    businessResearchFieldCoverageV9168() { return { rootComplete:false }; },
    mergeBusinessResearchFactsV9160() { return { legalName:{ value:'Chaab, UAB', sourceUrl:'https://rekvizitai.vz.lt/imone/chaab/' }, phones:[], emails:[], managers:[], owners:[], addresses:[] }; },
    businessLookupGoogleResultsV9150(value) { return value; },
    businessLookupCompanyResearchV9160(value) { return value; },
  };
  vm.createContext(context);
  vm.runInContext([declaration('strictRegistryBridgeV1250'), declaration('researchSelectedBusinessV9160')].join('\n'), context);
  const result = await context.researchSelectedBusinessV9160(
    { name:'Alma Chaab', address:'Didžioji g. 25, Kėdainiai, Lithuania', mapsUrl:'https://www.google.com/maps/place/Alma+Chaab' },
    'Lithuania',
    {},
    { persistLookup:false, registryOnly:true, visibleRegistryTab:false, runId:9 },
  );
  assert.deepEqual(opened.map((entry) => entry.url), ['https://rekvizitai.vz.lt/imone/chaab/']);
  assert.ok(opened.every((entry) => entry.active === false));
  assert.equal(result.candidate.googleQuery, 'Alma Chaab rekvizitai Kėdainiai');
  assert.equal(result.candidate.companyResearch.registryAttempted, true);
});

test('shows the exact quote-free query and imports source-linked public facts', () => {
  assert.match(panel, /Rekvizitai locator query/);
  assert.match(dossier, /Rekvizitai locator query|Google lookup sequence/);
  assert.match(dossier, /Managers, directors, founders & owners/);
  assert.match(dossier, /Rekvizitai phones|Public business phones/);
  assert.match(background, /phones:dedupe\(allFacts\.phones\)\.slice\(0, 50\)/);
  assert.match(background, /managers:dedupe\(allFacts\.managers\)\.slice\(0, 50\)/);
  assert.match(background, /Published roles are preserved/);
});
