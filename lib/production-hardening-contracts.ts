export const GROWTH_KERNEL_COLLECTIONS = Object.freeze([
  "businesses", "observations", "opportunities", "actions", "objectives", "keyResults", "outcomes", "approvals", "deals", "proposals",
  "outreachTemplates", "outreachMessages", "metricFacts", "jobState", "jobRuns", "policies", "toolCalls", "ledgerEvents",
  "sourceObservations", "sourceHealthSnapshots", "researchMissions", "researchBranches", "researchFindings", "researchSyntheses",
  "evidence", "claims", "claimRelations", "digitalTwins", "competitors", "marketSnapshots", "marketEvents", "marketMemoryRecords", "signals",
  "experiments", "experimentNodes", "measurementContracts", "learningRecords", "effectivenessPriors", "workspaces", "artifacts",
] as const);
export type GrowthKernelCollection = (typeof GROWTH_KERNEL_COLLECTIONS)[number];
export const APPEND_ONLY_GROWTH_COLLECTIONS = Object.freeze(["ledgerEvents", "sourceObservations", "evidence", "claimRelations", "marketSnapshots", "marketEvents", "marketMemoryRecords", "signals", "learningRecords", "jobRuns"] as const);
const APPEND_ONLY = new Set<string>(APPEND_ONLY_GROWTH_COLLECTIONS);
export const isAppendOnlyGrowthCollection = (collection: GrowthKernelCollection) => APPEND_ONLY.has(collection);

export const INTELLIGENCE_SCHEDULE_TYPES = Object.freeze(["SOURCE_HEALTH", "BUSINESS_RESCAN", "COMPETITOR_RESCAN", "KPI_REFRESH", "MARKET_SCAN", "DELTA_SCAN"] as const);
export type IntelligenceScheduleType = (typeof INTELLIGENCE_SCHEDULE_TYPES)[number];
export type IntelligenceCadence = "daily" | "weekly" | "monthly";
export function nextIntelligenceRun(cadence: IntelligenceCadence, fromIso: string) {
  const date = new Date(fromIso);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid schedule timestamp.");
  if (cadence === "daily") date.setUTCDate(date.getUTCDate() + 1);
  else if (cadence === "weekly") date.setUTCDate(date.getUTCDate() + 7);
  else if (cadence === "monthly") date.setUTCMonth(date.getUTCMonth() + 1);
  else throw new Error(`Unsupported cadence ${cadence}`);
  return date.toISOString();
}

export const GROWTH_KERNEL_PERSISTENCE_BOUNDARY = Object.freeze({
  productionAdapter: "Cloudflare D1 / Drizzle",
  browserKernel: "The synchronous RC36–RC40 store remains an in-process runtime cache; server persistence uses a D1 adapter.",
  appendOnly: [...APPEND_ONLY_GROWTH_COLLECTIONS],
  truth: ["Persistence never upgrades UNKNOWN/NOT_MEASURED values.", "Append-only observations reject non-idempotent rewrites.", "Hydration is tenant/business scoped when scope is supplied."],
});
export const GROWTH_ARTIFACT_STORAGE_BOUNDARY = "Artifact versions are append-only snapshots. Creating v2 never overwrites v1; storage is tenant/business scoped and does not itself authorize publication or execution.";
