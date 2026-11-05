// UE credential expiry reminder edges: two checks are scheduled per token at the right times; the check needs the worker
// grant; a repeated check raises nothing new; reminders stay inside their business; the operator worker registers the check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';

const DAY=86_400_000;
test('expiry checks are scheduled precisely, guarded, idempotent and scoped',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen(),start=ue.clock.now;
 const reg=await ueCall(url,ue.tokens.alphaAdmin,'/v1/command',{business:'alpha',operation:'installation.register',key:'r',input:{installation:'gf-a',label:'A',runtime:'node',days:30}});
 const jobs=await ue.store.read('growthfinal',"SELECT id,business,available_ms FROM ue_jobs WHERE tenant=? AND kind='installation.expiry' ORDER BY available_ms",['growthfinal'],'all');
 assert.deepEqual(jobs.map(j=>[j.id,j.business,Number(j.available_ms)]),[['cred-remind-'+reg.body.tokenId,'alpha',start+16*DAY],['cred-expired-'+reg.body.tokenId,'alpha',start+30*DAY]]);
 const job={tenant:'growthfinal',business:'alpha',id:'cred-remind-'+reg.body.tokenId,data:{installation:'gf-a',tokenId:reg.body.tokenId,stage:'reminder'}};
 for(const tok of [ue.tokens.alphaInstall,ue.tokens.alphaAdmin])await assert.rejects(ue.bridge.credentialCheck(job,tok),{status:403});
 const first=await ue.bridge.credentialCheck(job,ue.tokens.worker);assert.ok(first.alert);
 assert.deepEqual(await ue.bridge.credentialCheck(job,ue.tokens.worker),first,'a replayed check returns the same result');
 assert.deepEqual(await ue.bridge.credentialCheck({...job,id:'manual-again'},ue.tokens.worker),{skipped:'already raised',alert:first.alert});
 assert.equal((await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=alpha')).body.items.length,1);
 assert.equal((await ueCall(url,ue.tokens.betaManager,'/v1/alerts?business=beta')).body.items.length,0,'Beta sees nothing');
 assert.deepEqual(await ue.bridge.credentialCheck({...job,business:'beta',id:'x-beta'},ue.tokens.worker),{skipped:'the token was rotated or the installation revoked'},'no Beta registration');
 assert.match(readFileSync('universal-engine/bin/worker.mjs','utf8'),/"installation\.expiry": \(job\) => r\.bridge\.credentialCheck\(job, token\)/);
});
