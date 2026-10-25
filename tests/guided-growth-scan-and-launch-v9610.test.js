const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'),
);
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

assert.equal(
  manifest.side_panel?.default_path,
  'sidepanel.html',
  'the packaged extension must retain a valid side-panel entrypoint',
);
assert(
  manifest.permissions?.includes('sidePanel'),
  'the sidePanel permission must remain packaged',
);
assert(
  background.includes('configureSidePanelLaunchV9610') &&
    background.includes('openPanelOnActionClick: true') &&
    background.includes("path: 'sidepanel.html'") &&
    background.includes('enabled: true'),
  'worker evaluation must explicitly enable the panel and toolbar launch',
);
assert(
  html.includes('id="mapsBusinessTypeV9610"') &&
    html.includes('id="mapsLocationV9610"') &&
    html.includes('id="openMapsSearchV9610"'),
  'Scan must expose business-type and location commands',
);
assert(
  html.includes('Choose a market or enter one website') &&
    html.includes('Build commands'),
  'Scan must communicate the guided growth sequence',
);
assert(
  panel.includes("type: 'open-maps-search-v9610'") &&
    background.includes("'open-maps-search-v9610'") &&
    background.includes('https://www.google.com/maps/search/'),
  'the prepared Maps command must be wired through the worker',
);
assert(
  css.includes('.guided-scan-v9610') &&
    css.includes('.guided-scan-steps-v9610'),
  'the guided command surface must be styled',
);

console.log('guided-growth-scan-and-launch-v9610: passed');
