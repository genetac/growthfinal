#!/usr/bin/env node
/*
 * Regenerates the runtime checksum file declared in
 * release-safety-manifest-v9584.json.
 *
 * Output format: <sha256>  <relative-path>
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const manifestPath = path.join(root, 'release-safety-manifest-v9584.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const requiredRuntimeFiles = Array.isArray(manifest.requiredRuntimeFiles)
  ? manifest.requiredRuntimeFiles
  : [];
const additionalFiles = [
  'manifest.json',
  'phase-a1-runtime.js',
  'phase-a2-runtime.js',
  'events/event-registry.js',
  'audit-logger.js',
  'event-bus.js',
  'memory.js',
  'migration-harness.js',
  'artifact-view.js',
  'canonical-models.js'
];
const allFiles = [...new Set([...requiredRuntimeFiles, ...additionalFiles])];

function sha256OfFile(relPath) {
  const absPath = path.join(root, relPath);
  if (!fs.existsSync(absPath)) return null;
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(absPath));
  return hash.digest('hex');
}

const lines = [];
const missing = [];
for (const relPath of allFiles) {
  const hash = sha256OfFile(relPath);
  if (hash) lines.push(`${hash}  ${relPath}`);
  else missing.push(relPath);
}

const outputName = manifest.checksumsFile || 'runtime-file-checksums.sha256';
const outputPath = path.join(root, outputName);
fs.writeFileSync(outputPath, `${lines.join('\n')}\n`);

if (missing.length) {
  console.error(`ERROR: checksum inputs missing: ${missing.join(', ')}`);
  process.exit(1);
}

const written = fs.readFileSync(outputPath, 'utf8');
const missingRequiredEntries = requiredRuntimeFiles.filter((relPath) => {
  const escaped = relPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !(new RegExp(`^\\S+\\s{2}${escaped}$`, 'm')).test(written);
});

if (missingRequiredEntries.length) {
  console.error(`ERROR: required runtime files with no checksum: ${missingRequiredEntries.join(', ')}`);
  process.exit(1);
}

console.log(`Wrote ${outputPath}`);
console.log(`Files covered: ${lines.length}`);
console.log('All required runtime files have checksums.');
