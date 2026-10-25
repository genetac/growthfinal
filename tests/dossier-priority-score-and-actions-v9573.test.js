const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(root, 'product.config.json'), 'utf8')).extensionRuntimeVersion);
assert(dossier.includes('const priorityScore = sectionFor(/^Lead Priority$/i);'), 'Lead Priority score section must be found for staged placement');
assert(dossier.includes('const priorityActions = sectionFor(/^Priority actions$/i);'), 'Priority actions must be found for staged placement');
assert(dossier.includes("[priorityScore, priorityActions], false, review?.status || 'waiting'"), 'score and actions must be bundled in the same Lead priority & review readiness stage');
assert(!dossier.includes("[priority], false, review?.status || 'waiting'"), 'legacy actions-only priority stage must not remain');
assert(dossier.includes('System score, documented override, evidence-led actions'), 'stage description must explain the combined contents');
console.log('Dossier Lead Priority score + actions consolidation v9.5.7.3 static checks passed.');
