import type {
  AuthorityQualification,
  AuthorityTarget,
  GrowthBlueprintAuthorityOpportunity,
} from "../../types.ts";

export const AUTHORITY_PLAN_ADAPTER_VERSION = "csi-authority-plan-adapter-v1" as const;

export type CanonicalAuthorityPlanRow = {
  id: string;
  authorityTargetId: string;
  authorityProspectId: string;
  opportunityType: string;
  publisherName: string;
  publisherUrl: string;
  contactChannel: string;
  contactValue: string;
  discoverySource: string;
  evidenceNote: string;
  qualification: AuthorityQualification;
  status: "candidate" | "qualified" | "rejected";
  risk: "review" | "low" | "blocked";
  outreachEligible: boolean;
  evidenceState: GrowthBlueprintAuthorityOpportunity["evidenceState"] | "not-measured";
  relevance: string;
  recommendedDestination: string;
  contentAngle: string;
  manualNextStep: string;
  boundary: string;
};

const QUALIFICATION_KEYS: Array<keyof AuthorityQualification> = [
  "audienceRelevant",
  "recentlyActive",
  "legitimateOwnership",
  "contactVerified",
  "manipulativeTermsRejected",
];

function text(value: unknown): string {
  return String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function parseQualification(value: string): AuthorityQualification {
  let parsed: Record<string, unknown> = {};
  try {
    const candidate = JSON.parse(value || "{}");
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) parsed = candidate;
  } catch {
    parsed = {};
  }
  return {
    audienceRelevant: parsed.audienceRelevant === true,
    recentlyActive: parsed.recentlyActive === true,
    legitimateOwnership: parsed.legitimateOwnership === true,
    contactVerified: parsed.contactVerified === true,
    manipulativeTermsRejected: parsed.manipulativeTermsRejected === true,
  };
}

export function authorityQualificationComplete(value: AuthorityQualification): boolean {
  return QUALIFICATION_KEYS.every((key) => value[key] === true);
}

function normalizeUrl(value: string): string {
  const raw = text(value);
  if (!raw) throw new TypeError("Authority target requires publisherUrl.");
  const parsed = new URL(raw);
  if (!/^https?:$/.test(parsed.protocol)) throw new TypeError(`Unsupported authority target URL protocol: ${parsed.protocol}`);
  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();
  if (parsed.pathname.length > 1) parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString();
}

function blueprintMatch(
  target: AuthorityTarget,
  opportunities: readonly GrowthBlueprintAuthorityOpportunity[],
): GrowthBlueprintAuthorityOpportunity | null {
  const targetUrl = normalizeUrl(target.publisherUrl);
  return opportunities.find((row) => {
    if (text(row.id) === `auth_target_${target.id}`) return true;
    try {
      return normalizeUrl(row.url) === targetUrl;
    } catch {
      return false;
    }
  }) || null;
}

function fallbackRelevance(target: AuthorityTarget): string {
  if (target.status === "qualified") return "Qualified by the existing authority workflow for manual value-led outreach.";
  if (target.status === "candidate") return "Candidate only; topical, audience, ownership and contact qualification must be completed before outreach.";
  return "Rejected by the existing authority workflow and not eligible for outreach.";
}

function fallbackNextStep(target: AuthorityTarget): string {
  if (target.status === "qualified") return "Prepare a value-led outreach draft; do not assume a backlink, citation, mention or placement.";
  if (target.status === "candidate") return "Complete every authority qualification check, then qualify or reject this target before outreach.";
  return "Do not contact this target unless it is re-researched and re-qualified through the authority workflow.";
}

