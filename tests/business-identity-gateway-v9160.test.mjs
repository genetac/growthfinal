import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const readOptional = async (path) => {
  try { return await read(path); }
  catch (error) {
    if (error?.code === "ENOENT") return "";
    throw error;
  }
};

const functionBody = (source, name, nextName) => {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${nextName}`, start + 1);
  assert.ok(start >= 0, `${name} must exist`);
  return source.slice(start, end > start ? end : undefined);
};

test("locks Maps identity before selected-company research", async () => {
  const [background, panel, app] = await Promise.all([
    read("background.js"),
    read("sidepanel.js"),
    readOptional("app/research/research-workspace.tsx"),
  ]);
  const lookupBody = functionBody(background, "runBusinessLookupV9130", "businessLookupExternalMessageV9640");
  assert.doesNotMatch(lookupBody, /enrichBusinessLookupCandidatesV9150\(/);
  assert.match(background, /identityLocked:true/);
  assert.match(background, /Maps facts are locked/);
  assert.match(background, /researchSelectedBusinessV9160/);
  assert.match(background, /company-review-ready/);
  assert.match(panel, /Select candidate/);
  assert.match(panel, /captureCanonicalCandidateV1/);
  if (app) assert.match(app, /Confirm the exact location/);
});

test("uses one clean company-name plus rekvizitai plus Maps city query everywhere", async () => {
  const background = await read("background.js");
  const body = functionBody(background, "businessLookupResearchQueriesV9160", "businessLookupRekvizitaiResultMatchesV9162");
  assert.match(body, /id:'rekvizitai-name-city'/);
  assert.match(body, /\[name, 'rekvizitai', city\]/);
  assert.match(body, /maxPages:Number\(entry\.maxPages \|\| 1\)/);
  assert.match(body, /maxResults:Number\(entry\.maxResults \|\| 8\)/);
  assert.match(body, /businessLookupCityV9161\(candidate\?\.address\)/);
  assert.doesNotMatch(body, /\bsafeCountry\b|site:rekvizitai/i);
  assert.doesNotMatch(background, /rekvizitai-name-city-fallback/);
  assert.doesNotMatch(body, /[`'"]\$\{name\}[`'"]/);
  assert.doesNotMatch(body, /vadov|direktor|savinink|steig|shareholder|company legal entity/i);
  assert.doesNotMatch(background, /const primaryFound = rawSources\.length > 0/);
  assert.doesNotMatch(background, /if \(!primaryFound && fallbackQuery\)/);
  assert.match(background, /businessLookupRekvizitaiCompanyRootV9163\(result\?\.url\)/);
  assert.match(background, /businessLookupRekvizitaiCompanionSourcesV9163/);
  assert.match(background, /sourceQueue[\s\S]*?slice\(0, 3\)/);
});

test("scores identity anchors without treating arbitrary page numbers as the Maps phone", async () => {
  const background = await read("background.js");
  const body = functionBody(background, "scoreBusinessIdentitySourceV9160", "collectBusinessLookupGooglePageV9160");
  assert.match(body, /sourcePhones/);
  assert.match(body, /phone-like sequence/);
  assert.match(body, /sourcePhones\.some/);
  assert.doesNotMatch(body, /String\(haystack[^\n]*replace\(\/\\D\+\/g, ''\)/);
  assert.match(body, /confidenceBand = score >= 80 \? 'confirmed' : score >= 60 \? 'probable' : 'weak'/);
});

test("preserves manager, director, founder, and owner as different roles", async () => {
  const background = await read("background.js");
  assert.match(background, /\['directors', 'director'/);
  assert.match(background, /\['managers', 'manager'/);
  assert.match(background, /\['founders', 'founder'/);
  assert.match(background, /\['owners', 'owner'/);
  assert.match(background, /extracted\.owners\) if \(baseConfidence >= 75\)/);
  assert.match(background, /extracted\.founders\) if \(baseConfidence >= 70\)/);
  assert.match(background, /registeredAddresses/);
  assert.match(background, /ownershipSummaries/);
  assert.match(background, /vatCodes/);
});

test("does not persist raw researched page bodies and imports normalized company research", async () => {
  const [background, productData, types] = await Promise.all([
    read("background.js"),
    readOptional("lib/product-data.ts"),
    readOptional("lib/types.ts"),
  ]);
  const persistBody = functionBody(background, "persistSelectedBusinessResearchV9160", "researchSelectedBusinessV9160");
  assert.match(persistBody, /businessLookupCompanyResearchV9160/);
  assert.match(background, /Never persist raw source-page bodies/);
  if (productData) {
    assert.match(productData, /extensionCompanyResearch/);
    assert.match(productData, /company identity research/);
    assert.match(productData, /companyResearch,/);
    assert.match(productData, /Public email suggested by/);
    assert.match(productData, /suggestions\.phones/);
    assert.match(productData, /registeredAddress/);
  }
  if (types) assert.match(types, /companyResearch\?: BusinessCompanyResearch/);
});

test("full exact scan remains the existing queue path and is guarded by research readiness", async () => {
  const background = await read("background.js");
  const scanBody = functionBody(background, "startExactBusinessScanV9130", "collectBusinessLookupCandidatesV9130");
  assert.match(scanBody, /runQueue\(running\.runId\)/);
  assert.match(background, /candidate\?\.identityLocked/);
  assert.match(background, /companyResearch\?\.status/);
  assert.match(background, /review-ready/);
  assert.match(background, /selectedBusinessLookup:true/);
});
