import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url)),
  hash = (b) => createHash("sha256").update(b).digest("hex");
const provenance = JSON.parse(
  await readFile(join(root, "review/SOURCE-INPUTS.json"), "utf8"),
);
for (const source of provenance.inputs) {
  if (hash(await readFile(join(root, source.bundledPath))) !== source.sha256)
    throw Error("Source fingerprint mismatch: " + source.bundledPath);
}
const originalManifest = (
  await readFile(join(root, "expansion-kit/MANIFEST.sha256"), "utf8")
)
  .trim()
  .split("\n");
for (const line of originalManifest) {
  const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
  if (
    !match ||
    match[2].includes("..") ||
    hash(await readFile(join(root, "expansion-kit", match[2]))) !== match[1]
  )
    throw Error("Original kit differs: " + line);
}
const catalog = JSON.parse(
  await readFile(join(root, "universal-engine/src/catalog-data.json"), "utf8"),
);
if (
  catalog.modules.length !== 83 ||
  catalog.modules.filter((m) => m.group === "expansion-22").length !== 22 ||
  catalog.modules.filter((m) => m.group === "original-61").length !== 61
)
  throw Error("Scope catalog drift");
const coverage = JSON.parse(
  await readFile(join(root, "review/SCOPE-COVERAGE.json"), "utf8"),
);
const code = JSON.parse(
  await readFile(join(root, "review/SOURCE-DIGEST.json"), "utf8"),
);
let digestInput = "";
for (const entry of code.files) {
  const actual = hash(await readFile(join(root, entry.path)));
  if (actual !== entry.sha256)
    throw Error("Code fingerprint differs: " + entry.path);
  digestInput += actual + "  " + entry.path + "\n";
}
if (hash(Buffer.from(digestInput)) !== code.codeDigest)
  throw Error("Aggregate code fingerprint differs");
if (
  coverage.frameworks.length !== 16 ||
  coverage.productionApproval !== "pending"
)
  throw Error("Framework review status drift");
for (const module of coverage.frameworks)
  for (const path of module.code) await readFile(join(root, path));
const manifest = join(root, "review/DISTRIBUTION.sha256");
try {
  for (const line of (await readFile(manifest, "utf8")).trim().split("\n")) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(line);
    if (
      !match ||
      match[2].includes("..") ||
      hash(await readFile(join(root, match[2]))) !== match[1]
    )
      throw Error("Distribution differs: " + line);
  }
} catch (e) {
  if (e.code !== "ENOENT") throw e;
  throw Error("Distribution manifest required");
}
console.log(
  JSON.stringify({
    originalKitManifestRows: originalManifest.length,
    sourceInputs: provenance.inputs.length,
    scopeReferences: 83,
    frameworks: 16,
    productionApproval: "pending",
    verification: "file integrity and catalog consistency only",
  }),
);
