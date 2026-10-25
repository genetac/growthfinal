import { NextResponse } from "next/server";
import { persistEvidenceClaims } from "@/lib/canonical-evidence";
import { deleteEvidenceAttachment, storeEvidenceAttachment, type EvidenceAttachmentMeta } from "@/lib/evidence-attachments";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { SingleBusinessResearchBlockKey } from "@/lib/types";

const blocks = new Set<SingleBusinessResearchBlockKey>([
  "business-foundation", "competitors", "competitive-gaps", "search-intent", "website-blueprint",
  "content-system", "local-geo", "authority", "technical-build", "master-plan",
]);

function optionalSourceUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Source URL must use http or https.");
  return parsed.toString();
}

async function readInput(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const fileValue = form.get("attachment");
    return {
      businessId: String(form.get("businessId") || ""),
      blockKey: String(form.get("blockKey") || "") as SingleBusinessResearchBlockKey,
      observation: String(form.get("observation") || ""),
      sourceUrl: String(form.get("sourceUrl") || ""),
      attachment: fileValue instanceof File && fileValue.size > 0 ? fileValue : null,
    };
  }
  const input = await request.json() as { businessId?: string; blockKey?: SingleBusinessResearchBlockKey; observation?: string; sourceUrl?: string };
  return { ...input, attachment: null as File | null };
}

export async function POST(request: Request) {
  let storedAttachment: EvidenceAttachmentMeta | null = null;
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const actor = actorFromRequest(request);
    const input = await readInput(request);
    const businessId = String(input.businessId || "").trim();
    const blockKey = input.blockKey as SingleBusinessResearchBlockKey;
    const observation = String(input.observation || "").replace(/\s+/g, " ").trim();
    if (!businessId || !snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    if (!blocks.has(blockKey)) throw new Error("A valid research block is required.");
    if (observation.length < 8) throw new Error("Record a concrete observed fact, not an empty research note.");
    const sourceUrl = optionalSourceUrl(input.sourceUrl);
    if (!sourceUrl && !input.attachment) throw new Error("Add a public source URL or attach a photo, screenshot or PDF so the observation remains evidence-bound.");
    if (input.attachment) {
      storedAttachment = await storeEvidenceAttachment({ workspaceId: snapshot.workspace.id, businessId, file: input.attachment });
    }
    const observedAt = new Date().toISOString();
    const rows = await persistEvidenceClaims({
      workspaceId: snapshot.workspace.id,
      businessId,
      scanId: `phone-research:${businessId}:${blockKey}`,
      claims: [{
        field: `research.${blockKey}.observation`,
        value: observation.slice(0, 1_500),
        provenance: "direct-observation",
        qualityState: "supported",
        provider: "operator-phone-research",
        sourceUrl,
        observedAt,
        scope: {
          researchBlock: blockKey,
          observationKind: storedAttachment ? "operator-note-with-attachment" : "operator-note",
          ...(storedAttachment ? { attachment: storedAttachment } : {}),
        },
        note: `Phone research observation recorded by ${actor}.${storedAttachment ? ` Attached artifact: ${storedAttachment.fileName}.` : ""} This is an observed note, not independent verification or causal proof.`,
      }],
    });
    const claim = rows[0];
    if (!claim) throw new Error("Evidence claim could not be persisted.");
    return NextResponse.json({
      ok: true,
      claims: rows.map((row) => ({
        claimId: row.id,
        field: row.field,
        sourceUrl: row.sourceUrl,
        observedAt: row.observedAt,
        attachment: storedAttachment ? {
          fileName: storedAttachment.fileName,
          contentType: storedAttachment.contentType,
          sizeBytes: storedAttachment.sizeBytes,
          href: `/api/mobile-operator/evidence-attachment/${encodeURIComponent(row.id)}`,
        } : null,
      })),
    });
  } catch (error) {
    if (storedAttachment) await deleteEvidenceAttachment(storedAttachment.artifactKey).catch(() => {});
    return NextResponse.json({ error: error instanceof Error ? error.message : "Research evidence could not be recorded." }, { status: 400 });
  }
}
