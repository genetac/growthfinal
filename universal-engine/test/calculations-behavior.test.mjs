import test from "node:test";
import assert from "node:assert/strict";
import * as c from "../src/calculations.mjs";

test("C01–C03: document, balance and settlement examples", () => {
  assert.equal(
    c.documentTotals({
      currency: "EUR",
      unitMinor: "1999",
      quantity: 3,
      discountBps: 1000,
      taxBps: 2100,
    }).grossMinor,
    "6530",
  );
  assert.equal(
    c.remainingDue({
      currency: "EUR",
      invoiceMinor: "12100",
      creditsMinor: "1210",
      paidMinor: "10000",
    }).dueMinor,
    "890",
  );
  assert.equal(
    c.settlement({
      currency: "EUR",
      capturedMinor: "12100",
      refundsMinor: "2420",
      feesMinor: "242",
    }).expectedNetMinor,
    "9438",
  );
});
test("C04–C08: cash, FX, spend, stock and purchase proposal", () => {
  const cash = c.cashScenario({
    currency: "EUR",
    openingMinor: "500000",
    asOf: "2026-11-01",
    horizon: "2026-12-01",
    flows: [
      {
        id: "f1",
        economicEventId: "e1",
        date: "2026-11-05",
        currency: "EUR",
        direction: "in",
        kind: "forecast",
        quality: "fresh",
        amountMinor: "250000",
      },
      {
        id: "f2",
        economicEventId: "e2",
        date: "2026-11-08",
        currency: "EUR",
        direction: "out",
        kind: "committed",
        quality: "fresh",
        amountMinor: "400000",
      },
    ],
  });
  assert.equal(cash.endingMinor, "350000");
  assert.equal(
    c.convertFx({
      sourceCurrency: "USD",
      targetCurrency: "EUR",
      sourceMinor: "100000",
      sourceExponent: 2,
      targetExponent: 2,
      sourcePerTargetNumerator: "110",
      sourcePerTargetDenominator: "100",
    }).targetMinor,
    "90909",
  );
  assert.equal(
    c.budgetAvailability({
      currency: "EUR",
      budgetMinor: "100000",
      actualMinor: "60000",
      commitmentsMinor: "25000",
    }).availableMinor,
    "15000",
  );
  assert.deepEqual(
    c.inventoryPosition({
      opening: 100,
      receipts: 40,
      consumption: 15,
      adjustment: -5,
      reserved: 20,
      unusable: 5,
    }),
    { onHand: "120", available: "95" },
  );
  const reorder = c.replenishment({
    dailyDemand: 12,
    leadDays: 5,
    safetyStock: 20,
    inventoryPosition: 75,
    targetLevel: 140,
    packSize: 10,
  });
  assert.equal(reorder.reorderPoint, "80");
  assert.equal(reorder.proposedUnits, "70");
});
test("C09–C15: evidence, time, SLO, risk and recovery", () => {
  const f = c.forecastAccuracy({ actual: [100, 120], forecast: [90, 130] });
  assert.equal(f.wapePercent, "9.09");
  assert.equal(f.mae, "10.00");
  assert.equal(f.bias, "0");
  assert.equal(
    c.utilization({ occupied: 420, capacity: 600 }).percent,
    "70.00",
  );
  assert.equal(c.onTimeInFull({ met: 8, eligible: 10 }).percent, "80.00");
  const duration = c.businessDuration({
    start: "2026-11-06T14:00:00Z",
    end: "2026-11-09T08:00:00Z",
    timeZone: "Europe/Vilnius",
  });
  assert.equal(duration.businessMinutes, 120);
  assert.equal(duration.elapsedMinutes, 3960);
  const slo = c.serviceObjective({ total: 10000, bad: 12, targetBps: 9990 });
  assert.equal(slo.successPercent, "99.88");
  assert.equal(slo.remainingBadEvents, "-2.00");
  assert.equal(slo.burnRate, "1.20");
  const risk = c.riskEstimate({
    likelihoodScore: 4,
    impactScore: 5,
    probabilityNumerator: 1,
    probabilityDenominator: 10,
    lossMinor: "1000000",
    currency: "EUR",
  });
  assert.equal(risk.ordinalScore, "20");
  assert.equal(risk.expectedLossMinor, "100000");
  assert.deepEqual(
    c.recovery({
      incident: "2026-11-04T15:00:00Z",
      checkpoint: "2026-11-04T12:00:00Z",
      verified: "2026-11-04T18:00:00Z",
    }),
    { dataGapMilliseconds: 10800000, recoveryMilliseconds: 10800000 },
  );
});
test("C16–C20: care economics, coverage, SMS and staffed time", () => {
  assert.equal(
    c.carePriceFloor({
      costMinor: "13000",
      targetMarginBps: 5500,
      currency: "EUR",
    }).minimumPriceMinor,
    "28889",
  );
  assert.equal(
    c.realizedRoi({
      contributionMinor: "40000",
      savingsMinor: "10000",
      costMinor: "20000",
      currency: "EUR",
    }).roiPercent,
    "150.00",
  );
  assert.equal(
    c.monitoringCoverage({ passed: 7, failed: 1, missing: 2 }).coveragePercent,
    "80.00",
  );
  for (const [message, expected] of [
    ["a".repeat(160), 1],
    ["a".repeat(161), 2],
    ["^".repeat(160), 3],
    ["😀".repeat(70), 3],
  ])
    assert.equal(
      c.smsEstimate({ message, currency: "EUR" }).segments,
      expected,
    );
  assert.equal(
    c.staffedResponseDuration({
      start: "2026-11-06T14:00:00Z",
      end: "2026-11-09T08:00:00Z",
      timeZone: "Europe/Vilnius",
    }).businessMinutes,
    120,
  );
});
test("daylight saving counts actual elapsed minutes", () => {
  const t = c.businessDuration({
    start: "2026-03-28T23:00:00Z",
    end: "2026-03-29T02:00:00Z",
    timeZone: "Europe/Vilnius",
    workingDays: [0],
    startMinute: 60,
    endMinute: 300,
  });
  assert.equal(t.elapsedMinutes, 180);
  assert.equal(t.businessMinutes, 180);
});
