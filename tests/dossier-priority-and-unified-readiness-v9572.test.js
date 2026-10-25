const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const dossier = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(root, 'product.config.json'), 'utf8')).extensionRuntimeVersion);
assert(dossier.includes('installDossierPriorityAndUnifiedReadinessV9572'), 'must install final dossier layout normalization');
assert(dossier.includes("'AI & local readiness'"), 'must label the single shared readiness stage');
assert(dossier.includes('const orderedStages = [priority, scan, readinessHost, pack, provenance, finalReview]'), 'priority must be first directly below the rail while partial legacy leads can safely use an available readiness stage');
assert(dossier.includes('local.remove();'), 'local stage must be removed only after its contents are retained in readiness');
assert(dossier.includes('Two calculated checklists in one place'), 'combined stage must retain evidence-boundary explanation');
assert(dossier.includes("const orderedItems = [priorityItem, scanItem, readinessRailItem, packItem, provenanceItem, finalItem]"), 'rail must mirror the consolidated stage order even when a legacy readiness stage is missing');
console.log('Dossier priority + unified readiness v9.5.7.2 static checks passed.');
