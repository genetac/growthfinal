const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

assert(html.includes('connectionTruthStatusV9544'), 'truthful connection status element must exist');
assert(!html.includes('deepseek-v4-flash') && !html.includes('deepseek-v4-pro'), 'unverified DeepSeek placeholder models must not ship');
assert(css.includes('.topbar {\n  position: sticky;'), 'topbar must be sticky');
assert(css.includes('.tab-bar {\n  position: sticky;'), 'tabs must be sticky');
assert(sidepanel.includes('Selected AI configuration:'), 'selected configuration must not claim an active connection');
assert(sidepanel.includes('Saved & verified'), 'successful tests must record verification');
assert(sidepanel.includes('Saved · not confirmed'), 'saved but unconfirmed state must be shown');
assert(background.includes('No ${connection.label} API key was received for this test'), 'missing-key error must describe the actual test payload');
assert(!background.includes("'deepseek-v4-flash'"), 'DeepSeek fallback model must not silently invent a model');
console.log('API truth and sticky navigation static checks passed.');
