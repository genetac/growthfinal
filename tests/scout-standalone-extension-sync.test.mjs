import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// SCL-2 behavioral regression (Scout standalone distribution): the committed
// prebuilt copy `scout/extension/` must always be byte-identical to what the
// canonical packager would produce from the unified root. Any extension
// source change without `npm run scout:sync` fails here, so an exported
// scout/ folder can never ship a stale or tampered runtime.
//
// Expected content is derived from the same contract module the packager uses
// (scripts/scout-source-contract.mjs), not from a frozen fixture, so this
// test tracks the canonical source as it evolves.

const root = process.cwd();
const extensionDir = path.join(root, "scout", "extension");
const contract = await import(pathToFileURL(path.join(root, "scripts", "scout-source-contract.mjs")).href);
const config = JSON.parse(fs.readFileSync(path.join(root, "product.config.json"), "utf8"));
const rootManifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function walkRelative(directory, base = directory, acc = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    if (entry.isDirectory()) walkRelative(child, base, acc);
    else acc.push(path.relative(base, child).split(path.sep).join("/"));
  }
  return acc;
}

function expectedContentFor(relativePath) {
  if (relativePath === "manifest.json") {
    return Buffer.from(
      JSON.stringify(contract.buildPackagedScoutManifest(rootManifest, config, config.hostedOrigin || ""), null, 2) + "\n",
      "utf8",
    );
  }
  if (relativePath === "product.config.json") {
    return Buffer.from(
      JSON.stringify(contract.buildPackagedProductConfig(config, config.hostedOrigin || ""), null, 2) + "\n",
      "utf8",
    );
  }
  if (relativePath === contract.SCOUT_PROVENANCE_FILE) {
    return Buffer.from(
      JSON.stringify(contract.buildScoutSourceProvenance(root), null, 2) + "\n",
      "utf8",
    );
  }
  return fs.readFileSync(path.join(root, relativePath));
}

test("scout/extension exists and is a complete canonical Scout runtime", () => {
  assert.ok(fs.existsSync(extensionDir), "scout/extension/ is missing — run `npm run scout:sync` after extension changes.");
  const packagedManifest = JSON.parse(fs.readFileSync(path.join(extensionDir, "manifest.json"), "utf8"));
  assert.equal(packagedManifest.manifest_version, 3);
  assert.equal(packagedManifest.version, config.extensionRuntimeVersion);
  for (const required of ["sidepanel.html", "product.config.json", contract.SCOUT_PROVENANCE_FILE, packagedManifest.background?.service_worker].filter(Boolean)) {
    assert.ok(fs.existsSync(path.join(extensionDir, required)), `scout/extension/${required} is missing.`);
  }
});

test("scout/extension file set is exactly the canonical extension set (no drift, no extras)", () => {
  const discovered = contract.discoverScoutSourceFiles(root);
  const expected = [...new Set([...discovered, contract.SCOUT_PROVENANCE_FILE])].sort();
  const actual = walkRelative(extensionDir).sort();
  const missing = expected.filter((p) => !actual.includes(p));
  const extra = actual.filter((p) => !expected.includes(p));
  assert.deepEqual(
    { missing, extra },
    { missing: [], extra: [] },
    "scout/extension/ drifted from the canonical extension set — run `npm run scout:sync`.",
  );
});

test("every scout/extension file is byte-identical to its canonical source", () => {
  const mismatches = [];
  for (const relativePath of walkRelative(extensionDir)) {
    const expected = expectedContentFor(relativePath);
    const actual = fs.readFileSync(path.join(extensionDir, relativePath));
    if (!expected.equals(actual)) mismatches.push(relativePath);
  }
  assert.deepEqual(
    mismatches,
    [],
    `scout/extension/ file content drifted from the canonical unified root: ${mismatches.join(", ")} — run \`npm run scout:sync\`.`,
  );
});

test("scout/extension provenance pins the canonical unified fingerprint", () => {
  const packaged = JSON.parse(fs.readFileSync(path.join(extensionDir, contract.SCOUT_PROVENANCE_FILE), "utf8"));
  const current = contract.buildScoutSourceProvenance(root);
  assert.equal(packaged.source, "unified-root");
  assert.equal(packaged.sourceFingerprint, current.sourceFingerprint);
  assert.equal(packaged.scoutVersion, config.scoutVersion);
  assert.equal(sha256(fs.readFileSync(path.join(extensionDir, "manifest.json"))).slice(0, 12).length, 12);
});