export function adaptAuthorityTargets(
  input: {
    workspaceId: string;
    businessId: string;
    targets: readonly AuthorityTarget[];
    blueprintOpportunities?: readonly GrowthBlueprintAuthorityOpportunity[];
    defaultDestination?: string | null;
    includeRejected?: boolean;
  },
): CanonicalAuthorityPlanRow[] {
  const workspaceId = text(input.workspaceId);
  const businessId = text(input.businessId);
  if (!workspaceId || !businessId) throw new TypeError("Authority adapter requires workspaceId and businessId.");

  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const rows: CanonicalAuthorityPlanRow[] = [];

  for (const target of input.targets) {
    if (target.workspaceId !== workspaceId) throw new Error(`Authority target ${target.id} belongs to another workspace.`);
    if (target.businessId !== businessId) throw new Error(`Authority target ${target.id} belongs to another business.`);
    if (seenIds.has(target.id)) throw new TypeError(`Duplicate authority target id ${target.id}.`);
    seenIds.add(target.id);

    if (!["candidate", "qualified", "rejected"].includes(target.status)) {
      throw new TypeError(`Authority target ${target.id} has unsupported status ${target.status}.`);
    }
    if (!["review", "low", "blocked"].includes(target.risk)) {
      throw new TypeError(`Authority target ${target.id} has unsupported risk ${target.risk}.`);
    }
    if (target.status === "rejected" && !input.includeRejected) continue;

    const publisherName = text(target.publisherName);
    if (!publisherName) throw new TypeError(`Authority target ${target.id} requires publisherName.`);
    const publisherUrl = text(target.publisherUrl);
    const comparablePublisherUrl = normalizeUrl(publisherUrl);
    if (seenUrls.has(comparablePublisherUrl)) throw new TypeError(`Duplicate authority target URL ${publisherUrl}.`);
    seenUrls.add(comparablePublisherUrl);

    const qualification = parseQualification(target.qualificationJson);
    const complete = authorityQualificationComplete(qualification);
    if (target.status === "qualified" && (!complete || target.risk !== "low")) {
      throw new Error(`Authority target ${target.id} is marked qualified without complete low-risk qualification.`);
    }
    if (target.status === "rejected" && target.risk !== "blocked") {
      throw new Error(`Rejected authority target ${target.id} must be blocked.`);
    }

    const blueprint = blueprintMatch(target, input.blueprintOpportunities || []);
    const outreachEligible = target.status === "qualified" && target.risk === "low" && complete;
    rows.push({
      id: blueprint?.id || `auth_target_${target.id}`,
      authorityTargetId: target.id,
      authorityProspectId: target.authorityProspectId,
      opportunityType: text(target.opportunityType) || "authority",
      publisherName,
      publisherUrl,
      contactChannel: text(target.contactChannel),
      contactValue: text(target.contactValue),
      discoverySource: text(target.discoverySource) || "authority-workflow",
      evidenceNote: text(target.evidenceNote),
      qualification,
      status: target.status,
      risk: target.risk,
      outreachEligible,
      evidenceState: blueprint?.evidenceState || "not-measured",
      relevance: text(blueprint?.relevance) || fallbackRelevance(target),
      recommendedDestination: text(blueprint?.recommendedDestination) || text(input.defaultDestination) || "Select the most useful relevant destination after manual review.",
      contentAngle: text(blueprint?.contentAngle) || "Create or improve a genuinely useful resource that gives this publisher a non-manipulative editorial reason to reference the business.",
      manualNextStep: text(blueprint?.manualNextStep) || fallbackNextStep(target),
      boundary: "Authority qualification is not placement evidence. No backlink, citation or mention exists until a live placement is independently observed and verified.",
    });
  }

  if (!rows.length) throw new TypeError("Backlink plan requires at least one non-rejected authority target.");
  return rows;
}

export function assertAuthorityTargetEligibleForOutreach(
  target: AuthorityTarget,
  scope: { workspaceId: string; businessId: string },
): AuthorityQualification {
  if (target.workspaceId !== scope.workspaceId) throw new Error("Authority target belongs to another workspace.");
  if (target.businessId !== scope.businessId) throw new Error("Authority target belongs to another business.");
  const qualification = parseQualification(target.qualificationJson);
  if (target.status !== "qualified" || target.risk !== "low" || !authorityQualificationComplete(qualification)) {
    throw new Error("Authority target must be fully qualified and low-risk before backlink outreach generation.");
  }
  return qualification;
}
