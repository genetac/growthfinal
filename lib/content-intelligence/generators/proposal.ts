import type { ClaimGroundingContext, CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const PROPOSAL_GENERATOR_VERSION = "csi-proposal-v1" as const;

export type ProposalServiceLine = {
  id: string;
  name: string;
  description?: string;
  currency: string;
  priceType: "fixed" | "from" | "custom";
  amount: number | null;
  billingCadence: "one-time" | "monthly";
  deliverables?: string[];
};

export type ProposalOpportunityLine = {
  opportunityId: string;
  actionId: string;
  title: string;
  reason: string;
  evidenceIds: string[];
  canonicalClaimIds: string[];
};

export type ProposalScenario = {
  id: string;
  label: string;
  currency: string;
  low: number | null;
  high: number | null;
  assumptions: string[];
  evidenceIds?: string[];
  canonicalClaimIds?: string[];
};

export type BuildProposalInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  proposalSnapshotId: string;
  proposalSnapshotHash: string;
  title: string;
  clientName?: string | null;
  language: string;
  audience: string;
  requestedBy: string;
  serviceLines: ProposalServiceLine[];
  opportunityLines: ProposalOpportunityLine[];
  scenarios?: ProposalScenario[];
  terms: string;
  validUntil: string;
  groundingContext: ClaimGroundingContext;
  voiceProfileId?: string | null;
  now?: () => string;
  idFactory?: () => string;
};

export type ProposalDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

