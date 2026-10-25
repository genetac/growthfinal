const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

assert(background.includes("if (message.type === 'save-ai-connection-v9547')"), 'background save route must be registered');
assert(background.includes("if (message.type === 'test-saved-ai-connection-v9547')"), 'background saved-route test must be registered');
assert(background.includes('const settings = await getSavedAiSettings();'), 'saved-route test must load the settings from Chrome storage');
assert(background.includes('apiKey: cfg.apiKey || cfg.key ||'), 'OpenAI-compatible provider credentials must be mapped into the request client');
assert(background.includes('This deliberately does\n      // not accept an API key in the test message'), 'test message must not accept UI-provided key material');
assert(!sidepanel.includes("type: 'test-ai',\n      aiSettings: saved,"), 'primary connection test must not send a second settings/key payload');
assert(sidepanel.includes("type: 'test-saved-ai-connection-v9547'"), 'primary connection test must invoke stored-route liveness');
console.log('API liveness persistence static checks passed.');
