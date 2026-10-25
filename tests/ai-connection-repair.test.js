const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

['localPrimaryActionSlot', 'customPrimaryActionSlot', 'aiPrimaryActionsV9545'].forEach((id) => {
  assert(html.includes(`id="${id}"`), `${id} must exist`);
});
['gemini', 'openai', 'anthropic', 'deepseek', 'groq', 'openrouter', 'mistral', 'ollama-cloud'].forEach((provider) => {
  assert(html.includes(`id="cloudPrimaryActionSlot-${provider}"`), `${provider} must own a cloud action slot`);
});
assert(sidepanel.includes('movePrimaryAiActionsToActiveConnectionV9545'), 'action controls must follow active connection');
assert(sidepanel.includes('persistAndConfirmPrimarySettingsV9545'), 'connection save must be read back from storage');
assert(sidepanel.includes('save-ai-connection-v9547'), 'panel must use background-owned persistent connection saving');
assert(sidepanel.includes('test-saved-ai-connection-v9547'), 'panel must test the persisted background route only');
assert(sidepanel.includes('clearDirectAiTestResultV9547'), 'stale direct test errors must clear when connection details change');
assert(background.includes('persistAiConnectionV9547'), 'worker must persist the connection itself');
assert(background.includes('testPersistedAiConnectionV9547'), 'worker must test only the saved connection');
assert(background.includes('fallbackEnabled: false'), 'liveness test must not silently pass through a fallback provider');
assert(background.includes('No provider request was sent.'), 'storage mismatch must stop before provider call');
assert(css.includes('.primary-ai-action-slot'), 'action-slot styling must exist');
assert(!html.includes('Save primary AI connection'), 'legacy detached primary-action copy must be removed');
console.log('AI connection repair static checks passed.');
