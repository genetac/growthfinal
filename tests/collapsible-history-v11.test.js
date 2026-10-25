const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

// 1. CSS for the compact-history accordion exists.
['.result-compact-v11', '.result-compact-header-v11', '.result-compact-name-v11', '.result-compact-status-v11', '.result-compact-chevron-v11', '.result-compact-body-v11', '.is-expanded-v11'].forEach((selector) => {
  assert(css.includes(selector), `CSS must define ${selector}`);
});
assert(css.includes('.result-compact-v11.is-expanded-v11 .result-compact-chevron-v11 { transform: rotate(180deg); }'), 'chevron must rotate when expanded');

// 2. The renderer wraps every result card in the compact-history container.
assert(sidepanel.includes('function renderCompactHistoryItem(item)'), 'renderCompactHistoryItem must be defined');
assert(/renderCompactHistoryItem[\s\S]*?el\('article', 'result result-compact-v11'\)/.test(sidepanel), 'each history item must be wrapped in a result-compact-v11 article');

// 3. Only one history item is expanded at a time.
assert(sidepanel.includes('let expandedScannerKeyV11 = null;'), 'expandedScannerKeyV11 singleton must exist');
assert(sidepanel.includes('function toggleCompactHistoryItemV11(key, wrapper, body, item)'), 'toggleCompactHistoryItemV11 must be defined');
assert(/toggleCompactHistoryItemV11[\s\S]*?if \(expandedScannerKeyV11\) {[\s\S]*?collapseCompactHistoryItemV11/.test(sidepanel), 'expanding a new item must collapse the previous one');

// 4. Body is built lazily from the existing renderCard output, preserving evidence/actions.
assert(sidepanel.includes('function expandCompactHistoryItemV11(wrapper, body, item, header)'), 'expandCompactHistoryItemV11 must be defined');
assert(/expandCompactHistoryItemV11[\s\S]*?body\.appendChild\(renderCard\(item\)\)/.test(sidepanel), 'expanding must lazily append the existing renderCard output');
assert(/expandCompactHistoryItemV11[\s\S]*?body\.dataset\.builtV11 = 'true'/.test(sidepanel), 'lazy build must be cached via dataset.builtV11');

// 5. The progressive renderer uses the compact wrapper (so viewport/state protections still apply).
assert(sidepanel.includes('function renderResultCardsProgressivelyV75'), 'progressive renderer must exist');
assert(/renderResultCardsProgressivelyV75[\s\S]*?fragment\.appendChild\(renderCompactHistoryItem\(ordered\[index\]\)\)/.test(sidepanel), 'progressive renderer must append compact-history items, not raw cards');

// 6. Status label surfaces review state, deliverable progress, and issue states.
assert(sidepanel.includes('function compactHistoryStatusLabelV11(item)'), 'compactHistoryStatusLabelV11 must be defined');
['Reviewed', 'Reviewing…', 'Needs attention', 'Scanned'].forEach((label) => {
  assert(sidepanel.includes(`'${label}'`) || sidepanel.includes(`return '${label}'`) || sidepanel.includes(`return '${label.toLowerCase()}'`) || new RegExp(label).test(sidepanel), `status label must include "${label}"`);
});

console.log('collapsible-history-v11: passed');
