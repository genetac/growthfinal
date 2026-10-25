import type { ClaimGroundingContext, CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import { StructuredCommercialGenerator, type CommercialCopyExecutor, type CommercialSourceSegment } from "./shared.ts";

export const CLIENT_REPORT_GENERATOR_VERSION = "csi-client-report-v1" as const;
export type ClientReportState = "observed" | "calculated" | "inferred" | "not-measured";
export type ClientReportItem = {
  id: string;
  label: string;
  state: ClientReportState;
  text: string;
  value?: number | null;
  unit?: string | null;
  evidenceIds?: string[];
  canonicalClaimIds?: string[];
  actionIds?: string[];
  verificationIds?: string[];
  formula?: string | null;
};
export type BuildClientReportInput = {
  workspaceId: string; businessId: string; businessName: string; reportPeriod: string;
  language: string; audience: string; requestedBy: string; items: ClientReportItem[];
  groundingContext: ClaimGroundingContext; voiceProfileId?: string | null; now?: () => string; idFactory?: () => string;
};
export type ClientReportDefinition = {
  brief: ReturnType<typeof buildContentBrief>; artifactKey: string; segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};
const clean = (v: unknown) => String(v ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (v: readonly string[]) => [...new Set(v.map(clean).filter(Boolean))];
const lt = (v: string) => clean(v).toLowerCase().startsWith("lt");

export function buildClientReportDefinition(input: BuildClientReportInput): ClientReportDefinition {
  const businessName = clean(input.businessName); if (!businessName) throw new TypeError("Client report requires businessName.");
  if (!input.items.length) throw new TypeError("Client report requires at least one canonical report item.");
  if (input.groundingContext.workspaceId !== input.workspaceId || input.groundingContext.businessId !== input.businessId) throw new Error("Client report grounding context belongs to another tenant/business.");
  const language = lt(input.language) ? "lt" : "en";
  const sections: Record<ClientReportState, string> = language === "lt"
    ? { observed: "STEBĖTA", calculated: "APSKAIČIUOTA", inferred: "IŠVADA / HIPOTEZĖ", "not-measured": "NEIŠMATUOTA" }
    : { observed: "OBSERVED", calculated: "CALCULATED", inferred: "INFERRED", "not-measured": "NOT_MEASURED" };
  const segments: CommercialSourceSegment[] = [{ id: "opening", role: "opening", text: language === "lt" ? `${businessName} ataskaita laikotarpiui ${clean(input.reportPeriod)}. Rezultatai atskiria stebėtus, apskaičiuotus, numanomus ir neišmatuotus duomenis.` : `${businessName} report for ${clean(input.reportPeriod)}. Results keep observed, calculated, inferred and unmeasured information separate.`, claimClass: "opinion" }];

  const order: ClientReportState[] = ["observed", "calculated", "inferred", "not-measured"];
  for (const state of order) {
    const rows = input.items.filter((item) => item.state === state);
    if (!rows.length) continue;
    segments.push({ id: `heading_${state}`, role: "section-heading", text: `## ${sections[state]}`, claimClass: "opinion", locked: true });
    for (const [i, item] of rows.entries()) {
      if (state === "not-measured" && item.value != null) throw new Error(`Client report item ${item.id} is NOT_MEASURED but contains a numeric value.`);
      if (state === "calculated" && !clean(item.formula)) throw new Error(`Calculated client report item ${item.id} requires an explicit formula.`);
      if (["observed", "calculated"].includes(state) && (!(item.evidenceIds || []).length || !(item.canonicalClaimIds || []).length)) throw new Error(`${state} client report item ${item.id} requires Evidence and canonical Claim lineage.`);
      if (state === "inferred" && !(item.evidenceIds || []).length) throw new Error(`Inferred client report item ${item.id} requires supporting Evidence.`);
      const metric = item.value == null ? (state === "not-measured" ? "NOT_MEASURED" : "") : `${item.value}${item.unit ? ` ${clean(item.unit)}` : ""}`;
      const formula = state === "calculated" ? ` | Formula: ${clean(item.formula)}` : "";
      const refs = unique([...(item.actionIds || []), ...(item.verificationIds || [])]);
      const lineage = refs.length ? ` | Refs: ${refs.join(", ")}` : "";
      segments.push({
        id: `${state}_${i + 1}_${clean(item.id)}`, role: state === "not-measured" ? "measurement" : "plan-item",
        text: `${item.label}: ${metric ? `${metric} | ` : ""}${clean(item.text)}${formula}${lineage}`,
        claimClass: state === "inferred" ? "inference" : state === "not-measured" ? "opinion" : item.value != null ? "measured" : "factual",
        evidenceIds: unique(item.evidenceIds || []), canonicalClaimIds: unique(item.canonicalClaimIds || []),
        requiresEvidence: state !== "not-measured", explicitInferenceLanguage: state === "inferred", locked: true,
      });
    }
  }
  segments.push({ id: "boundary", role: "boundary", text: language === "lt" ? "Ataskaita neinterpretuoja pokyčio kaip priežastinio poveikio, jei to neįrodo atskiras eksperimentas. Trūkstami duomenys lieka NEIŠMATUOTA, o ne nuliu." : "This report does not treat observed change as causal impact unless a separate experiment establishes it. Missing data remains NOT_MEASURED rather than zero.", claimClass: "opinion", locked: true });

  const rendered = segments.map((s) => s.text).join("\n\n");
  const evidenceIds = unique(input.items.flatMap((x) => x.evidenceIds || []));
  const claimIds = unique(input.items.flatMap((x) => x.canonicalClaimIds || []));
  const actionIds = unique(input.items.flatMap((x) => x.actionIds || []));
  const metrics = unique(input.items.filter((x) => x.value != null).map((x) => `${x.value}${x.unit ? ` ${clean(x.unit)}` : ""}`)).filter((v) => rendered.includes(v));
  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    metrics: [...metrics.map((value) => ({ value, required: true })), ...(rendered.includes("NOT_MEASURED") ? [{ value: "NOT_MEASURED", required: true }] : [])],
    claimIds: claimIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
    actionIds: actionIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
  });
  const brief = buildContentBrief({ workspaceId: input.workspaceId, businessId: input.businessId, artifactType: "client-report", goal: language === "lt" ? `Parengti patikrinamą ${businessName} rezultatų ataskaitą.` : `Prepare a verifiable performance report for ${businessName}.`, audience: input.audience, language, actionIds, evidenceIds, claimIds, requiredFacts: [clean(input.reportPeriod)], prohibitedClaims: ["caused revenue growth", "guaranteed growth", "sukėlė pajamų augimą", "garantuotas augimas"], protectedSpans, voiceProfileId: input.voiceProfileId || null, requestedBy: input.requestedBy, now: input.now, idFactory: input.idFactory });
  return { brief, artifactKey: `client-report:${input.businessId}:${clean(input.reportPeriod).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, segments, qualityContext: { businessSpecificTerms: unique([businessName, ...input.items.map((x) => x.label)]) } };
}

export function createClientReportGenerator(definition: ClientReportDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  const businessName = definition.brief.protectedSpans.find((s) => s.kind === "business-name")?.value || "Business";
  const language = definition.brief.language.startsWith("lt") ? "lt" : "en";
  return new StructuredCommercialGenerator({ artifactType: "client-report", segments: definition.segments, executor, title: () => language === "lt" ? `${businessName} rezultatų ataskaita` : `${businessName} performance report`, subject: () => null, additionalRules: ["Do not blur OBSERVED, CALCULATED, INFERRED and NOT_MEASURED states.", "Do not convert missing data into zero.", "Do not claim causality from before/after observation unless an experiment explicitly establishes it.", "Do not modify locked metrics, formulas, evidence-backed findings, action ids or report boundaries."] });
}
