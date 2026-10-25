import type { compileApplicationBusinessIntelligence } from "./application-business-intelligence.ts";

export const DOSSIER_AI_REVISION_VERSION = "csi11-dossier-ai-revision-v1" as const;
export type ApplicationBusinessIntelligence = ReturnType<typeof compileApplicationBusinessIntelligence>;
export type DossierRevisionSectionType = "service" | "website-readiness" | "website-remediation" | "provider" | "finding" | "competitor";

function serialize(value: unknown) { return JSON.stringify(value, null, 2); }

export function selectDossierRevisionSource(input: ApplicationBusinessIntelligence, sectionType: DossierRevisionSectionType, sectionId: string) {
  let source: unknown = null;
  if (sectionType === "service") source = input.dossier.serviceDemand.services.find((row) => row.key === sectionId) || null;
  if (sectionType === "website-readiness") source = input.dossier.websiteReadiness.items.find((row) => row.id === sectionId) || null;
  if (sectionType === "website-remediation") source = input.dossier.websiteRemediation.tasks.find((row) => row.readinessItemId === sectionId) || null;
  if (sectionType === "provider") source = input.dossier.providerRecommendations.find((row) => row.id === sectionId) || null;
  if (sectionType === "finding") source = input.research.findings.find((row) => row.id === sectionId) || null;
  if (sectionType === "competitor") source = input.research.competitors[Number(sectionId)] ?? null;
  if (!source) throw new Error("The requested dossier section was not found in canonical server-side intelligence.");
  return {
    sectionType,
    sectionId,
    business: input.business,
    evidenceHash: input.research.canonicalEvidenceHash,
    source,
    serialized: serialize({ business: input.business, evidenceHash: input.research.canonicalEvidenceHash, sectionType, sectionId, source }),
  };
}

function numericTokens(value: string) {
  return new Set((value.match(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?%?/gu) || []).map((row) => row.replace(",", ".")));
}
function urlTokens(value: string) { return new Set(value.match(/https?:\/\/[^\s<>()"']+/gi) || []); }
function emailTokens(value: string) { return new Set(value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []); }

export function validateDossierAIRevision(output: string, sourceSerialized: string) {
  const text = String(output || "").normalize("NFC").trim();
  if (!text) throw new Error("AI dossier revision returned empty text.");
  if (text.length > 4_000) throw new Error("AI dossier revision exceeded the controlled output limit.");
  const sourceNumbers = numericTokens(sourceSerialized);
  for (const token of numericTokens(text)) if (!sourceNumbers.has(token)) throw new Error(`AI dossier revision introduced an unsupported numeric token: ${token}`);
  const sourceUrls = urlTokens(sourceSerialized);
  for (const token of urlTokens(text)) if (!sourceUrls.has(token)) throw new Error(`AI dossier revision introduced an unsupported URL: ${token}`);
  const sourceEmails = emailTokens(sourceSerialized);
  for (const token of emailTokens(text)) if (!sourceEmails.has(token)) throw new Error(`AI dossier revision introduced an unsupported email address: ${token}`);
  if (/\b(?:guaranteed?|guarantees?|definitely|certainly)\s+(?:rank|increase|grow|generate|double|triple)|\b(?:garantuojame|garantuotas|garantuota|tikrai\s+padidins|neabejotinai\s+padidins)\b/iu.test(text)) {
    throw new Error("AI dossier revision introduced prohibited outcome certainty.");
  }
  return text;
}
