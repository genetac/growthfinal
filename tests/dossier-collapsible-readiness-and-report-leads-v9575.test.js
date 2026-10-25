const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const dossierHtml = fs.readFileSync(path.join(root, 'dossier.html'), 'utf8');
const dossierJs = fs.readFileSync(path.join(root, 'dossier.js'), 'utf8');
const dossierCss = fs.readFileSync(path.join(root, 'dossier.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

assert(dossierHtml.includes('toggleDossierSectionsBtn'), 'Dossier must expose a global collapse/expand control.');
assert(dossierJs.includes('READY_TITLES_V9575'), 'Dossier must target individual AI and local readiness layers.');
assert(dossierJs.includes('dossier-readiness-disclosure-v9575'), 'Readiness layers must be individually collapsible.');
assert(dossierJs.includes('collapse all sections') || dossierJs.includes('Collapse all sections'), 'Dossier control text must be present.');
assert(dossierCss.includes('dossier-readiness-disclosure-v9575'), 'Readiness disclosure styles must be included.');
assert(sidepanel.includes('data-report-lead-v9575'), 'Multi-lead visibility report must mark each lead as collapsible.');
assert(sidepanel.includes('data-collapse-report-leads-v9575'), 'Multi-lead visibility report must expose collapse-all control.');
assert(sidepanel.includes('data-expand-report-leads-v9575'), 'Multi-lead visibility report must expose expand-all control.');
assert(sidepanel.includes('Local search foundation'), 'Existing local foundation label must be retained.');
console.log('dossier-collapsible-readiness-and-report-leads-v9575: OK');
