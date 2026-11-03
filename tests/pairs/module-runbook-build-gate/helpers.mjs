import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,chmodSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,dirname} from 'node:path';import {spawnSync} from 'node:child_process';
export function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'growth-runbook-gate-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 for(const path of ['scripts/build-verified.sh','scripts/generate-module-runbook-plan.mjs','lib/module-runbook-plan.generated.ts','lib/solution-catalog.ts','lib/client-backbone.ts','lib/client-runtime-packages.ts','docs/current/MODULE-IMPLEMENTATION-RUNBOOK.md']){const target=join(root,path);mkdirSync(dirname(target),{recursive:true});copyFileSync(path,target);}
 for(const path of ['scripts/generate-client-engagement-overlay.mjs','scripts/generate-client-intake-source.mjs','scripts/generate-client-catalog-source.mjs'])writeFileSync(join(root,path),'process.exit(0);\n');
 const bin=join(root,'node_modules/.bin/vinext');mkdirSync(dirname(bin),{recursive:true});writeFileSync(bin,'#!/bin/sh\nprintf built > "$SITES_PROJECT_ROOT/build-ran"\n');chmodSync(bin,0o755);
 writeFileSync(join(root,'scripts/validate-artifact.sh'),'#!/bin/sh\nprintf validated > "$SITES_PROJECT_ROOT/artifact-validated"\n');
 const run=()=>spawnSync('bash',[join(root,'scripts/build-verified.sh')],{encoding:'utf8',cwd:root,env:{...process.env,SITES_ENV_READY:'1',SITES_PROJECT_ROOT:root}});
 return {root,run};
}
