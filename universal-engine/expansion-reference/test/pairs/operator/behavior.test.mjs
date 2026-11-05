import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
// Repair 2026-11-05 (Windows audit): script paths use fileURLToPath; POSIX mode and signal assertions run where those exist.
import {allOperatorGrants} from '../../../src/secure-runtime.mjs';
import {createHostRuntime} from '../../../src/host-runtime.mjs';
import {createGrowthfinalModuleApi} from '../../../src/growthfinal-adapter.mjs';
const cli=new URL('../../../bin/operator.mjs',import.meta.url);
test('documented operator commands produce a private installation, selected module, actor-bound host runtime and encrypted recovery',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-operator-'));try{const db=join(dir,'modules.sqlite'),keys=join(dir,'keys.json'),backup=join(dir,'backup.key'),grant=join(dir,'grants.json'),creds=join(dir,'actors');mkdirSync(creds,{mode:0o700});const run=(...args)=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(cli),...args],{encoding:'utf8'}));run('keys','--out',keys);run('backup-key','--out',backup);run('init','--db',db,'--keys',keys,'--tenant','tenant','--site','site','--actor','operator','--name','Synthetic');run('select-module','--db',db,'--keys',keys,'--tenant','tenant','--site','site','--actor','operator','--module','cash-flow','--enabled','true','--expected-revision','0','--command-key','select1');writeFileSync(grant,JSON.stringify(allOperatorGrants()),{mode:0o600});const actorFile=join(creds,'operator.json'),issued=run('issue-token','--db',db,'--keys',keys,'--tenant','tenant','--site','site','--actor','operator','--grants',grant,'--expires-hours','1','--out',actorFile);assert.equal(issued.token,undefined);assert.ok(JSON.parse(readFileSync(actorFile,'utf8')).token.startsWith('gf1.'));assert.equal(run('inspect','--db',db,'--keys',keys).integrity,'ok');
  const host=createHostRuntime({databasePath:db,keyfile:keys,credentialsDirectory:creds,tenant:'tenant',installationId:'site'});try{const api=createGrowthfinalModuleApi({moduleId:'cash-flow',permission:'orders',runtime:host.runtime,credentialForActor:host.credentialForActor,tenant:'tenant',installationId:'site'});assert.equal((await api.queries.listRecords.run({actor:'operator'},new URLSearchParams())).items.length,0);}finally{host.close();}
  const journal=join(dir,'journal.json'),snapshot=join(dir,'snapshot.gfb'),restored=join(dir,'restored.sqlite');run('journal','--db',db,'--keys',keys,'--out',journal);run('backup','--db',db,'--keys',keys,'--backup-key',backup,'--backup-key-id','backup1','--out',snapshot);assert.equal(run('restore','--source',snapshot,'--out',restored,'--keys',keys,'--backup-key',backup,'--journal',journal,'--minimum-sequence','0').credentialsRevoked,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
