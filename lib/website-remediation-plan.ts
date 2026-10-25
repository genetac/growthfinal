import type { WebsiteReadinessAssessment, WebsiteReadinessItem, WebsiteReadinessItemId } from "./website-readiness-framework";

export const WEBSITE_REMEDIATION_PLAN_VERSION = "csi11-website-remediation-v1" as const;

export type WebsiteRemediationTaskState = "measure-first" | "ready-to-prepare" | "manual-verification";

export type WebsiteRemediationTask = {
  id: string;
  readinessItemId: WebsiteReadinessItemId;
  label: string;
  state: WebsiteRemediationTaskState;
  priority: number;
  service: string;
  currentState: WebsiteReadinessItem["state"];
  evidenceClaimIds: string[];
  evidenceFields: string[];
  observed: string;
  gap: string;
  deliverable: string;
  requiredInputs: string[];
  humanApprovalRequired: boolean;
  aiMayPrepare: boolean;
  verification: string[];
  precisionProviders: string[];
  generationInstruction: string;
};

export type WebsiteRemediationPlan = {
  schemaVersion: 1;
  version: typeof WEBSITE_REMEDIATION_PLAN_VERSION;
  businessId: string;
  businessName: string;
  website: string;
  evidenceHash: string;
  readinessScore: number | null;
  tasks: WebsiteRemediationTask[];
  readyToPrepareCount: number;
  measureFirstCount: number;
  manualVerificationCount: number;
  boundary: string;
};

const statePriority: Record<WebsiteReadinessItem["state"], number> = {
  fail: 100,
  "manual-required": 90,
  partial: 80,
  "not-measured": 60,
  pass: 0,
  "not-applicable": 0,
};

function taskState(item: WebsiteReadinessItem): WebsiteRemediationTaskState {
  if (item.state === "not-measured") return "measure-first";
  if (item.state === "manual-required") return "manual-verification";
  return "ready-to-prepare";
}

function generationInstruction(item: WebsiteReadinessItem, businessName: string, website: string) {
  const evidence = item.evidenceClaimIds.length
    ? `Use only these canonical Claim IDs as factual support: ${item.evidenceClaimIds.join(", ")}.`
    : "No canonical Claim IDs currently support this item; do not invent factual claims.";
  const exactWebsite = website ? `Canonical website: ${website}.` : "Canonical website is not yet confirmed.";
  const legal = ["privacy-policy", "terms-page", "cookie-consent"].includes(item.id)
    ? "This is not legal advice or a final compliance determination. Produce a business-specific draft/specification with unresolved legal inputs clearly marked for human review."
    : "Do not promise rankings, traffic, revenue, conversions or compliance outcomes.";
  const measurement = item.state === "not-measured"
    ? "MEASURE FIRST: do not generate a final remediation from missing evidence. Execute the listed verification steps and recompile readiness before preparing the implementation."
    : `Prepare only the requested deliverable: ${item.generation.deliverable}`;
  return [
    `Business: ${businessName}.`,
    exactWebsite,
    `Observed state: ${item.state}. ${item.observed}`,
    `Gap: ${item.gap}`,
    evidence,
    measurement,
    legal,
    `Verification after implementation: ${item.preferredVerification.join("; ")}.`,
  ].join("\n");
}

export function compileWebsiteRemediationPlan(input: {
  assessment: WebsiteReadinessAssessment;
  businessName: string;
  website?: string | null;
  selectedItemIds?: WebsiteReadinessItemId[];
}): WebsiteRemediationPlan {
  const selected = input.selectedItemIds?.length ? new Set(input.selectedItemIds) : null;
  const tasks = input.assessment.items
    .filter((item) => !["pass", "not-applicable"].includes(item.state))
    .filter((item) => !selected || selected.has(item.id))
    .map((item): WebsiteRemediationTask => ({
      id: `website-remediation:${input.assessment.businessId}:${item.id}`,
      readinessItemId: item.id,
      label: item.label,
      state: taskState(item),
      priority: Math.max(0, Math.min(100, statePriority[item.state] + Math.round(item.weight / 2))),
      service: item.service,
      currentState: item.state,
      evidenceClaimIds: [...item.evidenceClaimIds],
      evidenceFields: [...item.evidenceFields],
      observed: item.observed,
      gap: item.gap,
      deliverable: item.generation.deliverable,
      requiredInputs: [...item.generation.requiredInputs],
      humanApprovalRequired: item.generation.requiresHumanApproval,
      aiMayPrepare: item.generation.canGenerate && item.state !== "not-measured",
      verification: [...item.preferredVerification],
      precisionProviders: [...item.precisionProviders],
      generationInstruction: generationInstruction(item, input.businessName, String(input.website || "")),
    }))
    .sort((a, b) => b.priority - a.priority || a.label.localeCompare(b.label));

  return {
    schemaVersion: 1,
    version: WEBSITE_REMEDIATION_PLAN_VERSION,
    businessId: input.assessment.businessId,
    businessName: input.businessName,
    website: String(input.website || ""),
    evidenceHash: input.assessment.evidenceHash,
    readinessScore: input.assessment.readinessScore,
    tasks,
    readyToPrepareCount: tasks.filter((row) => row.state === "ready-to-prepare").length,
    measureFirstCount: tasks.filter((row) => row.state === "measure-first").length,
    manualVerificationCount: tasks.filter((row) => row.state === "manual-verification").length,
    boundary: "Website remediation is compiled from canonical readiness evidence. NOT_MEASURED creates a research/verification task, not a guessed defect. AI may prepare drafts/implementation instructions only for evidenced gaps, and external/legal changes remain approval-gated.",
  };
}
