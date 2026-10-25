/*
 * tests/artifact-view-csp.test.cjs — B0 fix §C.2.5.
 *
 * Asserts that artifact-view.js injects a Content-Security-Policy meta
 * tag into the iframe srcdoc to block script execution while preserving
 * inline styles and images.
 *
 * Static-source test. Run: node tests/artifact-view-csp.test.cjs
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'artifact-view.js'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// 1. CSP_META constant is declared.
ok('CSP_META constant declared', /const\s+CSP_META\s*=/.test(src));

// 2. CSP blocks default-src. (Source has escaped quotes: default-src \\'none\\')
ok('CSP blocks default-src', /default-src\s*\\?'none\\?'/.test(src));

// 3. CSP allows inline styles (needed for artifact rendering). (Source has escaped quotes.)
ok('CSP allows style-src unsafe-inline', /style-src\s*\\?'unsafe-inline\\?'/.test(src));

// 4. CSP allows data: and https: images.
ok('CSP allows img-src data: and https:', /img-src\s*data:\s*https:/.test(src));

// 5. CSP is injected into the wrapped HTML (the no-<html> branch).
ok('CSP injected in wrapped HTML', /\$\{CSP_META\}/.test(src));

// 6. CSP is injected into existing <head> (the full-document branch).
ok('CSP injected into existing <head>', /<head\(\[\^>\]\*\)>.*\$\{CSP_META\}/s.test(src) || /replace\(\/<head\(\[\^>\]\*\)>\/i/.test(src));

// 7. CSP is injected even when no <head> exists. Match the actual JS source
// which uses a template literal: `<html$1><head>${CSP_META}</head>`.
ok('CSP injected when no <head>', /<html\$1><head>\$\{CSP_META\}<\/head>/.test(src));

// 8. C.2.5 fix comment present.
ok('C.2.5 comment present', /B0 §C\.2\.5/.test(src));

// 9. The iframe still uses sandbox attribute (defense-in-depth).
ok('iframe still uses sandbox attribute', /setAttribute\('sandbox'/.test(src));

console.log(`tests/artifact-view-csp.test.cjs — ${passed} assertions passed.`);
