import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { evidenceClaims } from "@/db/schema";
import { getEvidenceAttachmentObject, parseEvidenceAttachment } from "@/lib/evidence-attachments";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request, context: { params: Promise<{ claimId: string }> }) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const { claimId } = await context.params;
    const claim = await getDb().query.evidenceClaims.findFirst({
      where: and(eq(evidenceClaims.workspaceId, snapshot.workspace.id), eq(evidenceClaims.id, String(claimId || ""))),
    });
    if (!claim) return new Response("Evidence claim not found.", { status: 404 });
    const attachment = parseEvidenceAttachment(claim.scopeJson);
    if (!attachment) return new Response("This evidence claim has no attachment.", { status: 404 });
    const object = await getEvidenceAttachmentObject(attachment.artifactKey);
    if (!object) return new Response("Evidence attachment not found.", { status: 404 });
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("Content-Type", attachment.contentType);
    headers.set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`);
    headers.set("Cache-Control", "private, max-age=300");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(object.body, { headers });
  } catch (error) {
    return new Response(error instanceof Error ? error.message : "Evidence attachment could not be read.", { status: 400 });
  }
}
