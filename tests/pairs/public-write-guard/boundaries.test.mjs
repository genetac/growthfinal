import {migratedD1} from '../../helpers/migrated-d1.mjs';
import {createD1Shim} from '../../helpers/d1-shim.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const shim=migratedD1();
const {publicWriteRule,guardPublicWrite,verifyTurnstile,clientAddress}=await import('../../../lib/public-write-guard.ts');
const at=new Date('2026-12-01T10:00:00.000Z');
const post=(path,headers={},ip='198.51.100.7')=>new Request('https://growth.example'+path,{method:'POST',headers:{'cf-connecting-ip':ip,...headers}});
const never=async()=>{throw new Error('must not call Cloudflare');};

test('workspace routes and reads are not public writes',()=>{
  for(const [method,path] of [['POST','/api/business-cases'],['GET','/api/welcome-intake'],['POST','/api/welcome-intake/x'],['POST','/api/client-plan/short/request'],['PUT','/api/orders/submit']])
    assert.equal(publicWriteRule(method,path),null,method+' '+path);
});

test('a configured bot check fails closed',async()=>{
  const missing=await guardPublicWrite({request:post('/api/welcome-intake'),db:shim,turnstileSecret:'s',fetcher:never,at});
  assert.equal(missing.status,403);assert.equal(missing.code,'bot_check_required');
  const rejected=await guardPublicWrite({request:post('/api/welcome-intake',{'x-turnstile-token':'t'}),db:shim,turnstileSecret:'s',fetcher:async()=>Response.json({success:false,'error-codes':['invalid-input-response']}),at});
  assert.equal(rejected.code,'bot_check_failed');
  const down=await guardPublicWrite({request:post('/api/welcome-intake',{'x-turnstile-token':'t'}),db:shim,turnstileSecret:'s',fetcher:async()=>{throw new Error('network');},at});
  assert.equal(down.code,'bot_check_failed','an unreachable verifier is a refusal');
  const truthy=await guardPublicWrite({request:post('/api/welcome-intake',{'x-turnstile-token':'t'}),db:shim,turnstileSecret:'s',fetcher:async()=>Response.json({success:'true'}),at});
  assert.equal(truthy.ok,false,'only a boolean true passes');
});

test('malformed tokens are refused without calling Cloudflare',async()=>{
  for(const token of ['x'.repeat(2049),'has space','tab\there'])
    assert.equal((await verifyTurnstile({secret:'s',token,address:'local',fetcher:never})).code,'bot_check_failed');
});

test('without a configured secret only the rate limit applies, and upload never asks',async()=>{
  assert.equal((await guardPublicWrite({request:post('/api/website-assessment/public',{},'192.0.2.1'),db:shim,turnstileSecret:'',fetcher:never,at})).ok,true);
  assert.equal((await guardPublicWrite({request:post('/api/welcome-upload',{},'192.0.2.1'),db:shim,turnstileSecret:'s',fetcher:never,at})).ok,true);
});

test('the hourly limit holds across minutes and clients are counted apart',async()=>{
  const rule=publicWriteRule('POST','/api/website-assessment/public');
  let refused=null;
  for(let i=0;i<rule.perHour+1&&!refused;i++){
    const minute=new Date(Date.parse('2026-12-01T11:00:00.000Z')+Math.floor(i/rule.perMinute)*60_000);
    const result=await guardPublicWrite({request:post('/api/website-assessment/public',{},'192.0.2.50'),db:shim,turnstileSecret:'',at:minute});
    if(!result.ok)refused={i,result};
  }
  assert.equal(refused.i,rule.perHour);assert.equal(refused.result.status,429);
  assert.ok(refused.result.retryAfter>60,'retry after the hour, not the minute');
  const other=await guardPublicWrite({request:post('/api/website-assessment/public',{},'192.0.2.51'),db:shim,turnstileSecret:'',at:new Date('2026-12-01T11:20:00.000Z')});
  assert.equal(other.ok,true);
});

test('a missing counter table lets the request continue and says it was not counted',async()=>{
  const bare=createD1Shim();
  const result=await guardPublicWrite({request:post('/api/welcome-upload'),db:bare,turnstileSecret:'',at});
  assert.deepEqual(result,{ok:true,counted:false});
});

test('an unparseable client address header falls back to one shared local key',()=>{
  assert.equal(clientAddress(post('/x',{},'1.2.3.4, 5.6.7.8')),'local');
  assert.equal(clientAddress(post('/x',{},'<script>')),'local');
  assert.equal(clientAddress(post('/x',{},'2001:db8::1')),'2001:db8::1');
});
