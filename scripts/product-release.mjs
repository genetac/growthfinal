import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const configPath = resolve(process.cwd(), "product.config.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));

export const productRelease = String(config.unifiedVersion || "").trim();
export const scoutRelease = String(config.scoutVersion || "").trim();
export const extensionRuntimeVersion = String(config.extensionRuntimeVersion || "").trim();

if (!productRelease) throw new Error("product.config.json must define unifiedVersion.");

export function releaseGuard(prefix) {
  const normalized = productRelease.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${String(prefix || "RELEASE").toUpperCase()}-${normalized}`;
}

export function releaseArtifactSlug() {
  return `Growth-OS-Unified-v${productRelease}`;
}
