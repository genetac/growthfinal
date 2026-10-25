import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { runAITaskText } from "@/lib/ai-task-router";
import { compileApplicationBusinessIntelligence } from "@/lib/application-business-intelligence";
import { loadCanonicalBusinessEvidenceSnapshot } from "@/lib/canonical-business-engine";
import { selectDossierRevisionSource, validateDossierAIRevision, type DossierRevisionSectionType } from "@/lib/dossier-ai-revision";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

const ALLOWED = new Set<DossierRevisionSectionType>(["service", "website-readiness", "website-remediation", "provider", "finding", "competitor"]);

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const body = await request.json() as { businessId?: string; sectionType?: DossierRevisionSectionType; sectionId?: string; instruction?: string; language?: string };
    const businessId = String(body.businessId || "").trim();
    const sectionType = body.sectionType;
    const sectionId = String(body.sectionId || "").trim();
    const instruction = String(body.instruction || "Explain this point clearly for a business owner, with a concrete next action.").trim().slice(0, 800);
    if (!businessId || !sectionType || !ALLOWED.has(sectionType) || !sectionId) throw new Error("businessId, supported sectionType and sectionId are required.");
    await assertRequestPermission(request, "operate", businessId);
    const workspace = await getWorkspaceSnapshot(owner, request);
    const business = workspace.businesses.find((row) => row.id === businessId);
    if (!business) throw new Error("Business was not found in this workspace.");
    const canonical = await loadCanonicalBusinessEvidenceSnapshot(businessId);
    const intelligence = compileApplicationBusinessIntelligence({ workspace, business, canonical });
    const selected = selectDossierRevisionSource(intelligence, sectionType, sectionId);
    const result = await runAITaskText({
      workspaceId: workspace.workspace.id,
      businessId,
      taskClass: "copywriting",
      riskClass: "normal",
      maxTokens: 1_200,
      system: "You revise one Growth OS dossier point. Use only the supplied server-side canonical source. Do not add measurements, rankings, reviews, backlinks, traffic, legal facts, competitors, URLs, contacts or outcome promises. Distinguish observation from recommendation. Return only the revised client-facing text; no markdown heading, no numbered list.",
      prompt: `Preferred language: ${String(body.language || "auto").slice(0, 20)}\nOperator instruction: ${instruction}\n\nCANONICAL DOSSIER SOURCE:\n${selected.serialized}`,
      validateText: (text) => { validateDossierAIRevision(text, selected.serialized); },
    });
    return NextResponse.json({
      schemaVersion: 1,
      source: { sectionType, sectionId, evidenceHash: selected.evidenceHash },
      revision: { text: result.text, route: result.route, attempts: result.attempts, latencyMs: result.latencyMs },
      boundary: "This is an AI-authored explanation/revision of canonical dossier evidence, not a new fact. The canonical source remains authoritative.",
    });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Dossier AI revision failed." }, { status: 400 });
  }
}
