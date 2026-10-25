import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release=productRelease;
const arg=(name)=>{const i=process.argv.indexOf(`--${name}`);return i>=0?process.argv[i+1]:"";};
const sourcePath=resolve(arg("source")||`.growth-os-certification/v1-source-certification-${release}.json`);
const livePath=resolve(arg("live")||`.growth-os-certification/v1-live-certification-${release}.json`);
const launchPath=resolve(arg("launch")||`.growth-os-certification/v1-launch-controller-${release}.json`);
const manualPath=resolve(arg("manual")||"V1-MANUAL-CERTIFICATION.json");
const matrixPath=resolve(arg("matrix")||"V1-CERTIFICATION-MATRIX.json");
for(const p of [sourcePath,livePath,launchPath,manualPath,matrixPath]) if(!existsSync(p)) throw new Error(`Required certification evidence is missing: ${p}`);
const source=JSON.parse(readFileSync(sourcePath,"utf8"));
const live=JSON.parse(readFileSync(livePath,"utf8"));
const launch=JSON.parse(readFileSync(launchPath,"utf8"));
const manual=JSON.parse(readFileSync(manualPath,"utf8"));
const matrix=JSON.parse(readFileSync(matrixPath,"utf8"));
if(source.release!==release||source.status!=="passed") throw new Error("Source certification is not a passing record for this release candidate.");
if(live.release!==release||live.status!=="passed") throw new Error("Live certification is not a passing record for this release candidate.");
if(launch.release!==release||launch.status!=="passed") throw new Error("Production launch-controller evidence is not passing for this release candidate.");
if(manual.release!==release||manual.status!=="passed") throw new Error("Manual certification is not a passing record for this release candidate.");
if(matrix.release!==release) throw new Error("Certification matrix does not match this release candidate.");
const currentFingerprint=computeReleaseFingerprint();
if(!source.releaseFingerprint||source.releaseFingerprint!==currentFingerprint.sha256) throw new Error("Release files changed after source certification; recertification is required.");
if(launch.releaseFingerprint!==currentFingerprint.sha256) throw new Error("Release files changed between source certification and launch; recertification is required.");
if(launch.liveEvidence?.evidenceSha256 && launch.liveEvidence.evidenceSha256 !== (live.evidenceSha256||"")) throw new Error("Launch evidence and live certification evidence do not match.");
if(String(live.health?.release||"")!==release||!String(live.health?.workerVersion?.id||"").trim()) throw new Error("Live evidence does not prove the deployed release and Worker version identity.");
const required=(matrix.manualChecks||[]).filter((item)=>item.requiredForFinal!==false).map((item)=>String(item.id||"").trim()).filter(Boolean);
const checks=new Map((manual.checks||[]).map(x=>[x.id,x]));
for(const id of required){const c=checks.get(id);if(!c||c.status!=="passed") throw new Error(`Manual final gate is not passed: ${id}`);}
const record={
  certificationVersion:2,
  product:"Growth OS Unified",
  candidateRelease:release,
  status:"PRODUCTION-CERTIFIED-CANDIDATE",
  certifiedAt:new Date().toISOString(),
  releaseFingerprint:currentFingerprint.sha256,
  deployedWorkerVersionId:String(live.health.workerVersion.id),
  sourceEvidence:{path:sourcePath,sha256:source.evidenceSha256||""},
  launchEvidence:{path:launchPath,sha256:launch.evidenceSha256||"",mode:launch.resolvedMode||launch.mode||""},
  liveEvidence:{path:livePath,sha256:live.evidenceSha256||"",origin:live.origin||""},
  manualEvidence:{path:manualPath,matrixPath,operator:manual.operator||"",completedAt:manual.completedAt||""},
  boundary:`This record certifies the exact ${release} release fingerprint and deployed Worker version that passed clean source, controlled production launch, live infrastructure and explicit manual phone/OAuth/execution drills. Promote to v1.0.0 only without source/config changes; any change requires recertification.`,
};
const canonical=JSON.stringify(record,null,2)+"\n";
record.recordSha256=createHash("sha256").update(canonical).digest("hex");
mkdirSync(".growth-os-certification",{recursive:true});
const out=resolve(".growth-os-certification/V1-PRODUCTION-CERTIFICATION.json");
writeFileSync(out,JSON.stringify(record,null,2)+"\n");
console.log(`PASS: final v1 certification record created: ${out}`);
console.log(`SHA-256: ${record.recordSha256}`);
