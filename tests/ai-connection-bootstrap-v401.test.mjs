import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bg = readFileSync('background.js', 'utf8');
const side = readFileSync('sidepanel.js', 'utf8');
const html = readFileSync('sidepanel.html', 'utf8');

assert.match(bg, /function isSafeAiSetupDiscoveryRequestV4C/);
assert.match(bg, /method !== 'GET'/);
assert.match(bg, /path === '\/models'/);
assert.match(bg, /!isSafeAiSetupDiscoveryRequestV4C\(input, init\)/);
assert.match(side, /async function ensureActiveModelSelectedV9672/);
assert.match(side, /await refreshProviderModels\(provider\)/);
assert.match(side, /clean.includes\('deepseek-v4-pro'\)/);
assert.match(side, /attempted = await ensureActiveModelSelectedV9672\(\)/);
assert.match(side, /settings = await ensureActiveModelSelectedV9672\(\)/);
assert.match(html, /Save\/Test will load the verified catalog/);
console.log('AI connection bootstrap hotfix: PASS');
