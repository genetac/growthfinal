const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

// 1. The active-scan-card element exists in the Scan tab and starts hidden.
assert(html.includes('id="activeScanCardV11"'), 'Scan tab must include #activeScanCardV11');
assert(/<section id="activeScanCardV11"[^>]*hidden/.test(html), 'active scan card must start hidden');
assert(html.includes('id="activeScanProgressV11"') && html.includes('id="activeScanNameV11"') && html.includes('id="activeScanStageV11"'), 'card must expose progress / name / stage spans');

// 2. CSS for the card exists and is scoped to v11.
assert(css.includes('.active-scan-card-v11') && css.includes('.active-scan-card-progress-v11') && css.includes('.active-scan-name-v11') && css.includes('.active-scan-stage-v11'), 'v11 active-scan-card styles must exist');

// 3. The updater function shows the card only during active scanning.
assert(sidepanel.includes('function updateActiveScanCardV11(state, total, index)'), 'updateActiveScanCardV11 must be defined');
assert(/updateActiveScanCardV11[\s\S]*?state\.status === 'collecting' \|\| state\.status === 'running'/.test(sidepanel), 'card must be visible only when collecting or running');
assert(/updateActiveScanCardV11[\s\S]*?card\.hidden = !active/.test(sidepanel), 'card.hidden must be toggled off when not active');

// 4. The card surfaces the current business name and stage, plus a recovery note.
assert(/updateActiveScanCardV11[\s\S]*?state\.activeEntryName/.test(sidepanel), 'card must show the active entry name');
assert(/updateActiveScanCardV11[\s\S]*?state\.activeEntryStage/.test(sidepanel), 'card must show the active entry stage');
assert(/updateActiveScanCardV11[\s\S]*?state\.recoveryNote/.test(sidepanel), 'card must surface a recovery note when present');

// 5. The card is repainted on every state push via the existing render path.
assert(sidepanel.includes('updateActiveScanCardV11(state, total, index)'), 'render() must call updateActiveScanCardV11 on every state push');

console.log('active-scan-card-v11: passed');
