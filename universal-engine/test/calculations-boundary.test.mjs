import test from "node:test";
import assert from "node:assert/strict";
import * as c from "../src/calculations.mjs";
test("exact aggregates exceed Number safe range without losing cents", () => {
  assert.equal(
    c.documentTotals({
      unitMinor: "9007199254740993",
      quantity: 2,
      discountBps: 0,
      taxBps: 0,
      currency: "EUR",
    }).grossMinor,
    "18014398509481986",
  );
  assert.throws(
    () =>
      c.documentTotals({
        unitMinor: 9007199254740992,
        quantity: 2,
        discountBps: 0,
        taxBps: 0,
        currency: "EUR",
      }),
    /safe integer/,
  );
});
test("unknown cash, duplicate events and mixed currencies do not become invented balances", () => {
  const base = {
    currency: "EUR",
    openingMinor: "10",
    asOf: "2026-01-01",
    horizon: "2026-02-01",
  };
  const flow = {
    id: "a",
    economicEventId: "same",
    date: "2026-01-03",
    currency: "EUR",
    direction: "in",
    kind: "forecast",
    quality: "unknown",
    amountMinor: "5",
  };
  const out = c.cashScenario({ ...base, flows: [flow] });
  assert.equal(out.status, "incomplete");
  assert.equal(out.endingMinor, undefined);
  assert.throws(
    () => c.cashScenario({ ...base, flows: [flow, { ...flow, id: "b" }] }),
    /duplicate economic event/,
  );
  assert.throws(
    () => c.cashScenario({ ...base, flows: [{ ...flow, currency: "USD" }] }),
    /mixed currency/,
  );
});
test("zero denominators, impossible stock and invalid calendar fail visibly", () => {
  assert.equal(
    c.forecastAccuracy({ actual: [0, 0], forecast: [1, 0] }).wapeStatus,
    "undefined",
  );
  assert.throws(() => c.utilization({ occupied: 1, capacity: 0 }));
  assert.throws(() =>
    c.inventoryPosition({
      opening: 1,
      receipts: 0,
      consumption: 0,
      reserved: 2,
      unusable: 0,
    }),
  );
  assert.throws(() =>
    c.businessDuration({
      start: "2026-02-30T09:00:00Z",
      end: "2026-03-03T10:00:00Z",
      timeZone: "UTC",
    }),
  );
  assert.throws(
    () =>
      c.businessDuration({
        start: "2026-11-03T09:00:00Z",
        end: "2026-11-03T10:00:00Z",
      }),
    /explicit time zone/,
  );
  assert.throws(() =>
    c.carePriceFloor({ costMinor: 1, targetMarginBps: 10000, currency: "EUR" }),
  );
});
test("SMS custom provider profile is explicit, and encoding is labeled estimate", () => {
  assert.equal(
    c.smsEstimate({ message: "a".repeat(305), currency: "EUR", gsmMulti: 152 })
      .segments,
    3,
  );
  const emoji = c.smsEstimate({
    message: "😀".repeat(36),
    currency: "EUR",
    segmentPriceMinor: "5",
  });
  assert.equal(emoji.segments, 2);
  assert.equal(emoji.estimatedCostMinor, "10");
  assert.match(emoji.classification, /estimate/);
  assert.throws(
    () => c.smsEstimate({ message: "\uD83D", currency: "EUR" }),
    /unpaired/,
  );
});
