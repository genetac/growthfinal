import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// One canonical product root must retain the mature application shell.
for (const p of [
  'manifest.json', 'background.js', 'package.json',
  'app', 'worker', 'lib', 'growth-os-core', 'drizzle', 'tests', 'docs'
]) assert.ok(exists(p), `missing full-product path: ${p}`);

// New intelligence platform must live in the same root.
for (const p of [
  'scout-segment-packs.js', 'scout-segment-compiler.js',
  'scout-oil-core.js', 'scout-oil-agent-tools.js',
  'scout-source-reach.js', 'scout-research-orchestrator.js',
  'scout-evidence-graph.js', 'scout-market-memory.js',
  'scout-experiment-engine.js', 'scout-learning.js',
  'scout-growth-os.js', 'scout-legacy-rc34-bridge.js',
  'scout-platform-loader.js', 'platform-runtime-files.json', 'platform-runtime.cjs'
]) assert.ok(exists(p), `missing unified platform module: ${p}`);

// Runtime version islands must not return.
for (const v of ['rc35','rc36','rc37','rc38','rc39','rc40']) {
  assert.ok(!exists(v), `runtime version island must not exist: ${v}/`);
}

// New persistence schema must coexist with the full historic migration chain.
for (const m of [
  'drizzle/0053_rc34_competitive_intelligence.sql',
  'drizzle/0056_rc36_operational_intelligence.sql',
  'drizzle/0057_rc37_source_reach_research.sql',
  'drizzle/0058_rc38_evidence_market_memory.sql',
  'drizzle/0059_rc39_experiments_learning.sql',
  'drizzle/0060_rc40_workspaces_artifacts.sql'
]) assert.ok(exists(m), `missing migration: ${m}`);

// The extension service worker must load and synchronize the unified layer.
const bg = read('background.js');
assert.match(bg, /importScripts\(['"]scout-platform-loader\.js['"]\)/);
assert.match(bg, /ScoutLegacyRc34BridgeV4000\.syncCanonicalJob/);
assert.match(bg, /growth-os-platform-status-v4000/);
assert.match(bg, /growth-os-platform-run-research-v4000/);

// Package keeps full-product scripts and exposes platform certification.
const pkg = JSON.parse(read('package.json'));
assert.equal(pkg.version, JSON.parse(read('product.config.json')).unifiedVersion);
for (const s of ['dev','build','test','test:platform','platform:smoke','platform:bridge:test']) {
  assert.ok(pkg.scripts?.[s], `missing package script: ${s}`);
}

// Commercial product keeps current product documentation and sale-readiness policy.
for (const p of [
  'docs/current/BLUEPRINT-IMPLEMENTATION-STATUS-RC40.json',
  'COMMERCIAL-RELEASE-POLICY.md',
  'THIRD_PARTY_NOTICES.md'
]) assert.ok(exists(p), `missing commercial product artifact: ${p}`);

// Internal provenance/history material belongs in the private compliance pack, not this distribution.
for (const rel of ['archive', 'docs/provenance', 'docs/release-history']) {
  assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `internal compliance/history path shipped: ${rel}`);
}

console.log('Blueprint alignment layout passed — full product shell + intelligence runtime are one canonical commercial root.');
