const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const readIfPresent = (relativePath) => {
  const filePath = path.join(root, relativePath);
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
};
const productData = readIfPresent('lib/product-data.ts');
const providers = readIfPresent('lib/providers.ts');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

function declaration(name) {
  const start = background.indexOf(`function ${name}`);
  assert.ok(start >= 0, `${name} must exist`);
  const candidates = [
    background.indexOf('\nfunction ', start + 1),
    background.indexOf('\nasync function ', start + 1),
  ].filter((index) => index > start);
  const end = candidates.length ? Math.min(...candidates) : background.length;
  return background.slice(start, end);
}

function functions(names) {
  const context = { URL, console };
  vm.createContext(context);
  vm.runInContext(names.map(declaration).join('\n'), context);
  return context;
}

test('turns ,,Alma Chaab" into Alma Chaab before Maps and then searches clean name + rekvizitai + city', () => {
  const context = functions([
    'businessLookupTextV9130',
    'businessLookupComparableV9160',
    'businessLookupCleanCompanyNameV9162',
    'businessLookupCityV9161',
    'businessLookupGoogleQueryV9150',
    'businessLookupCountryIsLithuaniaV9160',
    'businessLookupLooksLithuanianV9167',
    'businessLookupResearchQueriesV9160',
  ]);
  assert.equal(context.businessLookupCleanCompanyNameV9162(',,Alma Chaab"'), 'Alma Chaab');
  assert.equal(
    context.businessLookupGoogleQueryV9150(
      { name:',,Alma Chaab"', address:'Didžioji g. 25, Kėdainiai' },
      'Lithuania',
    ),
    'Alma Chaab rekvizitai Kėdainiai',
  );
  const queries = context.businessLookupResearchQueriesV9160({
    name: ',,Alma Chaab"',
    address: 'Didžioji g. 25, LT-13132 Kėdainiai, Lithuania',
  }, 'Lithuania');
  assert.equal(queries.length, 6);
  assert.equal(queries[0].id, 'rekvizitai-name-address');
  assert.equal(queries[1].id, 'rekvizitai-name-city');
  assert.equal(queries[1].query, 'Alma Chaab rekvizitai Kėdainiai');
  assert.equal(queries[2].id, 'business-social-profiles');
  assert.equal(queries[2].query, 'Alma Chaab Kėdainiai Facebook Instagram');
  assert.equal(queries[5].id, 'business-website-detection');
  assert.equal(queries[5].query, 'Alma Chaab');
  assert.equal(queries[5].maxResults, 3);
  assert.equal(queries[0].maxResults, 8);
  assert.equal(queries[0].deferred, false);
  assert.equal(queries[1].deferred, true);
  queries.forEach((query) => assert.doesNotMatch(query.query, /[„“"']|site:/i));
  assert.match(queries[0].query, /Didžioji.*rekvizitai/i);
  assert.match(queries[1].query, /Kėdainiai/);
  assert.doesNotMatch(background, /site:rekvizitai\.vz\.lt/);
  if (productData) {
    assert.doesNotMatch(productData, /site:rekvizitai\.vz\.lt/);
    assert.match(productData, /cleanRekvizitaiCompanyName\(input\.businessName\).*"rekvizitai".*input\.city/s);
  }
  if (providers) {
    assert.doesNotMatch(providers, /site:rekvizitai\.vz\.lt/);
    assert.match(providers, /cleanRekvizitaiCompanyName\(business\.name\).*"rekvizitai".*business\.city/s);
  }
  assert.match(background, /cleanRegistryNameV9800\(item\?\.name\).*'rekvizitai'.*businessLookupCityV9161/s);

  const mapsLookup = declaration('runBusinessLookupV9130');
  assert.match(mapsLookup, /const safeName = businessLookupCleanCompanyNameV9162\(companyName\)/);
  assert.doesNotMatch(mapsLookup, /const safeName = businessLookupTextV9130\(companyName/);

  const legacyFollowUp = declaration('businessLookupGoogleQueryV9150');
  assert.match(legacyFollowUp, /businessLookupCleanCompanyNameV9162\(candidate\?\.name\)/);
  assert.match(legacyFollowUp, /\[name, 'rekvizitai', city\]/);
  assert.match(legacyFollowUp, /businessLookupCityV9161\(candidate\?\.address\)/);
  assert.doesNotMatch(legacyFollowUp, /safeCountry|[`'"]\$\{name/);
});

test('opens Chaab, UAB as a probable Alma Chaab legal-name match and verifies it on the city page', () => {
  const context = functions([
    'businessLookupTextV9130',
    'businessLookupComparableV9160',
    'businessLookupPhoneV9160',
    'businessLookupDomainV9160',
    'businessLookupCityV9161',
    'businessLookupIsRekvizitaiV9161',
    'businessLookupRekvizitaiCompanyRootV9163',
    'businessLookupDistinctiveNameTokensV9166',
    'businessLookupRekvizitaiAliasContextV9166',
    'businessLookupNameScoreV9160',
    'businessLookupAddressScoreV9160',
    'businessLookupSourceTypeV9160',
    'businessLookupRekvizitaiResultMatchesV9162',
    'scoreBusinessIdentitySourceV9160',
  ]);
  const candidate = {
    name: 'Alma Chaab',
    address: 'Didžioji g. 25, LT-13132 Kėdainiai, Lithuania',
    phone: '',
  };
  const result = {
    rank: 1,
    query: 'Alma Chaab rekvizitai Kėdainiai',
    title: 'Chaab, UAB - Rekvizitai.lt',
    snippet: 'Chaab, UAB įmonės informacija',
    url: 'https://rekvizitai.vz.lt/imone/chaab/',
  };
  assert.equal(context.businessLookupRekvizitaiResultMatchesV9162(candidate, result), true);
  const scored = context.scoreBusinessIdentitySourceV9160(candidate, result, {
    title: 'Chaab, UAB',
    description: 'Alma Chaab restoranas Kėdainiuose',
    text: 'Chaab, UAB Adresas Didžioji g. 25, LT-13132 Kėdainiai Įmonės kodas 307075624',
    finalUrl: result.url,
  }, 'Lithuania');
  assert.ok(scored.score >= 60);
  assert.equal(scored.matchState, 'address');
  assert.match(scored.matchBasis, /Maps trading name/i);
  assert.deepEqual(Array.from(scored.sharedNameTokens), ['chaab']);
  assert.equal(context.businessLookupRekvizitaiResultMatchesV9162(candidate, {
    ...result,
    title: 'Alma Baldai, UAB - Rekvizitai.lt',
    snippet: 'Alma Baldai įmonės informacija',
    url: 'https://rekvizitai.vz.lt/imone/alma_baldai/',
  }), false);
});

test('limits Rekvizitai reads to the matched company and its public legal/management pages', () => {
  const context = functions([
    'businessLookupDomainV9160',
    'businessLookupIsRekvizitaiV9161',
    'businessLookupRekvizitaiCompanyRootV9163',
    'businessLookupRekvizitaiCompanionSourcesV9163',
  ]);
  const rootUrl = context.businessLookupRekvizitaiCompanyRootV9163('https://rekvizitai.vz.lt/imone/chaab/juridinis-asmuo/');
  assert.equal(rootUrl, 'https://rekvizitai.vz.lt/imone/chaab/');
  const sources = context.businessLookupRekvizitaiCompanionSourcesV9163({ id:'q:1', url:rootUrl, rank:1 });
  assert.deepEqual(Array.from(sources, (source) => source.url), [
    'https://rekvizitai.vz.lt/imone/chaab/',
    'https://rekvizitai.vz.lt/imone/chaab/juridinis-asmuo/',
    'https://rekvizitai.vz.lt/imone/chaab/vadovas/',
  ]);
  assert.equal(context.businessLookupRekvizitaiCompanyRootV9163('https://rekvizitai.vz.lt/miesto-imones/kedainiai/'), '');
});

test('extracts source-linked company, address, management, ownership and contact facts without inventing owner contact ownership', () => {
  const context = functions([
    'businessLookupTextV9130',
    'businessLookupComparableV9160',
    'extractCompanyFactsV9160',
  ]);
  const facts = context.extractCompanyFactsV9160({
    title: 'Chaab, UAB - Rekvizitai.lt',
    snippet: 'Įmonė: Chaab, UAB Adresas: Didžioji g. 25, LT-13132 Kėdainiai Įmonės kodas: 307075624',
    page: {
      title: 'Chaab, UAB juridinio asmens duomenys',
      description: '',
      text: 'Įmonė: Chaab, UAB Adresas: Didžioji g. 25, LT-13132 Kėdainiai Tel.: +370 600 12345 Įmonės kodas: 307075624 PVM mokėtojo kodas: LT100018928114 Vadovas: Irina Eid, vadovas. Įmonę valdo 1 akcininkas (fizinis asmuo). Registracijos adresas Kėdainiai, Žemaitės g. 26-3, LT-57193 Teisinė forma Uždaroji akcinė bendrovė',
      lines: [
        'Įmonės kodas 307075624',
        'PVM mokėtojo kodas LT100018928114',
        'Oficialus pavadinimas | UAB Chaab',
        'Vadovas Irina Eid, vadovas',
        'Adresas Didžioji g. 25, LT-13132 Kėdainiai',
        'Registracijos adresas',
        'Kėdainiai, Žemaitės g. 26-3, LT-57193',
      ],
      emails: ['info@almachaab.lt'],
      phones: ['+370 600 12345'],
      phoneDetails: [{ value:'+370 647 28580', label:'Vadovo telefonas' }],
    },
  });
  assert.ok(facts.legalNames.some((fact) => /Chaab/i.test(fact.value)));
  assert.ok(facts.companyCodes.some((fact) => fact.value === '307075624'));
  assert.ok(facts.vatCodes.some((fact) => fact.value === 'LT100018928114'));
  assert.ok(facts.registeredAddresses.some((fact) => /Žemaitės g\. 26-3/.test(fact.value)));
  assert.ok(facts.addresses.some((fact) => /Didžioji g\. 25/.test(fact.value)));
  assert.ok(facts.managers.some((fact) => fact.value === 'Irina Eid'));
  assert.ok(facts.ownershipSummaries.some((fact) => /1 akcininkas/.test(fact.value)));
  assert.deepEqual(Array.from(facts.emails, (fact) => fact.value), ['info@almachaab.lt']);
  assert.deepEqual(Array.from(facts.phones, (fact) => fact.value), ['+370 647 28580', '+370 600 12345']);
  assert.equal(facts.phones[0].role, 'Vadovo telefonas');
  assert.equal(facts.owners.length, 0, 'a shareholder count must not be invented as a named owner');
});

test('shows every captured source-linked public phone and labelled person within the bounded page limit', () => {
  assert.match(panel, /publicPhones\.slice\(0, 50\)/);
  assert.match(panel, /fact\.role \|\| 'Public phone'/);
  assert.match(panel, /\]\.slice\(0, 50\)/);
});
