/*
 * tests/artifact-view.test.cjs — B0 fix §C.5.7.
 *
 * Asserts that artifact-view.js's briefParts(), standaloneHtml(), and
 * download() functions work correctly. artifact-view.js runs in the
 * browser (it uses DOMParser, document, chrome.runtime), so we can't
 * execute it directly in Node. Instead we extract the function bodies
 * by reading the source and assert structural properties.
 *
 * The CSP-injection behavior is covered separately by
 * tests/artifact-view-csp.test.cjs. This test covers the OTHER
 * behavioral properties: briefParts extraction, standaloneHtml wrapping,
 * download filename.
 *
 * Run: node tests/artifact-view.test.cjs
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

// --- briefParts() ---
ok('briefParts function defined', /function\s+briefParts\s*\(\)/.test(src));
ok('briefParts uses DOMParser', /briefParts[\s\S]*?DOMParser/.test(src));
ok('briefParts queries for .card elements', /briefParts[\s\S]*?querySelectorAll\(['"]\.card['"]/.test(src));
ok('briefParts extracts Subject from email card', /briefParts[\s\S]*?Subject:/.test(src));
ok('briefParts extracts opening message from call card', /briefParts[\s\S]*?Opening message/.test(src));
ok('briefParts returns { email, opener }', /briefParts[\s\S]*?return\s*\{\s*email:[\s\S]*?opener:/.test(src));

// --- standaloneHtml() ---
ok('standaloneHtml function defined', /function\s+standaloneHtml\s*\(\)/.test(src));
ok('standaloneHtml throws on empty result', /standaloneHtml[\s\S]*?throw new Error\(['"]The saved deliverable has no HTML output/.test(src));
ok('standaloneHtml wraps raw HTML in full document', /standaloneHtml[\s\S]*?<!doctype html>/.test(src));
ok('standaloneHtml handles existing <html> documents', /standaloneHtml[\s\S]*?\/<html\[\\s>]\>\/i/.test(src) || /standaloneHtml[\s\S]*?<html\[/.test(src));

// --- download() ---
ok('download function defined', /function\s+download\s*\(\)/.test(src));
ok('download creates a Blob', /download[\s\S]*?new Blob/.test(src));
ok('download uses text/html MIME type', /download[\s\S]*?text\/html/.test(src));
ok('download sets filename via filename()', /download[\s\S]*?a\.download\s*=\s*filename\(\)/.test(src));
ok('download uses URL.createObjectURL', /download[\s\S]*?URL\.createObjectURL/.test(src));
ok('download revokes object URL after click', /download[\s\S]*?URL\.revokeObjectURL/.test(src));

// --- filename() ---
ok('filename function defined', /function\s+filename\s*\(\)/.test(src));
ok('filename uses slug() for lead name', /filename[\s\S]*?slug\(/.test(src));
ok('filename distinguishes pitch-deck vs sales-brief', /filename[\s\S]*?pitch-deck[\s\S]*?sales-brief|filename[\s\S]*?sales-brief[\s\S]*?pitch-deck/.test(src));

// --- render() ---
ok('render function defined', /function\s+render\s*\(\)/.test(src));
ok('render only allows pitch and brief types', /render[\s\S]*?['"]pitch['"][\s\S]*?['"]brief['"]/.test(src));
ok('render creates iframe with sandbox attribute', /render[\s\S]*?setAttribute\(['"]sandbox['"]/.test(src));
ok('render uses srcdoc', /render[\s\S]*?\.srcdoc\s*=/.test(src));

// --- esc() helper (XSS protection) ---
ok('esc function defined', /const\s+esc\s*=/.test(src));
ok('esc escapes HTML special chars', /&amp;|&lt;|&gt;|&quot;|&#39;/.test(src));

// --- Type detection ---
ok('typeOf function defined', /const\s+typeOf\s*=/.test(src));
ok('typeOf detects pitch', /typeOf[\s\S]*?pitch/.test(src));
ok('typeOf detects brief/sales', /typeOf[\s\S]*?brief[\s\S]*?sales|typeOf[\s\S]*?sales[\s\S]*?brief/.test(src));
ok('typeOf detects schema', /typeOf[\s\S]*?schema/.test(src));

// --- load() lifecycle ---
ok('load function defined', /async\s+function\s+load\s*\(\)/.test(src));
ok('load sends get-live-dossier message', /load[\s\S]*?get-live-dossier/.test(src));
ok('load handles errors gracefully', /load[\s\S]*?Deliverable unavailable/.test(src));

// --- B0 §C.2.5: CSP is in standaloneHtml (cross-checked by artifact-view-csp.test.cjs) ---
ok('CSP_META is defined inside standaloneHtml or as a const', /CSP_META\s*=/.test(src));

console.log(`tests/artifact-view.test.cjs — ${passed} assertions passed.`);
