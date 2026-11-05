import { digest } from "./core.mjs";
export const REQUIRED_GATES = Object.freeze([
  "independent-code-review",
  "current-host-build",
  "actor-and-tenant-isolation",
  "runtime-and-provider-acceptance",
  "domain-calculations",
  "recovery-and-current-erasures",
  "care-alert-delivery",
  "client-scope-and-rights",
]);
export function evaluateReadiness({
  codeDigest,
  configurationDigest,
  receipts = [],
  now = Date.now(),
} = {}) {
  const failures = [];
  if (
    typeof codeDigest !== "string" ||
    !/^[a-f0-9]{64}$/.test(codeDigest) ||
    typeof configurationDigest !== "string" ||
    !/^[a-f0-9]{64}$/.test(configurationDigest)
  )
    failures.push("Exact code and configuration fingerprints required");
  for (const gate of REQUIRED_GATES) {
    const rows = receipts.filter(
      (r) =>
        r.gate === gate &&
        r.codeDigest === codeDigest &&
        r.configurationDigest === configurationDigest &&
        r.evidenceClass === "independent-operator-reported" &&
        r.reviewer &&
        r.evidence &&
        Number.isSafeInteger(r.recordedAt) &&
        r.recordedAt <= now &&
        r.validUntil > now,
    );
    if (rows.length !== 1 || rows[0].result !== "passed") failures.push(gate);
  }
  return {
    ready: failures.length === 0,
    failures,
    approval:
      "No approval is bundled; references must be independently checked for authenticity. This evaluator does not deploy or certify.",
  };
}
