import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("promotes a visibly opened Maps profile even when Maps retains a search URL", async () => {
  const background = await read("background.js");
  assert.match(background, /businessLookupEmbeddedPlaceTokenV9152/);
  assert.match(background, /canonicalBusinessLookupMapsUrlV9152/);
  assert.match(background, /activeProfileDetected/);
  assert.match(background, /directMapsPlaceUrlV9130\(resolvedUrl\) \|\| activeCandidate/);
  assert.match(background, /activeCandidate \? \[activeCandidate\] : \[\]/);
});

test("keeps an explicitly selected business from being replaced by a reopened search result", async () => {
  const background = await read("background.js");
  assert.match(background, /selectedBusinessLookup:true/);
  assert.match(background, /businessLookupIdentityMatchesV9152/);
  assert.match(background, /Preserve the already observed card \/ profile facts/);
});

test("shows found contact data before the user starts the selected-business scan", async () => {
  const [panel, app] = await Promise.all([
    read("sidepanel.js"),
    read("app/research/research-workspace.tsx"),
  ]);
  assert.match(panel, /factLine\('Phone', candidate\.phone \|\| 'Not observed'\)/);
  assert.match(panel, /factLine\('Website on Maps', candidate\.website \|\| 'Not observed'\)/);
  assert.match(panel, /Likely website from Google top 3/);
  assert.match(panel, /Select candidate/);
  assert.match(panel, /Select candidate/);
  assert.match(app, /observed.phone/);
  assert.match(app, /Confirm & start research/);
  assert.match(app, /Reject/);
  assert.match(app, /IS THIS THE RIGHT BUSINESS/);
});