const clean = (v: unknown) => String(v ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (values: readonly string[]) => [...new Set(values.map(clean).filter(Boolean))];
const locale = (language: string): "lt" | "en" => clean(language).toLowerCase().startsWith("lt") ? "lt" : "en";
const money = (value: number, currency: string) => `${Number(value).toFixed(2)} ${currency}`;

function priceText(line: ProposalServiceLine): string {
  if (line.priceType === "custom" || line.amount == null) return `${line.name}: custom pricing`;
  return `${line.name}: ${line.priceType === "from" ? "from " : ""}${money(line.amount, line.currency)} ${line.billingCadence === "monthly" ? "/ month" : "one-time"}`;
}

export function buildProposalDefinition(input: BuildProposalInput): ProposalDefinition {
  const businessName = clean(input.businessName);
  if (!businessName) throw new TypeError("Proposal requires businessName.");
  if (!clean(input.proposalSnapshotId) || !clean(input.proposalSnapshotHash)) throw new TypeError("Proposal requires immutable proposal snapshot id/hash.");
  if (input.groundingContext.workspaceId !== input.workspaceId || input.groundingContext.businessId !== input.businessId) {
    throw new Error("Proposal grounding context belongs to another tenant/business.");
  }
  if (!input.serviceLines.length) throw new TypeError("Proposal requires at least one explicit service line.");
  if (!input.opportunityLines.length) throw new TypeError("Proposal requires at least one evidence-backed opportunity line.");

  const currencies = unique(input.serviceLines.map((line) => line.currency.toUpperCase()));
  if (currencies.length !== 1) throw new Error("One proposal cannot mix service currencies.");
  for (const scenario of input.scenarios || []) {
    if ((scenario.low != null || scenario.high != null) && !scenario.assumptions.length) {
      throw new Error(`Proposal scenario ${scenario.id} has a numeric range but no explicit assumptions.`);
    }
    if (scenario.low != null && scenario.high != null && scenario.high < scenario.low) {
      throw new Error(`Proposal scenario ${scenario.id} high value is below low value.`);
    }
  }

  const l = locale(input.language);
  const segments: CommercialSourceSegment[] = [
    {
      id: "opening", role: "opening",
      text: l === "lt"
        ? `${businessName} pasiūlymas sudarytas iš dabartinių įrodymais pagrįstų galimybių ir aiškiai atskiria darbų apimtį nuo rezultatų scenarijų.`
        : `${businessName}'s proposal is compiled from current evidence-backed opportunities and keeps delivery scope separate from outcome scenarios.`,
      claimClass: "opinion",
    },
    { id: "scope_heading", role: "section-heading", text: l === "lt" ? "## Siūloma darbų apimtis" : "## Proposed scope", claimClass: "opinion", locked: true },
  ];

  input.serviceLines.forEach((line, i) => {
    const deliverables = unique(line.deliverables || []);
    const suffix = deliverables.length ? ` | Deliverables: ${deliverables.join("; ")}` : "";
    segments.push({ id: `service_${i + 1}`, role: "plan-item", text: `${priceText(line)}${suffix}`, claimClass: "opinion", locked: true });
  });

  segments.push({ id: "opportunity_heading", role: "section-heading", text: l === "lt" ? "## Kodėl šie darbai siūlomi" : "## Why this work is proposed", claimClass: "opinion", locked: true });
  input.opportunityLines.forEach((line, i) => {
    if (!line.evidenceIds.length || !line.canonicalClaimIds.length) throw new Error(`Proposal opportunity ${line.opportunityId} requires Evidence and canonical Claim lineage.`);
    segments.push({
      id: `opportunity_${i + 1}`, role: "observation",
      text: `${line.title}: ${line.reason} | Action: ${line.actionId} | Claim refs: ${unique(line.canonicalClaimIds).join(", ")}`,
      claimClass: "factual", evidenceIds: unique(line.evidenceIds), canonicalClaimIds: unique(line.canonicalClaimIds), requiresEvidence: true, locked: true,
    });
  });

  if ((input.scenarios || []).length) {
    segments.push({ id: "scenario_heading", role: "section-heading", text: l === "lt" ? "## Scenarijai (ne garantijos)" : "## Scenarios (not guarantees)", claimClass: "opinion", locked: true });
    for (const [i, scenario] of (input.scenarios || []).entries()) {
      const range = scenario.low == null && scenario.high == null
        ? "NOT_MEASURED"
        : scenario.low != null && scenario.high != null
          ? `${money(scenario.low, scenario.currency)}–${money(scenario.high, scenario.currency)}`
          : money((scenario.low ?? scenario.high)!, scenario.currency);
      segments.push({
        id: `scenario_${i + 1}`, role: "measurement",
        text: `${scenario.label}: ${range} | Assumptions: ${scenario.assumptions.join("; ")} | Scenario only; not a guarantee.`,
        claimClass: "recommendation",
        evidenceIds: unique(scenario.evidenceIds || []), canonicalClaimIds: unique(scenario.canonicalClaimIds || []),
        locked: true,
      });
    }
  }

  segments.push(
    { id: "terms_heading", role: "section-heading", text: l === "lt" ? "## Sąlygos" : "## Terms", claimClass: "opinion", locked: true },
    { id: "terms", role: "boundary", text: clean(input.terms), claimClass: "opinion", locked: true },
    { id: "valid_until", role: "boundary", text: `${l === "lt" ? "Pasiūlymas galioja iki" : "Proposal valid until"}: ${clean(input.validUntil)}`, claimClass: "opinion", locked: true },
    { id: "boundary", role: "boundary", text: l === "lt" ? "Pasiūlymo priėmimas patvirtina komercinį ketinimą, bet nesuteikia leidimo vykdyti Growth Action, atlikti mokėjimą ar pradėti išorinį veiksmą. Rezultatų scenarijai nėra garantijos." : "Proposal acceptance records commercial intent only; it does not approve a Growth Action, authorize payment, or start external execution. Outcome scenarios are not guarantees.", claimClass: "opinion", locked: true },
  );

  const rendered = segments.map((s) => s.text).join("\n\n");
  const evidenceIds = unique(input.opportunityLines.flatMap((x) => x.evidenceIds));
  const claimIds = unique(input.opportunityLines.flatMap((x) => x.canonicalClaimIds));
  const opportunityIds = unique(input.opportunityLines.map((x) => x.opportunityId));
  const actionIds = unique(input.opportunityLines.map((x) => x.actionId));
  const metrics = unique([
    ...input.serviceLines.flatMap((line) => line.amount == null ? [] : [money(line.amount, line.currency)]),
    ...(input.scenarios || []).flatMap((s) => [s.low, s.high].filter((v): v is number => v != null).map((v) => money(v, s.currency))),
  ]).filter((v) => rendered.includes(v));
  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    personNames: input.clientName ? [{ value: clean(input.clientName), required: false }] : [],
    metrics: metrics.map((value) => ({ value, required: true })),
    claimIds: claimIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
    actionIds: actionIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
  });

  const brief = buildContentBrief({
    workspaceId: input.workspaceId, businessId: input.businessId, artifactType: "proposal",
    goal: l === "lt" ? `Parengti įrodymais pagrįstą komercinį pasiūlymą ${businessName}.` : `Prepare an evidence-grounded commercial proposal for ${businessName}.`,
    audience: input.audience, language: l, opportunityIds, actionIds, evidenceIds, claimIds,
    requiredFacts: [input.proposalSnapshotId, input.proposalSnapshotHash],
    prohibitedClaims: ["guaranteed ROI", "guaranteed revenue", "guaranteed rankings", "garantuota grąža", "garantuotos pajamos", "garantuotos pozicijos"],
    protectedSpans, voiceProfileId: input.voiceProfileId || null, requestedBy: input.requestedBy,
    now: input.now, idFactory: input.idFactory,
  });
  return {
    brief,
    artifactKey: `proposal:${input.businessId}:${input.proposalSnapshotId}:${input.proposalSnapshotHash}`,
    segments,
    qualityContext: { businessSpecificTerms: unique([businessName, ...input.opportunityLines.map((x) => x.title), ...input.serviceLines.map((x) => x.name)]) },
  };
}

export function createProposalGenerator(definition: ProposalDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  const businessName = definition.brief.protectedSpans.find((span) => span.kind === "business-name")?.value || "Business";
  const l = definition.brief.language.startsWith("lt") ? "lt" : "en";
  return new StructuredCommercialGenerator({
    artifactType: "proposal", segments: definition.segments, executor,
    title: () => l === "lt" ? `${businessName} komercinis pasiūlymas` : `${businessName} commercial proposal`,
    subject: () => null,
    additionalRules: [
      "Do not modify prices, service scope, opportunity evidence statements, dates, assumptions, or proposal boundaries.",
      "Never convert a scenario into a promise, forecast, guarantee, or causal claim.",
      "Never invent discounts, taxes, deliverables, results, deadlines, or payment status.",
    ],
  });
}
