import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { requireSingleStableDeployment } from "./cloudflare-deployment-state.mjs";
import { runWranglerStructured, versionIdFromStructured } from "./wrangler-structured-output.mjs";
import { runWrangler } from "./cloudflare-command.mjs";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const config = JSON.parse(readFileSync("wrangler.jsonc","utf8"));
const workerName = String(config.name || "").trim();
if (!workerName) throw new Error("wrangler.jsonc has no Worker name.");
if (String(config.vars?.GROWTH_OS_RELEASE_VERSION || "") !== release) throw new Error(`wrangler.jsonc must identify ${release}.`);
const current = requireSingleStableDeployment();
const fingerprint = computeReleaseFingerprint();
const tag = `growth-os-${release.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}`;
const message = `Growth OS ${release} candidate ${fingerprint.sha256.slice(0,12)}`;
const uploaded = runWranglerStructured(["versions","upload","--tag",tag,"--message",message], { label:"candidate-upload", inherit:true });
const candidateVersionId = versionIdFromStructured(uploaded.records, "version-upload");
if (!candidateVersionId) throw new Error("Wrangler uploaded a candidate but no structured version ID was captured. Refusing to create a split deployment.");
if (candidateVersionId === current.stableVersionId) throw new Error("Candidate version ID unexpectedly matches the stable production version.");
runWrangler(["versions","deploy",`${candidateVersionId}@0%`,`${current.stableVersionId}@100%`,"-y","--message",`Stage ${release} at 0% for version-override smoke`], { inherit:true });
const record = {
  release, kind:"candidate-stage", status:"passed", createdAt:new Date().toISOString(), workerName,
  stableVersionId:current.stableVersionId, candidateVersionId, releaseFingerprint:fingerprint.sha256,
  boundary:"Candidate receives 0% normal traffic. Smoke requests must explicitly use Cloudflare-Workers-Version-Overrides. Durable Object lifecycle changes cannot use this path; first deployment/lifecycle changes require wrangler deploy.",
};
const canonical=JSON.stringify(record,null,2)+"\n";
record.evidenceSha256=createHash("sha256").update(canonical).digest("hex");
mkdirSync(".growth-os-certification",{recursive:true});
const out=resolve(`.growth-os-certification/v1-candidate-stage-${release}.json`);
writeFileSync(out,JSON.stringify(record,null,2)+"\n");
console.log(`PASS: candidate staged at 0%: ${candidateVersionId}`);
console.log(`Evidence: ${out}`);
