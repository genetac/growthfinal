/*
 * tests/audit-logger-redaction.test.mjs — B0 fix §C.5.6.
 *
 * Asserts that audit-logger.js's redactAuditDetails() function:
 *   - redacts object keys matching the SECRET_KEY regex (api_key, password,
 *     secret, token, authorization, cookie, credential, etc.)
 *   - redacts Bearer tokens, OpenAI sk-..., Google AIza..., Supabase
 *     sb_publishable_... in string values
 *   - recurses into nested objects and arrays
 *   - truncates at depth 12
 *
 * Run: node tests/audit-logger-redaction.test.mjs
 */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const { redactAuditDetails, createRedactedAuditEvent, AUDIT_LEDGER_KEY, MAX_AUDIT_EVENTS } = await import(pathToFileURL(join(root, 'audit-logger.js')).href);

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- redactAuditDetails: secret keys ---
const obj1 = { api_key: 'sk-abc123', password: 'hunter2', normalField: 'visible' };
const red1 = redactAuditDetails(obj1);
ok('redacts api_key', red1.api_key === '[REDACTED]');
ok('redacts password', red1.password === '[REDACTED]');
ok('preserves normalField', red1.normalField === 'visible');

// --- redactAuditDetails: secret tokens in string values ---
const obj2 = { auth: 'Bearer abc.def.ghi', note: 'sk-OpenAIsomething12345678', url: 'https://example.com/AIzaSyABCDEFGHIJKL_MNOPQR' };
const red2 = redactAuditDetails(obj2);
ok('redacts Bearer tokens', red2.auth === '[REDACTED]');
ok('redacts sk- tokens', red2.note === '[REDACTED]');
ok('redacts AIza tokens', red2.url === 'https://example.com/[REDACTED]');

// --- redactAuditDetails: recursion into nested objects ---
const obj3 = { outer: { inner: { secret: 'value', api_key: 'sk-test12345678' } } };
const red3 = redactAuditDetails(obj3);
ok('redacts nested secret', red3.outer.inner.secret === '[REDACTED]');
ok('redacts nested api_key', red3.outer.inner.api_key === '[REDACTED]');

// --- redactAuditDetails: recursion into arrays ---
const obj4 = { items: [{ token: 'sk-arr12345678' }, { password: 'arr-pass' }] };
const red4 = redactAuditDetails(obj4);
ok('redacts array element secret keys', red4.items[0].token === '[REDACTED]' && red4.items[1].password === '[REDACTED]');

// --- redactAuditDetails: depth truncation ---
let deep = { value: 'deep' };
for (let i = 0; i < 15; i++) deep = { nested: deep };
const red5 = redactAuditDetails(deep);
// At depth > 12 it should truncate. Walk down to find the truncation.
let cur = red5;
let foundTruncation = false;
for (let i = 0; i < 15; i++) {
  if (cur === '[TRUNCATED]') { foundTruncation = true; break; }
  cur = cur?.nested;
}
ok('truncates at depth > 12', foundTruncation);

// --- redactAuditDetails: non-secret keys are preserved ---
const obj6 = { businessName: 'Acme', address: '123 Main St', website: 'https://acme.com' };
const red6 = redactAuditDetails(obj6);
ok('preserves businessName', red6.businessName === 'Acme');
ok('preserves address', red6.address === '123 Main St');
ok('preserves website', red6.website === 'https://acme.com');

// --- redactAuditDetails: primitives pass through ---
ok('number passes through', redactAuditDetails(42) === 42);
ok('boolean passes through', redactAuditDetails(true) === true);
ok('null passes through', redactAuditDetails(null) === null);

// --- createRedactedAuditEvent: produces a valid AuditEvent record ---
const event = createRedactedAuditEvent('test-action', { api_key: 'sk-test12345678', note: 'visible' });
ok('event has type AuditEvent', event.type === 'AuditEvent');
ok('event has contractVersion', event.contractVersion === '1.0.0');
ok('event redacts api_key in details', event.details?.api_key === '[REDACTED]');
ok('event preserves note in details', event.details?.note === 'visible');

// --- Constants ---
ok('AUDIT_LEDGER_KEY is a string', typeof AUDIT_LEDGER_KEY === 'string' && AUDIT_LEDGER_KEY.length > 0);
ok('MAX_AUDIT_EVENTS is a positive integer', Number.isInteger(MAX_AUDIT_EVENTS) && MAX_AUDIT_EVENTS > 0);

console.log(`tests/audit-logger-redaction.test.mjs — ${passed} assertions passed.`);
