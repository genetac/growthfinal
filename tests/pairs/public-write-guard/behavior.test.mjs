import {migratedD1} from '../../helpers/migrated-d1.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim=migratedD1();
const {publicWriteRule,guardPublicWrite,purgeExpiredRateLimits,TURNSTILE_VERIFY_URL}=await import('../../../lib/public-write-guard.ts');
const at=new Date('2026-12-01T10:00:05.000Z');
const post=(path,headers={})=>new Request('https://growth.example'+path,{method:'POST',headers:{'cf-connecting-ip':'203.0.113.5',...headers}});
const source=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');

test('every unauthenticated write has a rule, and the costly ones need the bot check',()=>{
  const token='a'.repeat(48);
  const rules={'/api/welcome-intake':true,'/api/welcome-upload':false,'/api/website-assessment/public':true,'/api/orders/submit':true,
    [`/api/client-plan/${token}/request`]:true,'/api/proposals/respond':false,'/api/dossier/abc/feedback':false,'/api/analytics/events':false};
  for(const [path,turnstile] of Object.entries(rules)){
    const rule=publicWriteRule('POST',path);
    assert.ok(rule,path);assert.equal(rule.turnstile,turnstile,path);assert.ok(rule.perMinute>0&&rule.perHour>=rule.perMinute,path);
  }
});

test('a client is refused with Retry-After after its per-minute allowance',async()=>{
  const rule=publicWriteRule('POST','/api/welcome-intake');
  for(let i=0;i<rule.perMinute;i++){
    const result=await guardPublicWrite({request:post('/api/welcome-intake'),db:shim,turnstileSecret:'',at});
    assert.deepEqual(result,{ok:true,counted:true},'hit '+(i+1));
  }
  const refused=await guardPublicWrite({request:post('/api/welcome-intake'),db:shim,turnstileSecret:'',at});
  assert.equal(refused.ok,false);assert.equal(refused.status,429);assert.equal(refused.code,'rate_limited');assert.equal(refused.retryAfter,55);
  const next=await guardPublicWrite({request:post('/api/welcome-intake'),db:shim,turnstileSecret:'',at:new Date('2026-12-01T10:01:01.000Z')});
  assert.equal(next.ok,true,'the next minute opens again');
});

test('raw client addresses are never stored',()=>{
  const rows=shim.sqlite.prepare('SELECT * FROM public_rate_limits').all();
  assert.ok(rows.length>0);
  assert.ok(!JSON.stringify(rows).includes('203.0.113.5'));
  for(const row of rows)assert.match(row.bucket_key,/^welcome-intake:[0-9a-f]{40}$/);
});

test('a configured bot check verifies the token with Cloudflare',async()=>{
  const sent=[];
  const fetcher=async(url,init)=>{sent.push({url,body:Object.fromEntries(init.body)});return Response.json({success:true});};
  const result=await guardPublicWrite({request:post('/api/orders/submit',{'x-turnstile-token':'tok.en-1'}),db:shim,turnstileSecret:'secret-x',fetcher,at});
  assert.equal(result.ok,true);
  assert.deepEqual(sent,[{url:TURNSTILE_VERIFY_URL,body:{secret:'secret-x',response:'tok.en-1',remoteip:'203.0.113.5'}}]);
});

test('expired counters are purged',async()=>{
  await purgeExpiredRateLimits(shim,new Date('2026-12-01T13:00:00.000Z'));
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) AS n FROM public_rate_limits').get().n,0);
});

test('the worker guards public writes and the forms send the token',()=>{
  const worker=source('worker/index.ts');
  assert.match(worker,/authPolicy === 'capability' \|\| authPolicy === 'public'[\s\S]{0,200}guardPublicWrite/);
  assert.match(worker,/\['rate-limit-purge'/);
  for(const form of ['app/welcome/welcome-experience.tsx','app/client-plan/[token]/client-plan-order.tsx','app/grow/[token]/order-form.tsx','app/admin/website-plan-builder.tsx']){
    const text=source(form);
    assert.match(text,/useBotCheck\(\)/,form);assert.match(text,/bot\.headers\(\)/,form);assert.match(text,/bot\.reset\(\)/,form);assert.match(text,/bot\.widget/,form);
  }
  assert.match(source('app/layout.tsx'),/GROWTH_OS_TURNSTILE_SITE_KEY/);
  assert.doesNotMatch(source('app/layout.tsx'),/TURNSTILE_SECRET/,'the secret never reaches a page');
});
