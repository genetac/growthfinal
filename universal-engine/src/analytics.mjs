import * as formulas from "./calculations.mjs";
import { fail, id } from "./core.mjs";
export const calculationRegistry = Object.freeze(
  Object.fromEntries(
    [
      "documentTotals",
      "remainingDue",
      "settlement",
      "cashScenario",
      "convertFx",
      "budgetAvailability",
      "inventoryPosition",
      "replenishment",
      "forecastAccuracy",
      "utilization",
      "onTimeInFull",
      "businessDuration",
      "serviceObjective",
      "riskEstimate",
      "recovery",
      "carePriceFloor",
      "realizedRoi",
      "monitoringCoverage",
      "smsEstimate",
      "staffedResponseDuration",
    ].map((name, i) => [
      "C" + String(i + 1).padStart(2, "0"),
      {
        id: "C" + String(i + 1).padStart(2, "0"),
        version: 1,
        name,
        calculate: formulas[name],
      },
    ]),
  ),
);
export function calculate(calculationId, inputs) {
  const c = Object.hasOwn(calculationRegistry, calculationId)
    ? calculationRegistry[calculationId]
    : null;
  if (!c) fail("unsupported", "Unknown calculation");
  return {
    id: c.id,
    version: c.version,
    result: c.calculate(inputs),
    status: "calculation only; source and domain approval are separate",
  };
}
export async function usageReport(
  engine,
  token,
  business,
  { maxRecords = 10000 } = {},
) {
  const s = await engine.session(token, "usage.read", business),
    totals = new Map();
  let after = "",
    count = 0;
  do {
    const page = await engine.store.list(s.tenant, business, "usage", {
      limit: Math.min(200, maxRecords - count),
      after,
    });
    for (const row of page.items) {
      const u = row.data,
        key = JSON.stringify([
          u.resource,
          u.application,
          u.unit,
          u.classification,
          u.currency ?? null,
        ]),
        t = totals.get(key) ?? {
          resource: u.resource,
          application: u.application,
          unit: u.unit,
          classification: u.classification,
          currency: u.currency ?? null,
          quantity: "0",
          costMinor: null,
        };
      t.quantity = String(BigInt(t.quantity) + BigInt(u.quantity));
      if (u.costMinor !== undefined)
        t.costMinor = String(BigInt(t.costMinor ?? "0") + BigInt(u.costMinor));
      totals.set(key, t);
    }
    count += page.items.length;
    after = page.next;
  } while (after && count < maxRecords);
  return {
    rows: [...totals.values()],
    count,
    truncated: !!after,
    note: "Estimates, measured usage, invoice amounts, units and currencies remain separate.",
  };
}
