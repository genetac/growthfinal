import productConfig from "../product.config.json" with { type: "json" };
export const PRODUCTION_CERTIFICATION_VERSION = productConfig.unifiedVersion;
export const PRODUCTION_CERTIFICATION_BOUNDARY =
  "Production certification uses a synthetic no-client probe. It may write/delete one temporary R2 object, ping an isolated Durable Object, and traverse the execution Queue + Workflow. It never creates a Growth Action, calls a client connector, sends outreach, or grants approval.";

export type ProductionCertificationProbeEnvelope = {
  kind: "production-certification";
  version: typeof PRODUCTION_CERTIFICATION_VERSION;
  runId: string;
  workspaceId: string;
  nonce: string;
  requestedAt: string;
  fingerprint: string;
};

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export async function productionCertificationProbeFingerprint(input: Omit<ProductionCertificationProbeEnvelope, "fingerprint">) {
  const payload = JSON.stringify({
    kind: input.kind,
    version: input.version,
    runId: input.runId,
    workspaceId: input.workspaceId,
    nonce: input.nonce,
    requestedAt: input.requestedAt,
  });
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(payload)));
}

export async function createProductionCertificationProbe(input: { runId: string; workspaceId: string; nonce?: string; requestedAt?: string }) {
  const base = {
    kind: "production-certification" as const,
    version: PRODUCTION_CERTIFICATION_VERSION,
    runId: String(input.runId || "").trim(),
    workspaceId: String(input.workspaceId || "").trim(),
    nonce: String(input.nonce || crypto.randomUUID()),
    requestedAt: new Date(input.requestedAt || Date.now()).toISOString(),
  };
  if (!base.runId || !base.workspaceId) throw new Error("Production certification probe requires run and workspace IDs.");
  return { ...base, fingerprint: await productionCertificationProbeFingerprint(base) } satisfies ProductionCertificationProbeEnvelope;
}

export async function verifyProductionCertificationProbe(raw: unknown) {
  const record = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const envelope: ProductionCertificationProbeEnvelope = {
    kind: "production-certification",
    version: PRODUCTION_CERTIFICATION_VERSION,
    runId: String(record.runId || "").trim(),
    workspaceId: String(record.workspaceId || "").trim(),
    nonce: String(record.nonce || "").trim(),
    requestedAt: new Date(String(record.requestedAt || "")).toISOString(),
    fingerprint: String(record.fingerprint || "").trim().toLowerCase(),
  };
  if (record.kind !== envelope.kind || record.version !== envelope.version) throw new Error("Unsupported production certification probe envelope.");
  if (!envelope.runId || !envelope.workspaceId || !envelope.nonce || !/^[a-f0-9]{64}$/.test(envelope.fingerprint)) throw new Error("Production certification probe is incomplete.");
  const expected = await productionCertificationProbeFingerprint({
    kind: envelope.kind,
    version: envelope.version,
    runId: envelope.runId,
    workspaceId: envelope.workspaceId,
    nonce: envelope.nonce,
    requestedAt: envelope.requestedAt,
  });
  if (expected !== envelope.fingerprint) throw new Error("Production certification probe fingerprint mismatch.");
  return envelope;
}

export function isProductionCertificationProbe(raw: unknown): raw is ProductionCertificationProbeEnvelope {
  return Boolean(raw && typeof raw === "object" && (raw as Record<string, unknown>).kind === "production-certification");
}
