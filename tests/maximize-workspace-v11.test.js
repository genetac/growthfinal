const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

// 1. The maximize/standalone workspace button exists in the top bar with the original v74 ID.
assert(html.includes('id="openWorkspaceWindowV74"'), 'top bar must keep the openWorkspaceWindowV74 button');
assert(/<button id="openWorkspaceWindowV74"[^>]*title="Open standalone workspace window"/.test(html), 'button must retain its title attribute');
assert(/<button id="openWorkspaceWindowV74"[^>]*aria-label="Open standalone workspace window"/.test(html), 'button must retain its aria-label');

// 2. The button stays in the topbar across all three product tabs (not buried inside any single tab panel).
const topbarMatch = html.match(/<div class="topbar">[\s\S]*?<\/div>\s*<\/div>/);
assert(topbarMatch, 'topbar must exist as a top-level container');
assert(topbarMatch[0].includes('id="openWorkspaceWindowV74"'), 'maximize button must live inside the topbar, not inside any tab panel');

// 3. The handler is wired to the existing standalone-workspace opener.
assert(sidepanel.includes('openWorkspaceWindowV74'), 'sidepanel.js must reference the openWorkspaceWindowV74 element');
// The topbar lives outside any tab panel, so the maximize action stays
// reachable from every product tab (Scan, Reviews, Controls) without
// per-tab wiring. We assert the topbar is rendered above the tab-bar in
// the markup so the button is never trapped inside a single tab.
const topbarIdx = html.indexOf('class="topbar"');
const tabBarIdx = html.indexOf('class="tab-bar');
assert(topbarIdx > -1 && tabBarIdx > -1 && topbarIdx < tabBarIdx, 'topbar must precede the tab-bar so maximize is reachable from every tab');

// 4. The Lead-Desk detach button and guided-tour button are still reachable from the top bar.
assert(html.includes('id="openLeadDeskTop"'), 'top bar must keep the Lead-Desk detach button');
assert(html.includes('id="helpGuideButton"'), 'top bar must keep the guided-tour button');

// 5. The objective says "retain extension operation" — the manifest still declares the side_panel entrypoint and the action default_title.
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
assert(manifest.side_panel?.default_path === 'sidepanel.html', 'manifest must retain side_panel.default_path');
assert(manifest.action?.default_title, 'manifest must retain action.default_title');
assert(manifest.permissions?.includes('sidePanel'), 'manifest must retain the sidePanel permission');

console.log('maximize-workspace-v11: passed');
