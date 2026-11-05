// UE health alert refusals and edges: a business's health incident never appears in another business; an ignored older
// report neither opens nor closes an incident; a missing-report check does nothing when an incident is already open or when
// the stored report changed; the check runs only with the worker grant; and the kit worker registers the check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {healthReport as report} from '../../helpers/ue-health-report.mjs';

const START=Date.parse('2027-05-01T10:00:00.000Z');
const dead={outbox:{pending:0,leased:0,retry:0,dead:1}};

test('incidents stay inside their business, older reports change nothing, and the check is guarded',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 const list=async(token,b)=>(await ueCall(url,token,'/v1/alerts?business='+b)).body.items;
 // Beta's degraded installation opens an alert for Beta only.
 const b=await report(url,ue.tokens.betaInstall,START,dead,'gf-beta','beta');assert.ok(b.body.alert);
 assert.equal((await list(ue.tokens.alphaManager,'alpha')).length,0);assert.equal((await list(ue.tokens.betaManager,'beta')).length,1);
 assert.equal((await ueCall(url,ue.tokens.alphaManager,'/v1/alerts?business=beta')).status,403);
 // Alpha: a degraded report opens an incident; an older healthy report is ignored and does not close it.
 const a=await report(url,ue.tokens.alphaInstall,START+120_000,dead);assert.ok(a.body.alert);
 const older=await report(url,ue.tokens.alphaInstall,START+60_000);
 assert.equal(older.body.stored,false);
 let items=await list(ue.tokens.alphaManager,'alpha');assert.equal(items.length,1);assert.equal(items[0].findingState,'open');
 // The missing-report check: refused without the worker grant, nothing when an incident is open, nothing for a replaced report.
 const job=(eventId)=>({tenant:'growthfinal',business:'alpha',id:'stale-'+eventId,data:{installation:'gf-alpha',eventId}});
 const stored=(await ue.store.get('growthfinal','alpha','ue-installation-health','gf-alpha')).data;
 await assert.rejects(ue.bridge.staleCheck(job(stored.eventId),ue.tokens.alphaInstall),{status:403});
 assert.deepEqual((await ue.bridge.staleCheck(job(stored.eventId),ue.tokens.worker)).skipped,'an incident is already open');
 assert.deepEqual(await ue.bridge.staleCheck(job('00000000-0000-4000-8000-000000000000'),ue.tokens.worker),{skipped:'a newer report arrived'});
 assert.equal((await list(ue.tokens.alphaManager,'alpha')).length,1);
 // Each stored report schedules exactly one check, due after the stale window; ignored reports schedule none.
 const jobs=await ue.store.read('growthfinal',"SELECT id,available_ms FROM ue_jobs WHERE tenant=? AND kind='health.stale' AND business='alpha'",['growthfinal'],'all');
 assert.equal(jobs.length,1);assert.equal(Number(jobs[0].available_ms),START+90*60_000);
 // The operator worker registers the check.
 assert.match(readFileSync('universal-engine/bin/worker.mjs','utf8'),/"health\.stale": \(job\) => r\.bridge\.staleCheck\(job, token\)/);
});
