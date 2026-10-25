const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const zoomRuntime = read('mobile-zoom.js');
const zoomCss = read('mobile-zoom.css');

for (const page of ['sidepanel.html', 'dossier.html', 'lead-desk.html', 'artifact-view.html']) {
  const html = read(page);
  assert(html.includes('user-scalable=yes'), `${page} must explicitly allow browser pinch zoom`);
  assert(html.includes('maximum-scale=5'), `${page} must expose a useful native zoom range`);
  assert(html.includes('mobile-zoom.css'), `${page} must load the mobile zoom styles`);
  assert(html.includes('mobile-zoom.js'), `${page} must load the visible zoom fallback`);
}

assert(zoomCss.includes('pinch-zoom'), 'Mobile touch contracts must preserve pinch zoom');
assert(zoomRuntime.includes("chrome.tabs.getCurrent()"), 'A full extension tab must use native Chromium zoom when available');
assert(zoomRuntime.includes('chrome.tabs.setZoom(tab.id, value)'), 'The native zoom control must target only the current extension tab');
assert(zoomRuntime.includes('growth-os-css-zoom-fallback-v9140'), 'Constrained extension hosts need a CSS zoom fallback');
assert(zoomRuntime.includes('MIN_ZOOM_V9140 = 0.6') && zoomRuntime.includes('MAX_ZOOM_V9140 = 2'), 'Visible controls must have guarded zoom limits');

for (const stylesheet of ['sidepanel.css', 'dossier.css']) {
  const css = read(stylesheet);
  assert(!/touch-action:\s*(?:pan-x|pan-y)\s*;/.test(css), `${stylesheet} must not strip pinch zoom from a scroll or tab surface`);
}

console.log('mobile-page-zoom-v9140: passed');
