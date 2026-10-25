import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("prepares an API-free business lookup without inventing candidates", async () => {
  const [helper, route, types] = await Promise.all([
    read("lib/business-lookup.ts"),
    read("app/api/discovery/business/route.ts"),
    read("lib/types.ts"),
  ]);
  assert.match(helper, /maps\.app\.goo\.gl/);
  assert.match(helper, /name-search/);
  assert.match(helper, /cleanBusinessLookupCompanyName/);
  assert.match(helper, /quote-free live Maps name search/);
  assert.match(helper, /source-url/);
  assert.match(helper, /Facebook, Instagram/);
  assert.doesNotMatch(helper, /places\.googleapis\.com|GOOGLE_PLACES_API_KEY/);
  assert.match(route, /ownerFromRequest/);
  assert.match(types, /evidenceState: "observed"/);
});

test("accepts a public Facebook or Instagram source while preserving Maps selection", async () => {
  const [helper, background, app] = await Promise.all([
    read("lib/business-lookup.ts"),
    read("background.js"),
    read("app/research/research-workspace.tsx"),
  ]);
  assert.match(helper, /normalizeBusinessLookupSourceUrl/);
  assert.match(helper, /privateIpv4/);
  assert.match(background, /readBusinessSourceSeedV9163/);
  assert.match(background, /operatorSupplied:true/);
  assert.match(background, /general contacts are never relabelled as an owner/);
  assert.match(app, /Source URL/);
  assert.match(app, /query.mode === 'website'/);
});

test("uses live browser candidates and requires explicit identity selection", async () => {
  const [app, background, panel] = await Promise.all([
    read("app/research/research-workspace.tsx"),
    read("background.js"),
    read("sidepanel.js"),
  ]);
  assert.match(app, /Find the right business. Confirm it/);
  assert.match(app, /Confirm & start research/);
  assert.match(app, /Reject/);
  assert.match(app, /IS THIS THE RIGHT BUSINESS/);
  assert.match(app, /operation.*discover/);
  assert.match(app, /\/api\/research-requests/);
  assert.match(app, /act\('capture'/);
  assert.doesNotMatch(app, /type: "growth-os-approve-business-candidate-v9161"/);
  assert.match(background, /collectMapsResultEntries/);
  assert.match(background, /startExactBusinessScanV9130/);
  assert.match(background, /collectActiveBusinessLookupCandidateV9150/);
  assert.match(background, /researchSelectedBusinessV9160/);
  assert.match(background, /businessLookupResearchQueriesV9160/);
  assert.match(background, /scoreBusinessIdentitySourceV9160/);
  assert.match(background, /const suppliedMapsInput = Boolean\(targetUrl\)/);
  assert.match(background, /operatorSelectedExactMapsInput/);
  assert.doesNotMatch(background, /const automaticResearchCandidate/);
  assert.match(background, /Discovery stops at identity confirmation/);
  assert.match(background, /Choose one exact Google Maps business listing/);
  assert.match(panel, /lookup-business-v9130/);
  assert.match(panel, /captureCanonicalCandidateV1/);
  const picker = panel.slice(panel.indexOf('function renderBusinessLookupCandidatesV9130'), panel.indexOf('async function startBusinessLookupV9130'));
  assert.doesNotMatch(picker, /research-business-candidate-v9160|approve-business-candidate-v9161|scan-business-candidate-v9130/);
  assert.match(panel, /Google Maps facts/);
  assert.match(panel, /Rekvizitai owner & legal data/);
  assert.doesNotMatch(background, /mockBusinessLookup|sampleBusinessLookup/);
  assert.match(background, /Math\.random\(\).*human-paced|nextHumanPacedAlarmDelayV2200/s, 'randomness may only support bounded human-paced scheduling jitter, never candidate identity');
});

test("keeps every observed identity in the picker until explicit confirmation", async () => {
  const [app, background, types] = await Promise.all([
    read("app/research/research-workspace.tsx"),
    read("background.js"),
    read("lib/types.ts"),
  ]);
  assert.doesNotMatch(app, /mapsUrl:\s*prepared\.mapsUrl/);
  assert.match(app, /candidates.map\(candidate/);
  assert.match(background, /if \(!operatorSelectedExactMapsInput\)/);
  assert.doesNotMatch(background, /const automaticResearchCandidate/);
  assert.match(background, /Discovery stops at identity confirmation/);
  assert.match(background, /explicitly confirmed server job/);
  assert.match(background, /Selection never starts research/);
  assert.match(background, /googleEvidenceStatus:'unavailable'/);
  assert.match(types, /source: "google-organic-result"/);
  assert.match(types, /googleEvidenceStatus: "not-run" \| "pending" \| "observed" \| "unavailable"/);
});
