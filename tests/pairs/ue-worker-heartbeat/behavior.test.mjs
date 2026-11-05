// UE worker heartbeat. Workers record that they are alive, with their own token's expiry, in one record each that is
// overwritten in place. The health view then shows worker liveness and the worker credential: alive, stopped (no heartbeat
// for five minutes), token expiring within 14 days, token expired. The public /health endpoint gives uptime monitors the
// same two answers without names or times. Before any heartbeat, the view says liveness is unknown. The real worker process
// records its heartbeat as soon as it starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {initializeDirectory,openRuntime} from '../../../universal-engine/src/runtime.mjs';

const DAY=86_400_000,MIN=60_000;
test('heartbeats show worker liveness and credential expiry without growing the history',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen(),start=ue.clock.now;
 const svc=async()=>(await ueCall(url,ue.tokens.alphaManager,'/v1/health?business=alpha')).body.dimensions.find(d=>d.id==='ue-service');
 const pub=async()=>(await fetch(url+'/health')).json();
 const beat=(token=ue.tokens.worker,worker='worker-1')=>ueCall(url,token,'/v1/command',{business:'system',operation:'worker.heartbeat',key:'beat',input:{worker,kinds:['alert.email','health.stale']}});
 // Before any heartbeat: unknown, said plainly; the components are unchanged.
 let d=await svc();assert.match(d.note,/whether a worker is running is unknown/);assert.equal(d.components.length,4);
 assert.equal((await pub()).worker,'unknown');
 // Heartbeats: alive, with the token's expiry. The same key is reused freely; no command or event rows are added.
 const count=async()=>Number((await ue.store.read('growthfinal','SELECT (SELECT count(*) FROM ue_commands) + (SELECT count(*) FROM ue_events) n',[])).n);
 const before=await count();
 for(let i=0;i<3;i++){const r=await beat();assert.equal(r.status,200,JSON.stringify(r.body));ue.clock.now+=30_000;}
 assert.equal(await count(),before,'heartbeats do not grow the history');
 const rec=await ue.store.get('growthfinal','system','ue-worker','worker-1');assert.equal(rec.revision,3);
 assert.equal(rec.data.tokenExpiresMs,start+30*DAY);assert.deepEqual(rec.data.kinds,['alert.email','health.stale']);
 d=await svc();assert.equal(d.note,undefined);
 assert.deepEqual(d.components.slice(4).map(c=>[c.name,c.state]),[['worker','HEALTHY'],['worker credential','HEALTHY']]);
 assert.deepEqual(await pub(),{status:'alive',readiness:'review-candidate',independentApproval:'pending',worker:'alive',workerCredential:'valid'});
 // Six minutes without a heartbeat: stopped, and the dimension says alerts are not being sent.
 ue.clock.now+=6*MIN;
 d=await svc();assert.equal(d.state,'UNAVAILABLE');assert.match(d.components[4].detail,/appears stopped, so no alert, email or escalation is being sent/);
 assert.equal((await pub()).worker,'stopped');
 // A second worker that is beating keeps liveness healthy.
 assert.equal((await beat(ue.tokens.worker,'worker-2')).status,200);
 d=await svc();assert.equal(d.components[4].state,'HEALTHY');assert.match(d.components[4].detail,/^1 worker/);
 // Seventeen days in, the token expires within 14 days: DEGRADED, renew it.
 ue.clock.now=start+17*DAY;await beat();
 d=await svc();assert.equal(d.components[5].state,'DEGRADED');assert.match(d.components[5].detail,/renew it/);
 assert.equal((await pub()).workerCredential,'expires-soon');
 // Past expiry the heartbeat itself is refused, the worker shows stopped and its credential expired.
 ue.clock.now=start+30*DAY+MIN;
 assert.equal((await beat()).status,401);
 ue.clock.now+=6*MIN;
 const pubNow=await pub();assert.equal(pubNow.worker,'stopped');assert.equal(pubNow.workerCredential,'expired');
 assert.doesNotMatch(JSON.stringify(pubNow),/worker-1|alert\.email|20\d\d-/,'the public answer has no names, kinds or times');
});

test('the real worker process records a heartbeat when it starts',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ue-worker-'));
 await initializeDirectory(dir,{tenant:'growthfinal'});
 const child=spawn(process.execPath,['universal-engine/bin/worker.mjs',dir],{env:{...process.env,UE_WORKER_ID:'worker-main'},stdio:['ignore','pipe','pipe']});
 let err='';child.stderr.on('data',c=>err+=c);
 t.after(async()=>{child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true});});
 let workers=[];
 for(let i=0;i<40&&!workers.length;i++){
  await sleep(250);
  const r=await openRuntime(dir);
  try{workers=await r.bridge.heartbeats.workers('growthfinal');}finally{await r.close();}
 }
 assert.equal(workers.length,1,'heartbeat recorded; stderr: '+err);
 assert.equal(workers[0].worker,'worker-main');
 assert.ok(workers[0].kinds.includes('alert.escalate')&&workers[0].kinds.includes('installation.expiry')&&workers[0].kinds.includes('health.stale'),JSON.stringify(workers[0].kinds));
 assert.ok(Math.abs(workers[0].beatMs-Date.now())<60_000);
});
