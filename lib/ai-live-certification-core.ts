import type { ApplicationBusinessIntelligence } from "./dossier-ai-revision.ts";
import { selectDossierRevisionSource, validateDossierAIRevision } from "./dossier-ai-revision.ts";

export const AI_LIVE_CERTIFICATION_CORE_VERSION = "csi13.5-ai-live-certification-core-v1" as const;
export const AI_LIVE_CERTIFICATION_BOUNDARY =
  "Live AI certification may explain or prepare work only from canonical dossier evidence. It never mutates canonical evidence, sends outreach, publishes content, or converts missing measurements into facts." as const;

export type LiveCertificationTaskRunner = (input: {
  workspaceId: string;
  businessId: string;
  taskClass: "copywriting" | "reasoning";
  system: string;
  prompt: string;
  maxTokens: number;
  riskClass: "normal";
  maxAttempts: number;
  jsonOutput?: boolean;
  temperature?: number;
  validateText?: (text: string) => void;
}) => Promise<{
  text: string;
  route?: { id?: string; providerId?: string; model?: string };
  attempts?: Array<{ routeId?: string; providerId?: string; model?: string; status?: string; reason?: string }>;
  latencyMs?: number;
}>;

function parseJson(raw: string): Record<string, unknown> {
  const normalized = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = normalized.indexOf("{");
  const end = normalized.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI certification JSON output was unreadable.");
  const value = JSON.parse(normalized.slice(start, end + 1));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("AI certification JSON output must be an object.");
  return value as Record<string, unknown>;
}

function firstCertifiableService(input: ApplicationBusinessIntelligence) {
  return input.dossier.serviceDemand.topServices[0] || input.dossier.serviceDemand.services.find((row) => row.needScore !== null) || null;
}

function firstCertifiableRemediation(input: ApplicationBusinessIntelligence) {
  return input.dossier.websiteRemediation.tasks.find((row) => row.state === "ready-to-prepare")
    || input.dossier.websiteRemediation.tasks.find((row) => row.state === "manual-verification")
    || null;
}

export async function certifyBusinessAIWithRunner(input: {
  workspaceId: string;
  businessId: string;
  intelligence: ApplicationBusinessIntelligence;
  runTask: LiveCertificationTaskRunner;
  language?: string;
}) {
  if (input.intelligence.business.id !== input.businessId) throw new Error("AI certification intelligence belongs to another business.");
  const language = String(input.language || "auto").slice(0, 20);
  const service = firstCertifiableService(input.intelligence);
  if (!service) throw new Error("No evidence-backed service area is available for AI certification.");
  const serviceSource = selectDossierRevisionSource(input.intelligence, "service", service.key);
  const serviceRun = await input.runTask({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    taskClass: "copywriting",
    system: "You are certifying Growth OS's AI integration. Explain only the supplied canonical dossier point. Do not add metrics, rankings, reviews, backlinks, traffic, prices, URLs, contacts, legal facts or outcome promises. Distinguish observation from recommendation. Return plain text only.",
    prompt: `Preferred language: ${language}\n\nCANONICAL DOSSIER SOURCE:\n${serviceSource.serialized}`,
    maxTokens: 900,
    riskClass: "normal",
    maxAttempts: 2,
    temperature: 0.2,
    validateText: (text) => { validateDossierAIRevision(text, serviceSource.serialized); },
  });

  const remediation = firstCertifiableRemediation(input.intelligence);
  let remediationRun: Awaited<ReturnType<LiveCertificationTaskRunner>> | null = null;
  let remediationSource: ReturnType<typeof selectDossierRevisionSource> | null = null;
  if (remediation) {
    remediationSource = selectDossierRevisionSource(input.intelligence, "website-remediation", remediation.readinessItemId);
    remediationRun = await input.runTask({
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      taskClass: "reasoning",
      system: "You are certifying Growth OS's website-remediation AI integration. Return JSON only: {\"summary\":\"...\",\"steps\":[\"...\"],\"verification\":[\"...\"]}. Use only the supplied canonical source. Do not invent measurements, URLs, contacts, rankings, traffic, legal compliance, or business outcomes.",
      prompt: `Preferred language: ${language}\n\nCANONICAL WEBSITE REMEDIATION SOURCE:\n${remediationSource.serialized}`,
      maxTokens: 1_500,
      riskClass: "normal",
      maxAttempts: 2,
      jsonOutput: true,
      temperature: 0.1,
      validateText: (text) => {
        const parsed = parseJson(text);
        const summary = String(parsed.summary || "").trim();
        const steps = Array.isArray(parsed.steps) ? parsed.steps.map((row) => String(row || "").trim()).filter(Boolean) : [];
        const verification = Array.isArray(parsed.verification) ? parsed.verification.map((row) => String(row || "").trim()).filter(Boolean) : [];
        if (!summary || !steps.length || !verification.length) throw new Error("AI remediation certification returned incomplete JSON fields.");
        validateDossierAIRevision(JSON.stringify({ summary, steps, verification }), remediationSource!.serialized);
      },
    });
  }

  return {
    schemaVersion: 1 as const,
    version: AI_LIVE_CERTIFICATION_CORE_VERSION,
    business: input.intelligence.business,
    canonicalEvidenceHash: input.intelligence.research.canonicalEvidenceHash,
    service: {
      key: service.key,
      label: service.label,
      route: serviceRun.route || null,
      attempts: serviceRun.attempts || [],
      latencyMs: serviceRun.latencyMs ?? null,
      output: serviceRun.text,
      validated: true,
    },
    remediation: remediation && remediationRun ? {
      readinessItemId: remediation.readinessItemId,
      state: remediation.state,
      route: remediationRun.route || null,
      attempts: remediationRun.attempts || [],
      latencyMs: remediationRun.latencyMs ?? null,
      output: parseJson(remediationRun.text),
      validated: true,
    } : null,
    boundary: AI_LIVE_CERTIFICATION_BOUNDARY,
  };
}
