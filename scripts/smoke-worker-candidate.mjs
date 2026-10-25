import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release=productRelease;
const stagePath=resolve(`.growth-os-certification/v1-candidate-stage-${release}.json`);
if(!existsSync(stagePath)) throw new Error(`Candidate stage evidence is missing: ${stagePath}`);
const stage=JSON.parse(readFileSync(stagePath,"utf8"));
if(stage.status!=="passed"||stage.release!==release) throw new Error("Candidate stage evidence is not passing for this release.");
const origin=String(process.env.GROWTH_OS_CERTIFICATION_ORIGIN || process.env.GROWTH_OS_PUBLIC_ORIGIN || "").trim().replace(/\/$/,"");
if(!/^https:\/\//.test(origin)) throw new Error("Set GROWTH_OS_CERTIFICATION_ORIGIN (or GROWTH_OS_PUBLIC_ORIGIN) to the deployed https:// origin.");
const headers={
  "Cloudflare-Workers-Version-Overrides": `${stage.workerName}="${stage.candidateVersionId}"`,
  "cache-control":"no-store",
};
const clientId=String(process.env.CF_ACCESS_CLIENT_ID||"").trim();
const clientSecret=String(process.env.CF_ACCESS_CLIENT_SECRET||"").trim();
if(clientId&&clientSecret){headers["CF-Access-Client-Id"]=clientId;headers["CF-Access-Client-Secret"]=clientSecret;}
const record={release,kind:"candidate-smoke",origin,startedAt:new Date().toISOString(),candidateVersionId:stage.candidateVersionId,status:"running"};
try{
  const response=await fetch(`${origin}/_health/live`,{headers,cache:"no-store",signal:AbortSignal.timeout(15000)});
  const text=await response.text(); let body; try{body=JSON.parse(text);}catch{body={raw:text};}
  record.httpStatus=response.status; record.body=body;
  if(!response.ok||body?.ok!==true) throw new Error(`Candidate liveness failed HTTP ${response.status}.`);
  if(String(body?.release||"")!==release) throw new Error(`Version override did not return ${release}; observed ${body?.release||"blank"}.`);
  if(String(body?.workerVersion?.id||"")!==stage.candidateVersionId) throw new Error(`Version override was not proven. Expected Worker version ${stage.candidateVersionId}; observed ${body?.workerVersion?.id||"blank"}.`);
  record.status="passed";
}catch(error){record.status="failed";record.error=error instanceof Error?error.message:String(error);process.exitCode=1;}
finally{
  record.completedAt=new Date().toISOString(); const canonical=JSON.stringify(record,null,2)+"\n"; record.evidenceSha256=createHash("sha256").update(canonical).digest("hex");
  mkdirSync(".growth-os-certification",{recursive:true}); const out=resolve(`.growth-os-certification/v1-candidate-smoke-${release}.json`); writeFileSync(out,JSON.stringify(record,null,2)+"\n");
  console.log(`Candidate smoke evidence: ${out}`); console.log(`Status: ${record.status}`);
}
