const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

// 1. Reviews tab container exists with the queue list element.
assert(html.includes('id="reviewsQueueListV10"'), 'Reviews tab must include #reviewsQueueListV10');

// 2. Each pending row gets an explicit individual Continue / Retry / Stop / Connect AI button.
assert(sidepanel.includes("const goBtn = el('button', 'primary-action', terminalIssue ? 'Retry review' : 'Continue')"), 'individual Continue / Retry button must be created per pending row');
assert(sidepanel.includes("const stopBtn = el('button', 'secondary-action', 'Stop')"), 'individual Stop button must be created for active reviews');
assert(sidepanel.includes("const configureBtn = el('button', 'secondary-action', 'Connect AI')"), 'Connect AI button must be created when AI is not configured');

// 3. Individual Continue sends the durable runner's start-selected message.
assert(sidepanel.includes("type: 'start-selected-final-ai-review-v9601', leadId, sourceItems"), "individual Continue must send start-selected-final-ai-review-v9601 with leadId and sourceItems");

// 4. Individual Stop sends the durable runner's stop-current message.
assert(sidepanel.includes("type: 'stop-current-direct-final-ai-review-v9598', leadId, reason:"), "individual Stop must send stop-current-direct-final-ai-review-v9598 with leadId and reason");

// 5. The handler re-renders the queue on success and on failure (so the row stays honest).
assert(/goBtn\.addEventListener\('click', async \(\) => {[\s\S]*?finally \{ renderReviewsQueueV10\(\); \}/.test(sidepanel), 'individual Review handler must always re-render the queue in finally');
assert(/stopBtn\.addEventListener\('click', async \(\) => {[\s\S]*?finally \{ renderReviewsQueueV10\(\); \}/.test(sidepanel), 'individual Stop handler must always re-render the queue in finally');

// 6. The individual action is suppressed when AI is not configured.
assert(sidepanel.includes("if (active)"), 'active reviews must show Stop, not Continue');
assert(sidepanel.includes("else if (status !== 'not-configured')"), 'non-active reviews with configured AI must show Continue/Retry; not-configured must show Connect AI');

// 7. The handler reports a named failure to the operator instead of silently swallowing it.
assert(/goBtn\.addEventListener\('click', async \(\) => {[\s\S]*?alert\(error\?\.message \|\| 'Could not start this review\.'\)/.test(sidepanel), 'individual Review failure must alert a named error');

console.log('individual-review-v10: passed');
