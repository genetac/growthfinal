const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'workflow-control-final-v9598.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');

assert(
  background.includes('function directClaimRunnerV9660(source')
    && background.includes('function directReleaseRunnerV9660(owner'),
  'the Final AI engine must expose one synchronous single-flight owner',
);
assert.match(
  background,
  /async function directRunSpecificV9650[\s\S]*?const runnerOwner = directClaimRunnerV9660[\s\S]*?const current = \(await getAiJobs\(\)\)/,
  'Continue must claim the provider slot before its first awaited job read',
);
assert.match(
  background,
  /async function directRunNextV9598[\s\S]*?const runnerOwner = directClaimRunnerV9660[\s\S]*?await chrome\.storage\.local\.get/,
  'Review all continuation must claim the provider slot before its first storage await',
);
assert(
  controller.includes('advanceIfComplete:true')
    && controller.includes('next unfinished business in no-website-first order'),
  'global Continue must deterministically advance beyond a completed selection',
);
assert(
  panel.includes("'direct-ready-v9597': 'Queued — waiting turn'")
    && panel.includes('Never more than one AI review runs at once.'),
  'waiting jobs must be displayed as waiting, never as simultaneously reviewing',
);
assert(
  html.includes('Where reviews are saved:')
    && html.includes('Chrome’s configured Downloads folder'),
  'the Reviews page must explain internal persistence and the portable export location',
);

console.log('final-review-single-flight-and-storage-v9660: passed');
