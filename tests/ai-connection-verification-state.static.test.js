const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

assert(background.includes("status: 'pending'"), 'saving a route must explicitly create a pending verification state');
assert(background.includes('aiConnectionRouteFingerprintV9548'), 'verification must be bound to an exact route fingerprint');
assert(background.includes("'final_ai_client_review'"), 'successful Final AI Client Reviews must be able to confirm a route');
assert(background.includes("if (execution?.fallbackUsed)"), 'fallback output must never verify the primary route');
assert(sidepanel.includes('Saved · not confirmed'), 'UI must name the saved-but-unconfirmed state');
assert(sidepanel.includes('Final AI Client Review'), 'UI must explain the production confirmation path');
assert(!sidepanel.includes("if (mode === 'local') {\n    result.textContent = '⏳ Testing local server and loading models…'"), 'local testing must use the same persisted route test as cloud routes');
console.log('AI connection verification-state static checks passed.');
