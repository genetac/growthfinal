const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const sidepanel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

// 1. The persistent accuracy notice exists near scan readiness.
assert(html.includes('id="scanAccuracyNoticeV11"'), 'Scan tab must include #scanAccuracyNoticeV11');
assert(/<p id="scanAccuracyNoticeV11"[^>]*aria-live="polite">/.test(html), 'accuracy notice must be aria-live polite so screen readers announce updates');

// 2. The notice copy states the current policy: Scout core public evidence works without optional services; performance, private Google, and paid-provider layers are measured separately in Growth OS; missing data stays not measured.
const noticeMatch = html.match(/<p id="scanAccuracyNoticeV11"[^>]*>([^<]+)<\/p>/);
assert(noticeMatch, 'accuracy notice text must be inline in the markup');
const noticeText = noticeMatch[1];
assert(/core public evidence works without optional services/i.test(noticeText), 'notice must say core public evidence works without optional services');
assert(/performance/i.test(noticeText), 'notice must mention the separate performance layer');
assert(/private google/i.test(noticeText), 'notice must mention private Google evidence separately');
assert(/paid-provider/i.test(noticeText), 'notice must mention paid-provider evidence separately');
assert(/not measured/i.test(noticeText), 'notice must say disconnected data is not measured');
assert(/separately|honest|complete|accurate/i.test(noticeText), 'notice must make the measurement-layer boundary explicit');

// 3. The CSS scopes the notice so it stays concise and persistent.
assert(css.includes('.scan-accuracy-notice-v11'), 'CSS must define .scan-accuracy-notice-v11');
assert(css.includes('font-size: 12px'), 'notice must be concise (font-size: 12px)');

// 4. The never-estimate policy is enforced in the background layer: unconfigured optional services must never fabricate a measurement.
assert(background.includes('not measured') || background.includes('not-measured'), 'background must retain the not-measured phrasing for missing measurements');
// A legitimate "Lead-priority estimate" comment may mention PageSpeed as one
// input among many. We only fail if the code claims to estimate THE VALUE OF
// PageSpeed or Google Places data when it is unconfigured — i.e. estimates
// the metric itself, not the lead-priority aggregate that consumes it.
assert(!/estimate (?:the )?(?:mobile )?pagespeed/i.test(background), 'background must never estimate PageSpeed values when the API is unconfigured');
assert(!/estimate (?:the )?google places/i.test(background), 'background must never estimate Google Places data when the API is unconfigured');

// 5. The side-panel surfaces explicit missing/not-measured states for optional services.
assert(sidepanel.includes("'not-configured'") || sidepanel.includes("not-configured"), 'sidepanel must surface a not-configured state for optional services');

console.log('api-accuracy-notice-v11: passed');
