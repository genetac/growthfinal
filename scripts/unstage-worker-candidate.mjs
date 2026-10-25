import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";
import { productRelease, releaseGuard } from "./product-release.mjs";

const release=productRelease;
const stagePath=resolve(`.growth-os-certification/v1-candidate-stage-${release}.json`);
if(!existsSync(stagePath)) throw new Error(`Candidate stage evidence is missing: ${stagePath}`);
const stage=JSON.parse(readFileSync(stagePath,"utf8"));
if(stage.status!=="passed"||!stage.stableVersionId) throw new Error("Candidate stage evidence is invalid.");
runWrangler(["versions","deploy",`${stage.stableVersionId}@100%`,"-y","--message",`Return Growth OS production to stable version after ${release} candidate smoke`],{inherit:true});
console.log(`PASS: normal traffic deployment restored to stable Worker version ${stage.stableVersionId}.`);
