import type { CanonicalEvidenceInput } from "./canonical-evidence";
import { stableEvidenceJson } from "./canonical-evidence";

export const AI_STRATEGY_POLICY_VERSION = "9.28";
export const AI_STRATEGY_PROMPT_VERSION = "strategist-evidence-lock-v1";

export type LockedActionContract = {
  id: string;
  opportunityId: string;
  compilerRunId: string;
  actionType: string;
  target: string;
  objective: string;
  reason: string;
  evidenceClaimIds: string[];
  expectedValue: Record<string, unknown>;
  confidence: number;
  risk: number;
  effort: number;
  dependencies: string[];
  reversible: boolean;
  rollback: Record<string, unknown>;
  approvalPolicy: string;
  executionConnector: string;
  implementation: Record<string, unknown>;
  cost: Record<string, unknown>;
  verificationPlan: Record<string, unknown>;
  measurementPlan: Record<string, unknown>;
  idempotencyKey: string;
  status: string;
};

export type LockedEvidenceItem = {
  id: string;
  field: string;
  value: unknown;
  provider: string;
  provenance: string;
  qualityState: string;
  confidence: number;
  observedAt: string;
  scope: Record<string, unknown>;
  sourceUrl: string;
  note: string;
};

export type EvidenceLockedStrategyPacket = {
  schemaVersion: "1.0";
  role: "strategist";
  policyVersion: "9.28";
  business: {
    id: string;
    name: string;
    category: string;
    city: string;
    country: string;
    primaryGoal: string;
  };
  opportunity: {
    id: string;
    ruleId: string;
    category: string;
    title: string;
    objective: string;
    problem: string;
    reason: string;
    priorityScore: number;
    expectedValue: Record<string, unknown>;
  };
  action: LockedActionContract;
  evidence: LockedEvidenceItem[];
  boundaries: string[];
};

export type StrategistImplementationStep = {
  order: number;
  title: string;
  instruction: string;
  basis: "evidence-backed" | "implementation-judgment";
  evidenceIds: string[];
  humanApprovalRequired: boolean;
};

export type StrategistDraftArtifact = {
  kind: "outline" | "copy" | "schema" | "checklist" | "code-plan" | "message-draft";
  title: string;
  content: string;
  draftOnly: true;
  evidenceIds: string[];
};

export type StrategistAugmentation = {
  schemaVersion: "1.0";
  role: "strategist";
  executiveExplanation: string;
  implementationSteps: StrategistImplementationStep[];
  draftArtifacts: StrategistDraftArtifact[];
  assumptions: Array<{ statement: string; verificationState: "unverified"; evidenceIds: string[] }>;
  questionsForHuman: string[];
  warnings: string[];
};

export type StrategyAugmentationRun = {
  schemaVersion: "1.0";
  runId: string;
  businessId: string;
  actionId: string;
  opportunityId: string;
  generatedAt: string;
  provider: string;
  model: string;
  role: "strategist";
  promptVersion: typeof AI_STRATEGY_PROMPT_VERSION;
  evidencePacketHash: string;
  actionContractHash: string;
  evidenceClaimIds: string[];
  augmentation: StrategistAugmentation;
  validation: {
    protectedActionFieldsUnchanged: true;
    evidenceReferencesLocked: true;
    executionAttempted: false;
    canonicalEvidenceMutated: false;
  };
  boundary: string;
};

const TOP_LEVEL_KEYS = new Set([
  "schemaVersion",
  "role",
  "executiveExplanation",
  "implementationSteps",
  "draftArtifacts",
  "assumptions",
  "questionsForHuman",
  "warnings",
]);

const PROTECTED_ACTION_KEYS = new Set([
  "actionId",
  "opportunityId",
  "compilerRunId",
  "actionType",
  "target",
  "objective",
  "reason",
  "evidenceClaimIds",
  "expectedValue",
  "confidence",
  "risk",
  "effort",
  "dependencies",
  "reversible",
  "rollback",
  "approvalPolicy",
  "executionConnector",
  "implementation",
  "cost",
  "verificationPlan",
  "measurementPlan",
  "idempotencyKey",
  "status",
]);

function parseJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
function text(value: unknown, limit = 20_000) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim().slice(0, limit);
}
function stringArray(value: unknown, limit = 40) {
  return Array.isArray(value) ? value.map((item) => text(item, 2_000)).filter(Boolean).slice(0, limit) : [];
}
function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function unique(values: string[]) { return [...new Set(values.filter(Boolean))]; }

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
export async function hashLockedObject(value: unknown) {
  return sha256(stableEvidenceJson(value));
}

export function lockedActionContractFromRow(row: {
  id: string; opportunityId: string; compilerRunId: string; actionType: string; target: string; objective: string; reason: string;
  evidenceClaimIdsJson: string; expectedValueJson: string; confidence: number; risk: number; effort: number; dependenciesJson: string;
  reversible: boolean; rollbackJson: string; approvalPolicy: string; executionConnector: string; implementationJson: string; costJson: string; verificationPlanJson: string; measurementPlanJson: string; idempotencyKey: string; status: string;
}): LockedActionContract {
  return {
    id: row.id,
    opportunityId: row.opportunityId,
    compilerRunId: row.compilerRunId,
    actionType: row.actionType,
    target: row.target,
    objective: row.objective,
    reason: row.reason,
    evidenceClaimIds: unique(parseJson<string[]>(row.evidenceClaimIdsJson, [])),
    expectedValue: parseJson<Record<string, unknown>>(row.expectedValueJson, {}),
    confidence: Number(row.confidence),
    risk: Number(row.risk),
    effort: Number(row.effort),
    dependencies: unique(parseJson<string[]>(row.dependenciesJson, [])),
    reversible: Boolean(row.reversible),
    rollback: parseJson<Record<string, unknown>>(row.rollbackJson, {}),
    approvalPolicy: row.approvalPolicy,
    executionConnector: row.executionConnector,
    implementation: parseJson<Record<string, unknown>>(row.implementationJson, {}),
    cost: parseJson<Record<string, unknown>>(row.costJson, {}),
    verificationPlan: parseJson<Record<string, unknown>>(row.verificationPlanJson, {}),
    measurementPlan: parseJson<Record<string, unknown>>(row.measurementPlanJson, {}),
    idempotencyKey: row.idempotencyKey,
    status: row.status,
  };
}

export function evidenceItemFromRow(row: {
  id: string; field: string; valueJson: string; valueText: string; provider: string; provenance: string; qualityState: string; confidence: number;
  observedAt: string; scopeJson: string; sourceUrl: string; note: string;
}): LockedEvidenceItem {
  return {
    id: row.id,
    field: row.field,
    value: parseJson<unknown>(row.valueJson, row.valueText),
    provider: row.provider,
    provenance: row.provenance,
    qualityState: row.qualityState,
    confidence: Number(row.confidence),
    observedAt: row.observedAt,
    scope: parseJson<Record<string, unknown>>(row.scopeJson, {}),
    sourceUrl: row.sourceUrl,
    note: row.note,
  };
}

