import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { getSetting, setSetting } from "./settings";
import { dataDir, refreshPrograms } from "./engagement-runtime";
import { fromB64url, verifyEnvelope, type EngagementConfigPayload } from "./engagement/packages/engagement-core/src/index";

/**
 * Import a signed program configuration from Growth OS. The kit stays offline: the file is carried in by
 * the owner or the operator. It is checked against ENGAGEMENT_CONFIG_PUBLIC_KEY (a public key: it can verify
 * configurations but not create them), validated, and only then stored. A configuration for another
 * business, an older version, or a changed file with a reused version is refused.
 */
export class ConfigImportError extends Error {
  errors: string[];
  constructor(message: string, errors: string[] = []) { super(message); this.errors = errors; }
}

export interface ImportedConfig extends Pick<EngagementConfigPayload, "programs" | "segments" | "restrictedKeywords" | "regulatedConfirmation" | "businessType" | "source" | "coverage"> {
  payloadSha256: string;
  importedAt: string;
  importedBy: string;
}

export async function importedConfig() {
  return getSetting<ImportedConfig>("engagement:config");
}

export async function importEngagementConfig(envelope: unknown, by: string, opts: { refresh?: boolean } = {}): Promise<{ replay: boolean; config: ImportedConfig }> {
  const key = (process.env.ENGAGEMENT_CONFIG_PUBLIC_KEY || "").trim();
  if (!key) throw new ConfigImportError("This site has no verification key configured (ENGAGEMENT_CONFIG_PUBLIC_KEY), so it cannot accept a configuration file.");
  let raw: Uint8Array;
  try { raw = fromB64url(key); if (raw.length !== 32) throw new Error("length"); } catch { throw new ConfigImportError("ENGAGEMENT_CONFIG_PUBLIC_KEY is not a valid Ed25519 public key."); }
  const v = await verifyEnvelope(envelope, raw);
  if (!v.ok) throw new ConfigImportError(v.failure === "invalid_config" ? "The configuration file is signed but not valid." : "The configuration file could not be verified. It was not imported.", v.errors);
  const p = v.payload;
  const env = envelope as { payloadSha256: string };
  const current = await importedConfig();
  if (current) {
    if (current.payloadSha256 === env.payloadSha256) return { replay: true, config: current };
    if (current.source.blueprintId !== p.source.blueprintId) throw new ConfigImportError("This file belongs to a different business than the configuration already in use.");
    if (p.source.version <= current.source.version) throw new ConfigImportError(`Version ${p.source.version} is not newer than the version in use (${current.source.version}).`);
  }
  const config: ImportedConfig = { programs: p.programs, segments: p.segments, restrictedKeywords: p.restrictedKeywords, regulatedConfirmation: p.regulatedConfirmation, businessType: p.businessType, source: p.source, ...(p.coverage ? { coverage: p.coverage } : {}), payloadSha256: env.payloadSha256, importedAt: new Date().toISOString(), importedBy: by };
  await setSetting("engagement:config", config);
  if (opts.refresh !== false) await refreshPrograms();
  return { replay: false, config };
}

/**
 * A kit built for one client may carry its signed configuration as engagement-config.json (in the kit folder or the
 * data folder). It goes through exactly the same checks as an upload, once; a later or different file is never
 * applied silently. Returns what happened so the boot can record it.
 */
export async function importConfigFileIfPresent(): Promise<{ file: string; outcome: "imported" | "unchanged" | "refused"; message?: string } | null> {
  const file = [path.join(dataDir(), "engagement-config.json"), path.join(process.cwd(), "engagement-config.json")].find((f) => existsSync(f));
  if (!file) return null;
  try {
    const r = await importEngagementConfig(JSON.parse(readFileSync(file, "utf8")), "kit-file", { refresh: false });
    return { file, outcome: r.replay ? "unchanged" : "imported" };
  } catch (e) {
    return { file, outcome: "refused", message: e instanceof Error ? e.message : "refused" };
  }
}
