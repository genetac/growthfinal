export const AGENCY_ATTENTION_ENGINE_VERSION = "9.58" as const;

export const AGENCY_ATTENTION_KINDS = [
  "workflow-failed",
  "verification-failed",
  "monitoring-critical",
  "proposal-accepted",
  "order-intake",
  "prospect-follow-up",
  "approval-required",
  "client-blocked",
  "ready-to-queue",
  "new-high-value-prospect",
] as const;

export type AgencyAttentionKind = (typeof AGENCY_ATTENTION_KINDS)[number];
export type AgencyAttentionSeverity = "critical" | "high" | "medium" | "low";
export type AgencyAttentionPermission = "read" | "operate" | "approve";

export type AgencyAttentionItem = {
  key: string;
  kind: AgencyAttentionKind;
  severity: AgencyAttentionSeverity;
  priority: number;
  sourceType: "business" | "prospect" | "proposal" | "workflow" | "verification" | "monitoring" | "order";
  sourceId: string;
  businessId: string;
  businessName: string;
  prospectId: string;
  orderRequestId: string;
  title: string;
  reason: string;
  suggestedAction: string;
  requiredPermission: AgencyAttentionPermission;
  dueAt: string | null;
  overdue: boolean;
  sourceUpdatedAt: string;
  target: "business" | "prospect-queue" | "order-center";
  snoozedUntil: string | null;
  snoozeNote: string;
};

const BASE_PRIORITY: Record<AgencyAttentionKind, number> = {
  "workflow-failed": 100,
  "verification-failed": 98,
  "monitoring-critical": 94,
  "proposal-accepted": 92,
  "order-intake": 88,
  "prospect-follow-up": 84,
  "approval-required": 82,
  "client-blocked": 78,
  "ready-to-queue": 72,
  "new-high-value-prospect": 66,
};

const SEVERITY: Record<AgencyAttentionKind, AgencyAttentionSeverity> = {
  "workflow-failed": "critical",
  "verification-failed": "critical",
  "monitoring-critical": "critical",
  "proposal-accepted": "high",
  "order-intake": "high",
  "prospect-follow-up": "high",
  "approval-required": "high",
  "client-blocked": "medium",
  "ready-to-queue": "medium",
  "new-high-value-prospect": "medium",
};

const cleanIsoMs = (value: string | null | undefined) => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

export function agencyAttentionKey(
  kind: AgencyAttentionKind,
  sourceType: AgencyAttentionItem["sourceType"],
  sourceId: string,
) {
  return `${AGENCY_ATTENTION_ENGINE_VERSION}:${kind}:${sourceType}:${String(sourceId || "unknown")}`;
}

export function agencyAttentionPriority(input: {
  kind: AgencyAttentionKind;
  dueAt?: string | null;
  nowIso?: string;
  opportunityScore?: number | null;
}) {
  const base = BASE_PRIORITY[input.kind];
  const nowMs = cleanIsoMs(input.nowIso || new Date().toISOString()) || Date.now();
  const dueMs = cleanIsoMs(input.dueAt);
  let score = base;
  if (dueMs !== null && dueMs <= nowMs) {
    const overdueDays = Math.max(0, (nowMs - dueMs) / 86_400_000);
    score += Math.min(8, Math.floor(overdueDays));
  }
  if (input.kind === "new-high-value-prospect" && Number.isFinite(input.opportunityScore)) {
    score += Math.min(8, Math.max(0, Math.floor(((input.opportunityScore || 0) - 70) / 4)));
  }
  return Math.min(110, score);
}

export function agencyAttentionSeverity(kind: AgencyAttentionKind) {
  return SEVERITY[kind];
}

export function isAgencyAttentionDue(dueAt: string | null | undefined, nowIso: string) {
  const dueMs = cleanIsoMs(dueAt);
  const nowMs = cleanIsoMs(nowIso);
  return dueMs !== null && nowMs !== null ? dueMs <= nowMs : false;
}

export function isAgencyAttentionSnoozed(
  snoozedUntil: string | null | undefined,
  nowIso: string,
) {
  const until = cleanIsoMs(snoozedUntil);
  const nowMs = cleanIsoMs(nowIso);
  return until !== null && nowMs !== null ? until > nowMs : false;
}

export function compareAgencyAttentionItems(
  left: Pick<AgencyAttentionItem, "priority" | "dueAt" | "sourceUpdatedAt" | "businessName" | "title">,
  right: Pick<AgencyAttentionItem, "priority" | "dueAt" | "sourceUpdatedAt" | "businessName" | "title">,
) {
  const priority = right.priority - left.priority;
  if (priority) return priority;
  const leftDue = cleanIsoMs(left.dueAt) ?? Number.POSITIVE_INFINITY;
  const rightDue = cleanIsoMs(right.dueAt) ?? Number.POSITIVE_INFINITY;
  if (leftDue !== rightDue) return leftDue - rightDue;
  const leftUpdated = cleanIsoMs(left.sourceUpdatedAt) ?? 0;
  const rightUpdated = cleanIsoMs(right.sourceUpdatedAt) ?? 0;
  if (leftUpdated !== rightUpdated) return rightUpdated - leftUpdated;
  return `${left.businessName}:${left.title}`.localeCompare(`${right.businessName}:${right.title}`);
}
