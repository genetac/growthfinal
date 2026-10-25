import type {
  DynamicProgramExecutionPlan,
  GrowthProgramBundle,
  ProgramCanonicalGrowthActionSnapshot,
  ProgramGrowthActionBinding,
  ProgramGrowthActionBridge,
  ProgramOpportunityBridge,
} from "./types";

function stableActionJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableActionJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().filter((key) => object[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableActionJson(object[key])}`).join(",")}}`;
}

async function hashLockedObject(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableActionJson(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const APPROVED_AUTHORITIES = new Set(["contractual", "client-approved", "operator-approved"]);
const EXECUTABLE_WINDOWS = new Set(["now"]);

function unique(values: string[]) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function summary(bindings: ProgramGrowthActionBinding[]): ProgramGrowthActionBridge["summary"] {
  const output = { eligible: 0, scheduled: 0, blocked: 0, stale: 0, invalid: 0 };
  for (const binding of bindings) output[binding.state] += 1;
  return output;
}

function actionMatchesBinding(action: ProgramCanonicalGrowthActionSnapshot, input: {
  compilerRunId: string | null;
  opportunityId: string;
  actionType: string;
  evidenceClaimIds: string[];
}) {
  const reasons: string[] = [];
  if (!input.compilerRunId || action.compilerRunId !== input.compilerRunId) {
    reasons.push("Canonical GrowthAction belongs to a different Strategy Compiler run.");
  }
  if (action.opportunityId !== input.opportunityId) reasons.push("Canonical GrowthAction opportunity identity does not match the Program binding.");
  if (action.actionType !== input.actionType) reasons.push("Canonical GrowthAction type does not match the Program binding.");
  const actionEvidence = new Set(action.evidenceClaimIds);
  const missingEvidence = unique(input.evidenceClaimIds).filter((claimId) => !actionEvidence.has(claimId));
  if (missingEvidence.length) reasons.push(`Canonical GrowthAction is missing ${missingEvidence.length} evidence claim(s) required by the Program binding.`);
  if (!action.evidenceClaimIds.length) reasons.push("Canonical GrowthAction has no evidence claims and cannot cross the Program execution boundary.");
  return reasons;
}

export async function compileProgramGrowthActionBridge(input: {
  bundle: GrowthProgramBundle;
  opportunityBridge: ProgramOpportunityBridge;
  executionPlan: DynamicProgramExecutionPlan;
  canonicalActions: ProgramCanonicalGrowthActionSnapshot[];
  now?: string;
}): Promise<ProgramGrowthActionBridge> {
  const generatedAt = input.now || new Date().toISOString();
  const parsedNow = Date.parse(generatedAt);
  if (!Number.isFinite(parsedNow)) throw new Error(`Invalid Program → GrowthAction bridge timestamp: ${generatedAt}`);
  if (input.bundle.program.id !== input.opportunityBridge.programId || input.bundle.program.id !== input.executionPlan.programId) {
    throw new Error("Program → GrowthAction bridge received mixed Program identities.");
  }
  if (input.bundle.program.businessId !== input.opportunityBridge.businessId || input.bundle.program.businessId !== input.executionPlan.businessId) {
    throw new Error("Program → GrowthAction bridge received mixed business identities.");
  }

  const sourceById = new Map(input.bundle.sources.map((source) => [source.id, source]));
  const commitmentById = new Map(input.bundle.commitments.map((commitment) => [commitment.id, commitment]));
  const executionItemById = new Map(input.executionPlan.windows.flatMap((window) => window.items).map((item) => [item.commitmentId, item]));
  const actionByOpportunityId = new Map(input.canonicalActions.map((action) => [action.opportunityId, action]));
  const bindings: ProgramGrowthActionBinding[] = [];

  for (const binding of input.opportunityBridge.bindings) {
    const commitment = commitmentById.get(binding.commitmentId);
    const executionItem = executionItemById.get(binding.commitmentId);
    const action = actionByOpportunityId.get(binding.opportunityId) || null;
    const reasons: string[] = [];
    let state: ProgramGrowthActionBinding["state"] = "invalid";

    if (input.bundle.program.status !== "active") reasons.push(`Growth Program status is ${input.bundle.program.status}; only an active Program may compile work into Policy.`);
    if (!commitment) reasons.push("Program commitment referenced by the opportunity binding no longer exists.");
    const source = commitment ? sourceById.get(commitment.sourceId) : null;
    if (!source || !APPROVED_AUTHORITIES.has(source.authority) || commitment?.kind === "recommended") {
      reasons.push("Program commitment is not backed by contractual/client/operator-approved scope.");
    }
    if (!executionItem) reasons.push("Dynamic Execution Window item is missing for the Program commitment.");
    if (!action) reasons.push("No canonical GrowthAction exists for the bound canonical Growth Opportunity.");

    if (input.opportunityBridge.freshness !== "fresh") {
      state = "stale";
      reasons.push("Canonical Growth Opportunity source is not fresh; no Program-bound action may enter Policy.");
    } else if (!reasons.length && action && executionItem && commitment) {
      reasons.push(...actionMatchesBinding(action, {
        compilerRunId: input.opportunityBridge.compilerRunId,
        opportunityId: binding.opportunityId,
        actionType: binding.actionType,
        evidenceClaimIds: binding.evidenceClaimIds,
      }));
      if (action.status !== "ready" || binding.actionStatus !== "ready") {
        reasons.push("Canonical GrowthAction or bound opportunity is not in ready state.");
      }
      if (reasons.length) {
        state = "invalid";
      } else if (executionItem.readiness !== "ready") {
        state = "blocked";
        reasons.push(`Program commitment readiness is ${executionItem.readiness}; active blockers/dependencies remain authoritative.`);
      } else if (!EXECUTABLE_WINDOWS.has(executionItem.window)) {
        state = "scheduled";
        reasons.push(`Program commitment is currently planned for ${executionItem.window}; only the current 'now' window may cross into Policy.`);
      } else {
        state = "eligible";
        reasons.push("Approved Program scope, fresh canonical opportunity evidence, current execution readiness and exact canonical GrowthAction all match.");
      }
    }

    const actionContractHash = action ? await hashLockedObject(action) : "";
    const bindingHash = await hashLockedObject({
      programId: input.bundle.program.id,
      commitmentId: binding.commitmentId,
      opportunityId: binding.opportunityId,
      compilerRunId: input.opportunityBridge.compilerRunId,
      actionId: action?.id || "",
      actionContractHash,
      executionWindow: executionItem?.window || "blocked",
      readiness: executionItem?.readiness || "state-blocked",
      evidenceClaimIds: unique(binding.evidenceClaimIds),
    });

    bindings.push({
      commitmentId: binding.commitmentId,
      commitmentTitle: binding.commitmentTitle,
      opportunityId: binding.opportunityId,
      opportunityTitle: binding.opportunityTitle,
      compilerRunId: input.opportunityBridge.compilerRunId || "",
      actionId: action?.id || "",
      actionType: binding.actionType,
      actionContractHash,
      bindingHash,
      executionWindow: executionItem?.window || "blocked",
      readiness: executionItem?.readiness || "state-blocked",
      planningPriorityScore: Number(executionItem?.planningPriorityScore || 0),
      alignmentScore: Number(binding.alignmentScore || 0),
      opportunityPriorityScore: Number(binding.opportunityPriorityScore || 0),
      evidenceClaimIds: unique(binding.evidenceClaimIds),
      state,
      reasons,
      actionSnapshot: action,
    });
  }

  bindings.sort((a, b) => {
    const stateRank = (state: ProgramGrowthActionBinding["state"]) => state === "eligible" ? 5 : state === "scheduled" ? 4 : state === "blocked" ? 3 : state === "stale" ? 2 : 1;
    return stateRank(b.state) - stateRank(a.state)
      || b.planningPriorityScore - a.planningPriorityScore
      || b.opportunityPriorityScore - a.opportunityPriorityScore
      || b.alignmentScore - a.alignmentScore
      || a.commitmentId.localeCompare(b.commitmentId);
  });

  const current = bindings.find((binding) => binding.state === "eligible") || null;
  return {
    schemaVersion: 1,
    programId: input.bundle.program.id,
    businessId: input.bundle.program.businessId,
    compilerRunId: input.opportunityBridge.compilerRunId,
    generatedAt,
    freshness: input.opportunityBridge.freshness,
    bindings,
    current,
    summary: summary(bindings),
    rules: {
      approvedProgramScopeRequired: true,
      freshCanonicalOpportunityRequired: true,
      currentExecutionWindowRequired: true,
      exactCanonicalActionImmutable: true,
      exactActionHashRequired: true,
      evidenceBindingRequired: true,
      explicitCompilationReceiptRequiredBeforePolicy: true,
      aiCannotCompileGrowthAction: true,
      directExecutionForbidden: true,
    },
    boundary: "Phase 6 does not generate a second action. It allows only an exact already-canonical GrowthAction to cross from approved Growth Program scope into the existing Policy → Approval → Workflow chain when the bound opportunity is fresh, the commitment is currently ready, evidence identities match, and an explicit immutable compilation receipt is recorded. AI cannot perform this compilation and no external mutation occurs here.",
  };
}

export function assertProgramGrowthActionBridgeSafety(bridge: ProgramGrowthActionBridge) {
  if (!bridge.rules.approvedProgramScopeRequired || !bridge.rules.exactCanonicalActionImmutable || !bridge.rules.explicitCompilationReceiptRequiredBeforePolicy || !bridge.rules.aiCannotCompileGrowthAction || !bridge.rules.directExecutionForbidden) {
    throw new Error("Program → GrowthAction bridge safety contract is not intact.");
  }
  for (const binding of bridge.bindings) {
    if (binding.state === "eligible") {
      if (!binding.actionSnapshot || !binding.actionContractHash || !binding.bindingHash) throw new Error("Eligible Program → GrowthAction binding is not cryptographically locked.");
      if (binding.executionWindow !== "now" || binding.readiness !== "ready") throw new Error("Eligible Program → GrowthAction binding is not in the current ready execution window.");
      if (binding.actionSnapshot.id !== binding.actionId || binding.actionSnapshot.opportunityId !== binding.opportunityId || binding.actionSnapshot.actionType !== binding.actionType) throw new Error("Eligible Program → GrowthAction binding does not reference one exact canonical action.");
    }
  }
  return true;
}
