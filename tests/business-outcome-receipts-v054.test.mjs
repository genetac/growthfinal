import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("v0.54 schema, bootstrap and migration contain canonical outcome receipt tables", () => {
  for (const source of [read("db/schema.ts"), [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), read("drizzle/0039_business_outcome_receipts.sql")]) {
    assert.match(source, /business_outcome_receipts/);
    assert.match(source, /business_outcome_receipt_events/);
    assert.match(source, /idempotency_hash/);
    assert.match(source, /related_experiment_id/);
    assert.match(source, /void_reason/);
  }
});

test("v0.54 core normalizes privacy-safe references and summarizes only active receipts", () => {
  const script = String.raw`
    import {
      normalizeBusinessOutcomeReceipt,
      businessOutcomeReceiptHash,
      summarizeBusinessOutcomeReceipts,
    } from './lib/business-outcome-receipts.ts';
    const normalized = await normalizeBusinessOutcomeReceipt({
      businessId: 'biz_test',
      now: '2026-08-18T09:00:00.000Z',
      receipt: {
        eventType: 'lead.received',
        occurredAt: '2026-08-18T08:00:00.000Z',
        journeyReference: 'crm-123',
        subjectReference: 'contact-456',
        sourceType: 'crm',
        sourceSystem: 'test-crm',
      },
    });
    if (!normalized.journeyHash || normalized.journeyHash.includes('crm-123')) throw new Error('journey reference was not hashed');
    if (!normalized.subjectHash || normalized.subjectHash.includes('contact-456')) throw new Error('subject reference was not hashed');
    if (normalized.provenance !== 'first-party-measured') throw new Error('wrong provenance');
    const hash = await businessOutcomeReceiptHash(normalized);
    const base = { ...normalized, id: 'r1', workspaceId: 'ws', businessId: 'biz_test', status: 'active', receiptHash: hash, recordedBy: 'x', recordedAt: normalized.occurredAt, voidedAt: '', voidedBy: '', voidReason: '' };
    const summary = summarizeBusinessOutcomeReceipts({
      businessId: 'biz_test', window: '30d', periodStart: '2026-07-19T00:00:00.000Z', periodEnd: '2026-08-18T09:00:00.000Z',
      receipts: [
        base,
        { ...base, id: 'r2', eventType: 'lead.qualified', quantity: 1 },
        { ...base, id: 'r3', eventType: 'booking.created', quantity: 1 },
        { ...base, id: 'r4', eventType: 'sale.recorded', quantity: 1 },
        { ...base, id: 'r5', eventType: 'revenue.recorded', amount: 500, currency: 'EUR' },
        { ...base, id: 'r6', eventType: 'gross_profit.recorded', amount: 220, currency: 'EUR' },
        { ...base, id: 'r7', eventType: 'sale.recorded', status: 'voided' },
      ],
    });
    if (summary.counts['sale.recorded'] !== 1) throw new Error('voided receipt counted');
    if (summary.revenue !== 500 || summary.grossProfit !== 220) throw new Error('money summary wrong');
    if (summary.rates.leadToSale !== 1) throw new Error('lead-to-sale rate wrong');
    let rejected = false;
    try { await normalizeBusinessOutcomeReceipt({ businessId: 'biz_test', receipt: { eventType: 'revenue.recorded' } }); } catch { rejected = true; }
    if (!rejected) throw new Error('revenue without amount should fail');
    rejected = false;
    try { await normalizeBusinessOutcomeReceipt({ businessId: 'biz_test', receipt: { eventType: 'lead.received', metadata: { customerEmail: 'x@example.com' } } }); } catch { rejected = true; }
    if (!rejected) throw new Error('PII metadata key should fail');
  `;
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test("v0.54 exposes operator and signed API outcome surfaces", () => {
  const internalRoute = read("app/api/business-outcomes/route.ts");
  const publicRoute = read("app/api/v1/outcomes/route.ts");
  const contract = read("lib/public-api-contract.ts");
  const openapi = read("lib/public-api-openapi.ts");
  const ui = read("app/business-outcomes.tsx");
  assert.match(internalRoute, /recordBusinessOutcomeReceipt/);
  assert.match(internalRoute, /voidBusinessOutcomeReceipt/);
  assert.match(publicRoute, /outcomes:read/);
  assert.match(publicRoute, /outcomes:write/);
  assert.match(contract, /business\.outcome\.recorded/);
  assert.match(openapi, /"\/outcomes"/);
  assert.match(ui, /Leads → bookings → sales/);
  assert.match(ui, /Do not type a customer name, email, phone number or address/);
});

test("v0.54 outcome-receipt schema 16 remains preserved in Digital Twin history", () => {
  const twin = read("lib/canonical-evidence.ts");
  assert.match(twin, /outcomeReceipts: \{ schemaVersion: 16 \}/);
  assert.match(twin, /schemaVersion: 17/);
  assert.match(twin, /business\.outcome\.summary/);
  assert.match(twin, /recent30d/);
  assert.match(twin, /outcomes,/);
});
