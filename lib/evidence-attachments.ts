import { env } from "cloudflare:workers";

export const EVIDENCE_ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
export const EVIDENCE_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

export type EvidenceAttachmentMeta = {
  artifactKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
};

function safeSegment(value: string, fallback: string) {
  const cleaned = String(value || "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}

export function parseEvidenceAttachment(scopeJson: string | null | undefined): EvidenceAttachmentMeta | null {
  try {
    const parsed = JSON.parse(scopeJson || "{}") as { attachment?: Partial<EvidenceAttachmentMeta> };
    const attachment = parsed?.attachment;
    if (!attachment?.artifactKey || !attachment.fileName || !attachment.contentType || !Number.isFinite(Number(attachment.sizeBytes))) return null;
    return {
      artifactKey: String(attachment.artifactKey),
      fileName: String(attachment.fileName),
      contentType: String(attachment.contentType),
      sizeBytes: Number(attachment.sizeBytes),
    };
  } catch {
    return null;
  }
}

export async function storeEvidenceAttachment(input: {
  workspaceId: string;
  businessId: string;
  file: File;
}): Promise<EvidenceAttachmentMeta> {
  if (!env.BUCKET) throw new Error("Evidence attachment storage is unavailable in this deployment.");
  const file = input.file;
  if (!file.size) throw new Error("The selected evidence file is empty.");
  if (file.size > EVIDENCE_ATTACHMENT_MAX_BYTES) throw new Error("Evidence attachments are limited to 8 MB per file on phone.");
  const contentType = String(file.type || "application/octet-stream").toLowerCase();
  if (!EVIDENCE_ATTACHMENT_TYPES.has(contentType)) throw new Error("Use a JPEG, PNG, WebP, GIF or PDF evidence file.");
  const fileName = safeSegment(file.name || "evidence", "evidence");
  const artifactKey = [
    "evidence-attachments",
    safeSegment(input.workspaceId, "workspace"),
    safeSegment(input.businessId, "business"),
    `${crypto.randomUUID()}-${fileName}`,
  ].join("/");
  await env.BUCKET.put(artifactKey, await file.arrayBuffer(), {
    httpMetadata: { contentType },
    customMetadata: {
      kind: "phone-evidence-attachment",
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      originalFileName: fileName,
    },
  });
  return { artifactKey, fileName, contentType, sizeBytes: file.size };
}

export async function deleteEvidenceAttachment(artifactKey: string) {
  if (env.BUCKET && artifactKey) await env.BUCKET.delete(artifactKey);
}

export async function getEvidenceAttachmentObject(artifactKey: string) {
  if (!env.BUCKET) throw new Error("Evidence attachment storage is unavailable in this deployment.");
  return env.BUCKET.get(artifactKey);
}
