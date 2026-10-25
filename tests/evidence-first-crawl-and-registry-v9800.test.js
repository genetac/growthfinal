const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const dossierHtml = fs.readFileSync(path.join(root, 'dossier.html'), 'utf8');

assert.doesNotThrow(() => new vm.Script(background, { filename:'background.js' }));
assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', path.join(root, 'dossier.js')], { stdio:'pipe' }));
assert(background.includes('EVIDENCE-FIRST FIVE-PAGE PREFLIGHT + LT REGISTRY HANDOFF'));
assert(background.includes('MAX_PUBLIC_PAGES_V9800 = 5'));
assert(background.includes('robotsAllowsV9800'));
assert(background.includes('Public general business email'));
assert(background.includes('ownership not inferred'));
assert(background.includes("[cleanRegistryNameV9800(item?.name), 'rekvizitai', businessLookupCityV9161(item?.address)]"));
assert(!background.includes('site:rekvizitai.vz.lt'));
assert(background.includes("status:eligible ? 'not-run' : 'not-applicable'"));
assert(background.includes('No AI or PageSpeed API is required'));
assert(background.includes("framework: 'evidence-priority-v9800'"));
assert(background.includes('coveragePercent'));
assert(background.includes('missingDimensions'));
assert(!background.includes("return { signal: 50, detail: 'Mobile performance not measured' }"));
assert(dossier.includes("schemaVersion:'2.0'"));
assert(dossier.includes('implementationPacksV9800'));
assert(dossier.includes('Pack 1 · Entity & technical'));
assert(dossier.includes('Pack 2 · Local & profile'));
assert(dossier.includes('Pack 3 · Content & authority'));
assert(dossier.includes('Selected Rekvizitai company:'));
assert(dossier.includes('Google lookup sequence:'));
assert(dossierHtml.includes('Print / Save PDF'));

console.log('evidence-first-crawl-and-registry-v9800: passed');
