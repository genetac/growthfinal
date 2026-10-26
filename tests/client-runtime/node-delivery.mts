/** Copy to a fresh extracted Node kit and run with its tsx + Prisma stack.
 * Only notification transports are replaced; SQL, CAS, leases and API outcome
 * signing use the actual shipped runtime. Never run against a customer DB. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync as readFixture,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
const scratch=mkdtempSync(join(tmpdir(),'growth-delivery-contract-'));
process.env.DATABASE_URL='file:'+join(scratch,'controlled.db');process.env.APP_SECRET_KEY=randomBytes(32).toString('hex');
const seed=new DatabaseSync(join(scratch,'controlled.db'));seed.exec(readFixture(new URL('./db/seed.sql',import.meta.url),'utf8'));seed.close();
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) {
  if(context.parentURL?.endsWith('/src/lib/client-outbox.ts') && /(?:^|\/)(?:mail|push)(?:\.ts)?$/.test(specifier))
    return {url:new URL('./delivery-ports.mjs',import.meta.url).href,shortCircuit:true};
  return next(specifier,context);
}});
const {db}=await import('./src/lib/db');
const {drainClientOutbox:drain,resolveClientOutbox:resolve,listClientOutbox:list}=await import('./src/lib/client-outbox');
const {getSettings}=await import('./src/lib/settings');
assert.equal(await db.order.count(),0,'Use a fresh synthetic database, never a customer database.');
assert.equal(await db.setting.count({where:{key:{startsWith:'outbox:'}}}),0);
process.env.SITE_URL='https://client.example.test';
delete process.env.GROWTH_OS_OUTCOME_ORIGIN;delete process.env.GROWTH_OS_OUTCOME_TOKEN;delete process.env.GROWTH_OS_BUSINESS_ID;
const order=await db.order.create({data:{id:'delivery-fixture',number:'DELIVERY-TEST',type:'pickup',customerName:'Synthetic',phone:'+37060000000',email:'synthetic@example.test',total:5}});
const checks:string[]=[];
const harness={calls:[] as string[],send:async (_channel:string):Promise<Record<string,unknown>>=>({ok:true,state:'delivered',receiptId:'controlled-receipt'})};
(globalThis as typeof globalThis & {deliveryHarness:typeof harness}).deliveryHarness=harness;
const key='outbox:created:'+order.id;
async function put(value:unknown,target=key){await db.setting.upsert({where:{key:target},create:{key:target,value:typeof value==='string'?value:JSON.stringify(value)},update:{value:typeof value==='string'?value:JSON.stringify(value)}});}
async function read(target=key){return JSON.parse((await db.setting.findUniqueOrThrow({where:{key:target}})).value);}
async function reset(){await db.setting.deleteMany({where:{key:{startsWith:'outbox'}}});await db.pushSubscription.deleteMany();harness.calls=[];harness.send=async()=>({ok:true,state:'delivered',receiptId:'controlled-receipt'});}
const job=(effects?:Record<string,unknown>)=>({kind:'created',orderId:order.id,state:'pending',attempts:0,...effects?{effects}:{}});
const pending=()=>({state:'pending',attempts:0});
const past='2000-01-01T00:00:00.000Z';
async function due(){const value=await read();delete value.nextAttemptAt;for(const effect of Object.values(value.effects||{}) as Array<{nextAttemptAt?:string}>)delete effect.nextAttemptAt;await put(value);}

await put('{broken');await getSettings();await drain();assert.equal((await read()).kind,'quarantined');
assert.equal(JSON.parse((await db.setting.findFirstOrThrow({where:{key:{startsWith:'outbox-quarantine:'}}})).value).rawValue,'{broken');
assert.ok(!JSON.stringify(await list()).includes('rawValue'));checks.push('malformed JSON isolated; private bytes retained; settings unaffected');
await reset();
for(const id of ['one','two'])await db.pushSubscription.create({data:{id,endpoint:'https://push.example.test/'+id,p256dh:'controlled',auth:'controlled',audience:'owner'}});
harness.send=async channel=>channel==='restaurant'?{ok:false,state:'pending',error:'temporary rejection'}:channel==='push:two'?{ok:false,state:'uncertain',error:'unknown acceptance'}:{ok:true,state:'delivered',receiptId:'accepted'};
await put(job());await drain();let saved=await read();assert.equal(saved.state,'uncertain');assert.equal(saved.effects.customer.state,'delivered');assert.equal(saved.effects.restaurant.attempts,1);
harness.calls=[];harness.send=async()=>({ok:true,state:'delivered',receiptId:'accepted'});await due();await drain();assert.deepEqual(harness.calls,['restaurant']);
assert.equal((await read()).state,'uncertain');await assert.rejects(resolve(key,'retry','reviewed provider',''));await resolve(key,'acknowledge','Provider confirmed no further action','push:two','staff:fixture');
assert.equal((await read()).state,'complete');assert.equal((await read()).effects['push:two'].state,'skipped');
assert.equal(JSON.parse((await db.setting.findFirstOrThrow({where:{key:{startsWith:'outbox-review:'}}})).value).actor,'staff:fixture');checks.push('partial success preserved; recipient retry; unknown send requires audited review');
await reset();harness.send=async()=>({ok:false,state:'pending'});await put(job({customer:pending()}));
for(let i=0;i<7;i++){await due();await drain();}assert.equal(harness.calls.length,5);assert.equal((await read()).effects.customer.state,'failed');checks.push('five-attempt ceiling');
await reset();harness.send=async()=>({ok:false,error:'email-disabled'});await put(job({customer:pending()}));
for(let i=0;i<7;i++){await due();await drain();}saved=await read();assert.equal(saved.state,'waiting');assert.equal(saved.effects.customer.attempts,0);assert.ok(saved.nextAttemptAt);checks.push('missing configuration waits without exhausting attempts');
await reset();await put({...job({customer:{state:'running',attempts:1},restaurant:pending()}),state:'running',startedAt:past,leaseUntil:past});await drain();
assert.equal((await read()).effects.customer.state,'uncertain');await drain();assert.deepEqual(harness.calls,['restaurant']);checks.push('expired send becomes uncertain; independent recipient continues');
await reset();await put({...job({customer:pending()}),state:'running',leaseUntil:new Date(Date.now()+600000).toISOString()});await assert.rejects(resolve(key,'retry','reviewed provider','customer'));await drain();assert.equal(harness.calls.length,0);checks.push('live lease blocks sends and manual mutation');
await reset();await put(job({customer:pending()}));
await db.$executeRawUnsafe(`CREATE TRIGGER reject_delivery_receipt BEFORE UPDATE ON Setting WHEN NEW.key='${key}' AND NEW.value LIKE '%"state":"delivered"%' BEGIN SELECT RAISE(ABORT,'controlled receipt failure'); END`);
await drain();assert.equal((await read()).effects.customer.state,'uncertain');await db.$executeRawUnsafe('DROP TRIGGER reject_delivery_receipt');await due();await drain();assert.equal(harness.calls.length,1);checks.push('provider accepted / DB receipt failure never auto-resends');
await reset();await put(job({customer:pending()}));harness.send=async()=>{const value=await read();value.state='uncertain';value.leaseToken='replacement-holder';value.effects.customer.state='uncertain';await put(value);return {ok:true,state:'delivered'};};
await drain();saved=await read();assert.equal(saved.leaseToken,'replacement-holder');assert.equal(saved.effects.customer.state,'uncertain');checks.push('stale worker cannot overwrite replacement holder');
await reset();await put({...job(),state:'complete',results:{customer:{ok:true},restaurant:{ok:false,error:'unknown'}}});await drain();saved=await read();assert.equal(saved.effects.customer.state,'delivered');assert.equal(saved.effects.restaurant.state,'uncertain');assert.equal(harness.calls.length,0);checks.push('historical false completion exposed without blind replay');
await reset();await put({...job(),state:'uncertain'});assert.equal((await list())[0].effects[0].canRetry,false);await assert.rejects(resolve(key,'retry','Reviewed legacy provider','legacy-unknown'));await resolve(key,'acknowledge','Reviewed legacy provider, closed','legacy-unknown','staff:fixture');assert.equal((await read()).state,'complete');assert.equal(harness.calls.length,0);checks.push('legacy unknown send can be reviewed without granting replay');
await reset();
for(let i=0;i<120;i++)await put({...job({customer:pending()}),state:i%2?'waiting':'running',startedAt:new Date().toISOString(),leaseUntil:new Date(Date.now()+600000).toISOString(),nextAttemptAt:new Date(Date.now()+600000).toISOString()},'outbox:future:'+i);
await put(job({customer:pending()}));await drain(1);assert.equal((await read()).state,'complete');assert.deepEqual(harness.calls,['customer']);checks.push('future jobs and active leases do not starve ready work');
await reset();await put({...job(),orderId:'missing-order'});await drain();saved=await read();assert.equal(saved.state,'failed');assert.equal((await list())[0].effects[0].id,'initialization');await resolve(key,'retry','Order was restored by operator','initialization','staff:fixture');assert.equal((await read()).state,'pending');checks.push('safe preparation failure visible and explicitly recoverable');
await reset();await put({kind:'outcome-paid',orderId:order.id,state:'running',attempts:1,leaseUntil:past,effects:{outcome:{state:'running',attempts:1}}});await drain();assert.equal((await read()).effects.outcome.state,'pending');await drain();assert.equal((await read()).state,'waiting');checks.push('idempotent outcome recovery; legacy PHP kind normalized');
await reset();await put(job({customer:pending()}));harness.send=async()=>{await drain();return {ok:true,state:'delivered'};};await drain();assert.equal(harness.calls.length,1);assert.equal((await read()).state,'complete');checks.push('concurrent drain respects persisted parent lease');
await reset();
process.env.GROWTH_OS_OUTCOME_ORIGIN='https://growth.example.test';process.env.GROWTH_OS_OUTCOME_TOKEN='gos_test.fixture.fixture-secret';process.env.GROWTH_OS_BUSINESS_ID='fixture-business';
const realFetch=globalThis.fetch,keys:string[]=[];globalThis.fetch=async(_url:Parameters<typeof fetch>[0],init:RequestInit={})=>{keys.push(new Headers(init.headers).get('Idempotency-Key')||'');return Response.json({error:{code:'operation_review_required'}},{status:409});};
await put({kind:'outcome',sourceKind:'paid',orderId:order.id,state:'pending',attempts:0});await drain();assert.equal((await read()).state,'uncertain');await drain();assert.equal(keys.length,1);
await resolve(key,'retry','Original outcome was reconciled','outcome','staff:fixture');globalThis.fetch=async(_url:Parameters<typeof fetch>[0],init:RequestInit={})=>{keys.push(new Headers(init.headers).get('Idempotency-Key')||'');return Response.json({data:{id:'controlled-outcome-receipt'}});};await drain();assert.equal((await read()).state,'complete');assert.equal((await read()).effects.outcome.receiptId,'controlled-outcome-receipt');assert.equal(keys[0],keys[1]);globalThis.fetch=realFetch;checks.push('actual signed API review response stops replay; explicit retry retains stable operation key');
await reset();await db.order.delete({where:{id:order.id}});
console.log(JSON.stringify({runtime:'actual Node + Prisma + isolated SQLite; controlled notification ports',status:'PASS',checks}));await db.$disconnect();rmSync(scratch,{recursive:true,force:true});
