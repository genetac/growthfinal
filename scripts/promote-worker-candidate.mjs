import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runWranglerStructured } from "./wrangler-structured-output.mjs";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release=productRelease;
const load=(name)=>{const p=resolve(`.growth-os-certification/${name}-${release}.json`);if(!existsSync(p))throw new Error(`Missing evidence: ${p}`);return {path:p,value:JSON.parse(readFileSync(p,"utf8"))};};
const stage=load("v1-candidate-stage"); const smoke=load("v1-candidate-smoke");
if(stage.value.status!=="passed"||smoke.value.status!=="passed") throw new Error("Candidate cannot be promoted until stage + exact version-override smoke both pass.");
if(stage.value.candidateVersionId!==smoke.value.candidateVersionId) throw new Error("Candidate stage/smoke version IDs differ.");
const fingerprint=computeReleaseFingerprint();
if(fingerprint.sha256!==stage.value.releaseFingerprint) throw new Error("Release files changed after candidate upload. Restage and re-smoke before promotion.");
const candidate=stage.value.candidateVersionId;
runWranglerStructured(["versions","deploy",`${candidate}@100%`,"-y","--message",`Promote Growth OS ${release} after exact candidate smoke`],{label:"candidate-promote",inherit:true});
const record={release,kind:"candidate-promotion",status:"passed",promotedAt:new Date().toISOString(),candidateVersionId:candidate,previousStableVersionId:stage.value.stableVersionId,releaseFingerprint:fingerprint.sha256,boundary:"Code promotion only. D1/R2/other persistent resources are not rolled back by Worker version rollback; live certification must run after promotion."};
const canonical=JSON.stringify(record,null,2)+"\n";record.evidenceSha256=createHash("sha256").update(canonical).digest("hex");mkdirSync(".growth-os-certification",{recursive:true});const out=resolve(`.growth-os-certification/v1-candidate-promotion-${release}.json`);writeFileSync(out,JSON.stringify(record,null,2)+"\n");
console.log(`PASS: candidate promoted to 100%: ${candidate}`);console.log(`Previous stable Worker version: ${stage.value.stableVersionId}`);console.log(`Evidence: ${out}`);