export function buildEvidenceLockedStrategyPacket(input: {
  business: { id: string; name: string; category: string; city: string; country: string; primaryGoal: string };
  opportunity: { id: string; ruleId: string; category: string; title: string; objective: string; problem: string; reason: string; priorityScore: number; expectedValueJson: string };
  action: LockedActionContract;
  evidence: LockedEvidenceItem[];
}): EvidenceLockedStrategyPacket {
  const allowedIds = new Set(input.action.evidenceClaimIds);
  const evidence = input.evidence.filter((item) => allowedIds.has(item.id));
  if (evidence.length !== allowedIds.size) {
    const found = new Set(evidence.map((item) => item.id));
    const missing = input.action.evidenceClaimIds.filter((id) => !found.has(id));
    throw new Error(`Cannot build AI evidence lock: ${missing.length} action evidence claim(s) are unavailable.`);
  }
  return {
    schemaVersion: "1.0",
    role: "strategist",
    policyVersion: "9.28",
    business: { ...input.business },
    opportunity: {
      id: input.opportunity.id,
      ruleId: input.opportunity.ruleId,
      category: input.opportunity.category,
      title: input.opportunity.title,
      objective: input.opportunity.objective,
      problem: input.opportunity.problem,
      reason: input.opportunity.reason,
      priorityScore: Number(input.opportunity.priorityScore),
      expectedValue: parseJson<Record<string, unknown>>(input.opportunity.expectedValueJson, {}),
    },
    action: structuredClone(input.action),
    evidence,
    boundaries: [
      "The deterministic opportunity trigger and GrowthAction contract are immutable in this AI run.",
      "Use only evidence IDs present in this packet. Do not invent rankings, traffic, business facts, economics, credentials, URLs or measurements.",
      "Implementation judgement must be labelled as implementation-judgment; it is not evidence.",
      "Draft artifacts are proposals only. No connector execution, publishing, deployment, outreach or canonical evidence mutation is allowed.",
      "The stored verificationPlan remains authoritative. AI may explain it but may not replace it.",
    ],
  };
}

