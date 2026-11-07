// UE alert escalation and webhook refusals: a business can only pick a webhook target the operator granted it, the
// escalation window and recipients are checked, operator target settings refuse credentials in URLs, short secrets and
// missing business grants, the network policy refuses unlisted or private destinations, and a removed webhook is skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {webhookTargets} from '../../../universal-engine/src/runtime.mjs';
import {NetworkPolicy} from '../../../universal-engine/src/network.mjs';

const SECRET='x'.repeat(40);

test('routing settings refuse ungranted targets, bad windows and escalation without anyone to tell',async t=>{
 const ue=await startUe({webhookTargets:{'ops-relay':{businesses:['alpha'],label:'Ops'},'shared':{businesses:'all',label:'Shared'}}});t.after(()=>ue.close());const url=await ue.listen();
 const set=(token,business,input,key)=>ueCall(url,token,'/v1/command',{business,operation:'alert.configure',key,input});
 const base={email:[],enabled:false,expected:0};
 assert.equal((await set(ue.tokens.betaManager,'beta',{...base,webhook:'ops-relay'},'cfg-b-1')).status,400,'Beta was not granted ops-relay');
 assert.equal((await set(ue.tokens.betaManager,'beta',{...base,webhook:'nope'},'cfg-b-2')).status,400);
 assert.equal((await set(ue.tokens.betaManager,'beta',{...base,webhook:'https://evil.example/hook'},'cfg-b-3')).status,400,'a URL is never accepted');
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,escalateAfterMinutes:2,escalationEmail:['a@alpha.test']},'cfg-a-1')).status,400,'at least five minutes');
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,escalateAfterMinutes:60},'cfg-a-2')).status,400,'escalation needs someone to tell');
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,escalateAfterMinutes:60,escalationEmail:['bad']},'cfg-a-3')).status,400);
 assert.equal((await set(ue.tokens.betaManager,'beta',{...base,webhook:'shared',escalateAfterMinutes:15},'cfg-b-4')).status,200,'a target granted to all businesses');
 assert.deepEqual((await ueCall(url,ue.tokens.betaManager,'/v1/alert-route?business=beta')).body.webhookTargets,[{id:'shared',label:'Shared'}]);
 // A removed webhook is skipped when its job runs.
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,webhook:'ops-relay'},'cfg-a-4')).status,200);
 const id=randomUUID(),rec=randomUUID(),e={eventId:id,eventType:'care.finding.opened',schemaVersion:1,businessId:'alpha',installationId:'gf-alpha',source:{application:'growthfinal',moduleId:'cash-flow',runtime:'node'},entity:{type:'care-finding',id:rec+':cash_reserve'},occurredAt:'2027-05-01T10:00:00.000Z',correlationId:id,classification:'internal',payload:{recordId:rec,rule:'cash_reserve',reason:'manual_amount_threshold',openedAt:'2027-05-01T10:00:00.000Z'}};
 const r=(await ueCall(url,ue.tokens.alphaInstall,'/v1/command',{business:'alpha',operation:'bridge.event',key:id,input:e})).body;
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,expected:1},'cfg-a-5')).status,200);
 assert.deepEqual(await ue.bridge.sendWebhook({tenant:'growthfinal',business:'alpha',id:'webhook-'+r.alert,data:{alert:r.alert,event:'alert.opened'}},ue.tokens.worker,{targets:{},network:null}),{skipped:'no webhook'});
 // With the target still set but not configured on this server, the worker refuses instead of pretending.
 assert.equal((await set(ue.tokens.alphaManager,'alpha',{...base,expected:2,webhook:'ops-relay'},'cfg-a-6')).status,200);
 await assert.rejects(ue.bridge.sendWebhook({tenant:'growthfinal',business:'alpha',id:'webhook-x2',data:{alert:r.alert,event:'alert.opened'}},ue.tokens.worker,{targets:{},network:null}),{code:'destination_denied'});
});

test('operator target settings and the network policy refuse unsafe destinations',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ue-hook-cfg-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 writeFileSync(join(dir,'good.json'),JSON.stringify({secret:SECRET}),{mode:0o600});
 writeFileSync(join(dir,'short.json'),JSON.stringify({secret:'short'}),{mode:0o600});
 const ok=await webhookTargets(dir,{alertWebhooks:{relay:{url:'https://hooks.example.test/ue',secretFile:'good.json',businesses:['alpha'],label:'Relay'}}});
 assert.deepEqual(ok.public,{relay:{businesses:['alpha'],label:'Relay'}},'businesses never see the URL or secret');
 assert.equal(JSON.stringify(ok.public).includes(SECRET),false);
 for(const [t2,why] of [[{url:'https://user:pw@hooks.example.test/ue',secretFile:'good.json',businesses:['alpha']},'credentials in the URL'],[{url:'https://hooks.example.test/ue#x',secretFile:'good.json',businesses:['alpha']},'fragment'],[{url:'https://hooks.example.test/ue',secretFile:'short.json',businesses:['alpha']},'short secret'],[{url:'https://hooks.example.test/ue',secretFile:'good.json'},'no businesses']])
  await assert.rejects(webhookTargets(dir,{alertWebhooks:{relay:t2}}),{code:'invalid_configuration'},why);
 const policy=new NetworkPolicy({allowHosts:['hooks.example.test']});
 for(const u of ['https://other.example.test/x','http://hooks.example.test/x','http://127.0.0.1:8080/x','https://169.254.169.254/latest'])
  await assert.rejects(policy.send(u,{method:'POST',body:Buffer.from('{}')}),{code:'destination_denied'},u);
});
