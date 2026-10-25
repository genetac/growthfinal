const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const launcherHtml = fs.readFileSync(path.join(root, 'launcher.html'), 'utf8');
const launcherJs = fs.readFileSync(path.join(root, 'launcher.js'), 'utf8');
const launcherCss = fs.readFileSync(path.join(root, 'launcher.css'), 'utf8');

assert.equal(manifest.action?.default_popup, 'launcher.html', 'Android hosts need a normal action popup instead of an action.onClicked-only launch path');
for (const file of ['launcher.html', 'launcher.js', 'launcher.css']) {
  assert(fs.existsSync(path.join(root, file)), `${file} must be packaged`);
}
assert(launcherHtml.includes('href="sidepanel.html?surface=mobile"'), 'the popup must include a worker-independent full-tab workspace link');
assert(launcherHtml.includes('target="_blank"'), 'the complete workspace must escape the temporary action popup');
assert(!/<script(?![^>]*\bsrc=)/i.test(launcherHtml), 'the launcher must remain compatible with the extension CSP');
assert(launcherJs.includes("type: 'open-growth-os-launcher-v9690'"), 'the launcher must retain the native desktop side-panel option');
assert(background.includes("message?.type !== 'open-growth-os-launcher-v9690'"), 'the worker must handle the desktop launcher action');
assert(background.includes('openSidePanelFromLauncherV9690'), 'the worker must prefer the native desktop panel and safely fall back to a tab');
assert(launcherCss.includes('min-height: 48px'), 'launcher controls must be touch safe');
assert.doesNotThrow(() => new vm.Script(launcherJs, { filename: 'launcher.js' }));

console.log('lemur-action-launcher-v9690: passed');
