import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { currentDeploymentState } from "./cloudflare-deployment-state.mjs";
import { computeReleaseFingerprint } from "./release-fingerprint.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release=productRelease;
const guard=releaseGuard("LAUNCH");
const args=process.argv.slice(2);
const has=(flag)=>args.includes(flag);
const value=(name,fallback="")=>{const i=args.indexOf(`--${name}`);return i>=0?String(args[i+1]||""):fallback;};
const mode=value("mode","auto");
if(!["auto","plan","first","upgrade","certify"].includes(mode)) throw new Error("--mode must be auto|plan|first|upgrade|certify");
const fingerprint=computeReleaseFingerprint();
const record={release,kind:"production-launch-controller",mode,startedAt:new Date().toISOString(),releaseFingerprint:fingerprint.sha256,steps:[],status:"running"};
const run=(label,command,commandArgs=[],extraEnv={})=>{
  const started=Date.now();
  const result=spawnSync(command,commandArgs,{cwd:process.cwd(),encoding:"utf8",stdio:"inherit",env:{...process.env,...extraEnv}});
  const ok=result.status===0&&!result.error;
  record.steps.push({label,ok,durationMs:Date.now()-started});
  if(!ok) throw new Error(`${label} failed.`);
};
const loadEvidence=(file)=>JSON.parse(readFileSync(resolve(file),"utf8"));
const sourcePath=`.growth-os-certification/v1-source-certification-${release}.json`;
let previousStableVersionId="";
let mutationStarted=false;
try{
  const deployment=currentDeploymentState();
  record.observedDeployment={exists:deployment.exists,versions:deployment.versions};
  if(mode==="plan"){
    record.plan=deployment.exists
      ? "Existing deployment detected: clean source cert -> stage candidate at 0% -> exact version-override smoke -> backup + remote D1 migrations -> promote candidate -> production smoke -> active live certification."
      : "No existing deployment detected: clean source cert -> backup + remote D1 migrations -> atomic first wrangler deploy (required to create Durable Object lifecycle) -> production smoke -> active live certification.";
    record.status="planned";
  }else{
    if(process.env.GROWTH_OS_ALLOW_PRODUCTION_LAUNCH!==guard) throw new Error(`Refusing production mutation. Set GROWTH_OS_ALLOW_PRODUCTION_LAUNCH=${guard} for the exact invocation.`);
    run("launch configuration check","npm",["run","launch:check"]);
    if(deployment.exists) run("Cloudflare secret inventory check","npm",["run","cloudflare:secrets:check"]);
    else run("first-deploy ephemeral secret bundle preflight","npm",["run","deploy:cloudflare:first:check"]);
    if(!has("--skip-source")) run("clean source certification","npm",["run","certify:source"]);
    if(!existsSync(sourcePath)) throw new Error(`Passing source certification evidence is required: ${sourcePath}`);
    const source=loadEvidence(sourcePath);
    if(source.status!=="passed"||source.release!==release) throw new Error("Source certification evidence is not passing for this candidate.");
    if(source.releaseFingerprint!==fingerprint.sha256) throw new Error("Source/config files changed after source certification. Re-run source certification.");
    record.sourceEvidence={path:sourcePath,evidenceSha256:source.evidenceSha256||"",releaseFingerprint:source.releaseFingerprint};

    if(mode==="certify"){
      run("production liveness smoke","npm",["run","production:smoke"]);
      run("active live infrastructure certification","npm",["run","certify:live"]);
    }else{
      const resolvedMode=mode==="auto"?(deployment.exists?"upgrade":"first"):mode;
      if(resolvedMode==="first"&&deployment.exists) throw new Error("--mode first was requested but a Worker deployment already exists.");
      if(resolvedMode==="upgrade"&&!deployment.exists) throw new Error("--mode upgrade was requested but no Worker deployment exists.");
      record.resolvedMode=resolvedMode;
      if(resolvedMode==="upgrade"){
        const active=deployment.versions.filter(v=>v.percentage>0);
        if(active.length!==1||Math.round(active[0].percentage)!==100) throw new Error("Upgrade requires a single stable 100% Worker deployment before staging.");
        previousStableVersionId=active[0].id;
        mutationStarted=true;
        run("stage exact candidate at 0%","npm",["run","production:candidate:stage"]);
        run("exact candidate version-override smoke","npm",["run","production:candidate:smoke"]);
      }
      mutationStarted=true;
      run("backup + remote D1 migrations","npm",["run","production:migrate"],{GROWTH_OS_ALLOW_PRODUCTION_MIGRATIONS:"APPLY-REMOTE-MIGRATIONS"});
      if(resolvedMode==="upgrade") run("promote exact candidate to 100%","npm",["run","production:candidate:promote"]);
      else run("atomic first Worker deploy with required secrets","npm",["run","deploy:cloudflare:first"]);
      run("production liveness smoke","npm",["run","production:smoke"]);
      run("active live infrastructure certification","npm",["run","certify:live"]);
    }
    const livePath=`.growth-os-certification/v1-live-certification-${release}.json`;
    if(!existsSync(livePath)) throw new Error("Live certification evidence is missing after launch.");
    const live=loadEvidence(livePath);
    if(live.status!=="passed"||live.release!==release) throw new Error("Live certification is not passing after launch.");
    record.liveEvidence={path:livePath,evidenceSha256:live.evidenceSha256||"",origin:live.origin||"",workerVersionId:live.health?.workerVersion?.id||""};
    record.status="passed";
  }
}catch(error){
  record.status="failed";record.error=error instanceof Error?error.message:String(error);process.exitCode=1;
  if(mutationStarted&&previousStableVersionId){
    record.recovery={previousStableVersionId,command:`npm run deploy:rollback -- ${previousStableVersionId}`,boundary:"Worker rollback changes code deployment only. It does not roll back D1/R2/Queues/other persistent resources."};
    console.error(`RECOVERY: previous stable Worker version was ${previousStableVersionId}. Review persistent-resource compatibility before running: npm run deploy:rollback -- ${previousStableVersionId}`);
  }
}finally{
  record.completedAt=new Date().toISOString();const canonical=JSON.stringify(record,null,2)+"\n";record.evidenceSha256=createHash("sha256").update(canonical).digest("hex");mkdirSync(".growth-os-certification",{recursive:true});const out=resolve(`.growth-os-certification/v1-launch-controller-${release}.json`);writeFileSync(out,JSON.stringify(record,null,2)+"\n");console.log(`Launch controller evidence: ${out}`);console.log(`Status: ${record.status}`);
}
