const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { atLeast } = require('./helpers/version');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
assert.ok(atLeast(manifest.version, '9.21.0.0'));
assert(!html.includes('>Stop all reviews<'));
assert(!sidepanel.includes("type: 'cancel-all-final-ai-reviews-v9551'"));
assert(background.includes('cancel-all-final-ai-reviews-v9551')); // legacy endpoint remains for older installed builds
assert(background.includes('syncManualFinalAiReviewStateV9551'));
assert(background.includes("status:'not-requested'"));
assert(!background.includes("outcome: 'queued automatic final AI client review'"));
const start = sidepanel.indexOf('renderAiJobTray = function renderAiJobTrayV82()');
const end = sidepanel.indexOf('// ═══════════════════════════════════════════════════════════════\n  // v8.3', start);
const workflow = sidepanel.slice(start, end > start ? end : start + 14000);
assert(workflow.includes('details.open = false')); // rows begin collapsed
assert(!workflow.includes("'← Back to list'"));
assert(!workflow.includes("'Stop review'"));
assert(!workflow.includes("'Retry review'"));
assert(sidepanel.includes("document.querySelectorAll('#aiJobList .ai-company-pack[open]')"));
assert(sidepanel.includes('openUnifiedDossierV58(target.item);')); // selected workflow opens the same lead dossier
assert(!sidepanel.includes('window.scrollTo(0, snapshot.documentTop);'));
assert(!sidepanel.includes('window.scrollTo(snapshot.left, targetTop);'));
assert(css.includes('an expanded company log stays log-first'));
console.log('Manual review workflow v9.5.5.1 static checks passed.');
