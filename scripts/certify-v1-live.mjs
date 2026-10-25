import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release = productRelease;
const origin = String(process.env.GROWTH_OS_CERTIFICATION_ORIGIN || "").trim().replace(/\/$/,"");
const clientId = String(process.env.CF_ACCESS_CLIENT_ID || "").trim();
const clientSecret = String(process.env.CF_ACCESS_CLIENT_SECRET || "").trim();
const certificationKey = String(process.env.GROWTH_OS_CERTIFICATION_SERVICE_KEY || "").trim();
if (!/^https:\/\//.test(origin)) throw new Error("Set GROWTH_OS_CERTIFICATION_ORIGIN to the deployed https:// Growth OS origin.");
if (!clientId || !clientSecret) throw new Error("Set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET for the Access Service Auth policy.");
if (!certificationKey) throw new Error("Set GROWTH_OS_CERTIFICATION_SERVICE_KEY to the same secret configured on the Worker.");
const authHeaders = { "CF-Access-Client-Id":clientId, "CF-Access-Client-Secret":clientSecret, "x-growth-os-certification-key":certificationKey, "cache-control":"no-store" };
const json = async (url, init={}) => {
  const response = await fetch(url, { ...init, headers:{...authHeaders,...(init.headers||{})}, signal:AbortSignal.timeout(20000) });
  const text = await response.text();
  let payload; try { payload=JSON.parse(text); } catch { payload={ raw:text }; }
  if (!response.ok) throw new Error(`${new URL(url).pathname} failed HTTP ${response.status}: ${text.slice(0,500)}`);
  return payload;
};
const record = { release, kind:"live", origin, startedAt:new Date().toISOString(), checks:[], status:"running" };
try {
  const healthResponse = await fetch(`${origin}/_health/live`, { signal:AbortSignal.timeout(10000), cache:"no-store" });
  const health = await healthResponse.json();
  if (!healthResponse.ok || health?.ok !== true) throw new Error("Public liveness probe failed.");
  if (String(health?.release || "") !== release) throw new Error(`Deployed Worker reports ${health?.release || "blank"}; expected ${release}.`);
  if (!String(health?.workerVersion?.id || "").trim()) throw new Error("Deployed Worker did not expose a version-metadata ID on the liveness endpoint.");
  record.health = health;
  record.checks.push({label:"public liveness + release/version identity",ok:true,health});
  const readiness = await json(`${origin}/api/launch/readiness`);
  record.readiness = readiness;
  if (readiness.status !== "ready" || Number(readiness.blocked||0) !== 0 || Number(readiness.warning||0) !== 0) throw new Error(`Passive readiness is ${readiness.status}; final certification requires ready with zero warnings.`);
  record.checks.push({label:"passive readiness",ok:true});
  const started = await json(`${origin}/api/launch/certification`, {method:"POST"});
  const runId = started?.run?.id;
  if (!runId) throw new Error("Active certification did not return a run ID.");
  let run = started.run;
  const deadline=Date.now()+120000;
  while (run?.status === "running" && Date.now()<deadline) {
    await new Promise(r=>setTimeout(r,2000));
    run=(await json(`${origin}/api/launch/certification?runId=${encodeURIComponent(runId)}`))?.run;
  }
  record.activeCertification=run;
  if (!run || run.status !== "passed") throw new Error(`Active certification ended as ${run?.status||"unknown"}; final certification requires passed without warnings.`);
  record.checks.push({label:"active D1/R2/DO/Queue/Workflow certification",ok:true,runId});
  record.status="passed";
} catch (error) {
  record.status="failed";
  record.error=error instanceof Error?error.message:String(error);
  process.exitCode=1;
} finally {
  record.completedAt=new Date().toISOString();
  const dir=resolve(".growth-os-certification"); mkdirSync(dir,{recursive:true});
  const base=JSON.stringify(record,null,2)+"\n";
  record.evidenceSha256=createHash("sha256").update(base).digest("hex");
  const file=resolve(dir,`v1-live-certification-${release}.json`);
  writeFileSync(file,JSON.stringify(record,null,2)+"\n");
  console.log(`Live certification evidence: ${file}`);
  console.log(`Status: ${record.status}`);
}
