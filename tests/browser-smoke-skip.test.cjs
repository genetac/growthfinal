'use strict';
// Configuration contract only. Browser execution has its own blocking gate.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const config = require('./browser/playwright.config.js');
assert.equal(config.workers, 1, 'one serial worker prevents profile sharing');
assert.equal(config.fullyParallel, false);
const fixture = readFileSync(path.join(root, 'tests/browser/extension-fixture.mjs'), 'utf8');
assert.match(fixture, /launchPersistentContext/);
assert.match(fixture, /channel: 'chromium'/);
assert.match(fixture, /--load-extension=/);
assert.match(fixture, /mkdtempSync/);
const syntax = spawnSync(process.execPath, ['--check', path.join(root, 'tests/browser/extension-fixture.mjs')], { encoding: 'utf8', windowsHide: true });
assert.equal(syntax.status, 0, syntax.stderr);
console.log('Browser configuration contract: PASS. This is not browser or live-source certification.');
try { require.resolve('@playwright/test'); console.log('Browser execution: NOT_RUN here; run npm.cmd run test:browser.'); }
catch { console.log('Browser execution: BLOCKED; @playwright/test is missing. See tests/browser/README.md.'); }