function assertNoProtectedKeys(value: unknown, path = "output") {
  if (Array.isArray(value)) {
    value.forEach((child, index) => assertNoProtectedKeys(child, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (PROTECTED_ACTION_KEYS.has(key)) throw new Error(`AI strategist output attempted to set protected GrowthAction field '${key}' at ${path}.`);
    assertNoProtectedKeys(child, `${path}.${key}`);
  }
}

function assertEvidenceSubset(ids: string[], allowed: Set<string>, label: string) {
  const invalid = ids.filter((id) => !allowed.has(id));
  if (invalid.length) throw new Error(`${label} cited evidence outside the locked packet: ${invalid.join(", ")}.`);
}

export function parseStrategistAugmentation(raw: string, allowedEvidenceIds: string[]): StrategistAugmentation {
  const normalized = text(raw, 200_000).replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = normalized.indexOf("{");
  const end = normalized.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI strategist returned no readable JSON object.");
  let parsed: unknown;
  try { parsed = JSON.parse(normalized.slice(start, end + 1)); } catch { throw new Error("AI strategist returned unreadable JSON."); }
  const object = record(parsed);
  const extra = Object.keys(object).filter((key) => !TOP_LEVEL_KEYS.has(key));
  if (extra.length) throw new Error(`AI strategist returned unsupported top-level field(s): ${extra.join(", ")}.`);
  assertNoProtectedKeys(object);
  if (object.schemaVersion !== "1.0" || object.role !== "strategist") throw new Error("AI strategist response has the wrong schemaVersion or role.");
  const allowed = new Set(allowedEvidenceIds);
  const executiveExplanation = text(object.executiveExplanation, 8_000);
  if (!executiveExplanation) throw new Error("AI strategist response is missing executiveExplanation.");

  const steps = Array.isArray(object.implementationSteps) ? object.implementationSteps.slice(0, 12).map((rawStep, index) => {
    const step = record(rawStep);
    const basis = step.basis === "evidence-backed" ? "evidence-backed" : step.basis === "implementation-judgment" ? "implementation-judgment" : null;
    if (!basis) throw new Error(`AI strategist implementation step ${index + 1} has an invalid basis.`);
    const evidenceIds = unique(stringArray(step.evidenceIds, 50));
    assertEvidenceSubset(evidenceIds, allowed, `Implementation step ${index + 1}`);
    if (basis === "evidence-backed" && !evidenceIds.length) throw new Error(`Evidence-backed implementation step ${index + 1} has no evidence IDs.`);
    const title = text(step.title, 500);
    const instruction = text(step.instruction, 6_000);
    if (!title || !instruction) throw new Error(`AI strategist implementation step ${index + 1} is incomplete.`);
    return {
      order: Number.isInteger(Number(step.order)) ? Number(step.order) : index + 1,
      title,
      instruction,
      basis,
      evidenceIds,
      humanApprovalRequired: step.humanApprovalRequired !== false,
    } satisfies StrategistImplementationStep;
  }) : [];
  if (!steps.length) throw new Error("AI strategist response contains no implementation steps.");

  const draftArtifacts = Array.isArray(object.draftArtifacts) ? object.draftArtifacts.slice(0, 8).map((rawArtifact, index) => {
    const artifact = record(rawArtifact);
    const kind = ["outline", "copy", "schema", "checklist", "code-plan", "message-draft"].includes(String(artifact.kind))
      ? artifact.kind as StrategistDraftArtifact["kind"] : null;
    if (!kind) throw new Error(`AI strategist draft artifact ${index + 1} has an unsupported kind.`);
    if (artifact.draftOnly !== true) throw new Error(`AI strategist draft artifact ${index + 1} must be explicitly draftOnly.`);
    const evidenceIds = unique(stringArray(artifact.evidenceIds, 50));
    assertEvidenceSubset(evidenceIds, allowed, `Draft artifact ${index + 1}`);
    const title = text(artifact.title, 500);
    const content = text(artifact.content, 20_000);
    if (!title || !content) throw new Error(`AI strategist draft artifact ${index + 1} is incomplete.`);
    return { kind, title, content, draftOnly: true as const, evidenceIds };
  }) : [];

  const assumptions = Array.isArray(object.assumptions) ? object.assumptions.slice(0, 20).map((rawAssumption, index) => {
    const assumption = record(rawAssumption);
    if (assumption.verificationState !== "unverified") throw new Error(`AI strategist assumption ${index + 1} must remain unverified.`);
    const evidenceIds = unique(stringArray(assumption.evidenceIds, 50));
    assertEvidenceSubset(evidenceIds, allowed, `Assumption ${index + 1}`);
    const statement = text(assumption.statement, 2_000);
    if (!statement) throw new Error(`AI strategist assumption ${index + 1} is empty.`);
    return { statement, verificationState: "unverified" as const, evidenceIds };
  }) : [];

  return {
    schemaVersion: "1.0",
    role: "strategist",
    executiveExplanation,
    implementationSteps: steps,
    draftArtifacts,
    assumptions,
    questionsForHuman: stringArray(object.questionsForHuman, 20),
    warnings: stringArray(object.warnings, 20),
  };
}

export function strategistSystemPrompt() {
  return [
    "ROLE: Growth OS Strategist. You may augment a deterministic action, but you cannot change why it exists.",
    "PERMISSIONS: read the locked evidence packet; create implementation explanations and draft-only artifacts; never execute connectors.",
    "PROHIBITED: do not alter action type, target, objective, reason, evidence set, confidence, risk, effort, dependencies, reversibility, rollback, approval policy, connector, verification plan, idempotency key or status.",
    "EVIDENCE: cite only exact evidence IDs from the packet. Never create or imply a new measured fact. Implementation judgement must be labelled implementation-judgment.",
    "ECONOMICS: never convert general headroom/scenarios into action-specific revenue unless the locked action already contains a quantified causal model.",
    "OUTPUT: JSON only, no markdown fences, matching the requested augmentation schema.",
  ].join("\n");
}

export function strategistUserPrompt(packet: EvidenceLockedStrategyPacket) {
  return [
    "Augment this evidence-locked GrowthAction with a practical implementation plan.",
    "LOCKED PACKET:",
    JSON.stringify(packet),
    "OUTPUT JSON SHAPE:",
    JSON.stringify({
      schemaVersion: "1.0",
      role: "strategist",
      executiveExplanation: "string",
      implementationSteps: [{ order: 1, title: "string", instruction: "string", basis: "evidence-backed|implementation-judgment", evidenceIds: ["locked-claim-id"], humanApprovalRequired: true }],
      draftArtifacts: [{ kind: "outline|copy|schema|checklist|code-plan|message-draft", title: "string", content: "string", draftOnly: true, evidenceIds: ["locked-claim-id"] }],
      assumptions: [{ statement: "string", verificationState: "unverified", evidenceIds: [] }],
      questionsForHuman: ["string"],
      warnings: ["string"],
    }),
    "Return no protected GrowthAction fields. Do not include a revised action object.",
  ].join("\n\n");
}

export async function buildStrategyAugmentationRun(input: {
  businessId: string;
  action: LockedActionContract;
  opportunityId: string;
  packet: EvidenceLockedStrategyPacket;
  provider: string;
  model: string;
  rawOutput: string;
  generatedAt?: string;
}): Promise<StrategyAugmentationRun> {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const actionContractHash = await hashLockedObject(input.action);
  const evidencePacketHash = await hashLockedObject(input.packet);
  const augmentation = parseStrategistAugmentation(input.rawOutput, input.action.evidenceClaimIds);
  const routeHash = await sha256(`${input.provider}:${input.model}`);
  const runId = `ai:strategist:${input.action.id}:${evidencePacketHash.slice(0, 16)}:${actionContractHash.slice(0, 16)}:${routeHash.slice(0, 12)}`;
  return {
    schemaVersion: "1.0",
    runId,
    businessId: input.businessId,
    actionId: input.action.id,
    opportunityId: input.opportunityId,
    generatedAt,
    provider: input.provider,
    model: input.model,
    role: "strategist",
    promptVersion: AI_STRATEGY_PROMPT_VERSION,
    evidencePacketHash,
    actionContractHash,
    evidenceClaimIds: [...input.action.evidenceClaimIds],
    augmentation,
    validation: {
      protectedActionFieldsUnchanged: true,
      evidenceReferencesLocked: true,
      executionAttempted: false,
      canonicalEvidenceMutated: false,
    },
    boundary: "AI Strategist v9.28 augments implementation only. The deterministic GrowthAction and its evidence/verification/policy contract remain immutable; all generated content is ai-inference/draft until separately approved and verified.",
  };
}

export function strategyAugmentationClaims(run: StrategyAugmentationRun): CanonicalEvidenceInput[] {
  return [
    {
      field: "ai.strategy.augmentation",
      value: {
        actionId: run.actionId,
        opportunityId: run.opportunityId,
        provider: run.provider,
        model: run.model,
        role: run.role,
        promptVersion: run.promptVersion,
        evidencePacketHash: run.evidencePacketHash,
        actionContractHash: run.actionContractHash,
        augmentation: run.augmentation,
        validation: run.validation,
        boundary: run.boundary,
      },
      provenance: "ai-inference",
      qualityState: "suggested",
      provider: `ai-strategist:${run.provider}`,
      observedAt: run.generatedAt,
      evidenceIds: run.evidenceClaimIds,
      scope: { runId: run.runId, actionId: run.actionId, opportunityId: run.opportunityId },
      confidenceComponents: { coverage: 1, agreement: 1, entityMatch: 1, recency: 1 },
      note: run.boundary,
    },
    {
      field: "ai.strategy.run",
      value: {
        actionId: run.actionId,
        opportunityId: run.opportunityId,
        provider: run.provider,
        model: run.model,
        role: run.role,
        promptVersion: run.promptVersion,
        evidencePacketHash: run.evidencePacketHash,
        actionContractHash: run.actionContractHash,
        validation: run.validation,
        boundary: run.boundary,
      },
      provenance: "ai-inference",
      qualityState: "suggested",
      provider: `ai-strategist:${run.provider}`,
      observedAt: run.generatedAt,
      evidenceIds: run.evidenceClaimIds,
      scope: { runId: run.runId, actionId: run.actionId, opportunityId: run.opportunityId },
      note: run.boundary,
    },
  ];
}
