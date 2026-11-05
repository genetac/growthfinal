// UE worker heartbeat refusals: only a token granted worker.heartbeat on the system business may beat; a business manager
// or installation cannot fake a worker; inputs are checked; thresholds are range-checked; a manager reading health sees
// worker liveness but cannot write it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {healthThresholds} from '../../../universal-engine/src/runtime.mjs';

test('only the worker grant may beat, inputs are checked, and the stale window is configurable',async t=>{
 const ue=await startUe({health:{workerStaleMinutes:2}});t.after(()=>ue.close());const url=await ue.listen();
 const beat=(token,input,business='system')=>ueCall(url,token,'/v1/command',{business,operation:'worker.heartbeat',key:'b',input});
 const ok={worker:'w1',kinds:['alert.email']};
 for(const tok of [ue.tokens.alphaManager,ue.tokens.alphaInstall,ue.tokens.alphaAdmin])assert.equal((await beat(tok,ok)).status,403);
 assert.equal((await beat(ue.tokens.worker,ok,'alpha')).status,403,'heartbeats belong to the system business');
 for(const [input,why] of [[{worker:'bad id',kinds:[]},'worker id'],[{worker:'w1',kinds:'alert.email'},'kinds not a list'],[{worker:'w1',kinds:['bad kind']},'kind id'],[{worker:'w1',kinds:Array.from({length:101},(_, i)=>'k'+i)},'too many kinds'],[{worker:'w1'},'missing kinds'],[{...ok,extra:1},'extra field']])
  assert.equal((await beat(ue.tokens.worker,input)).status,400,why);
 assert.equal((await ue.store.list('growthfinal','system','ue-worker')).items.length,0,'refused beats wrote nothing');
 // A two-minute stale window from operator settings.
 assert.equal((await beat(ue.tokens.worker,ok)).status,200);
 ue.clock.now+=3*60_000;
 const d=(await ueCall(url,ue.tokens.alphaManager,'/v1/health?business=alpha')).body.dimensions.find(x=>x.id==='ue-service');
 assert.equal(d.components[4].state,'UNAVAILABLE');assert.match(d.components[4].detail,/last 2 minutes|appears stopped/);
 assert.deepEqual(healthThresholds({workerStaleMinutes:10}),{workerStaleMinutes:10});
 for(const bad of [{workerStaleMinutes:0},{workerStaleMinutes:1441},{workerStaleMinutes:2.5}])assert.throws(()=>healthThresholds(bad),{code:'invalid_configuration'});
});
