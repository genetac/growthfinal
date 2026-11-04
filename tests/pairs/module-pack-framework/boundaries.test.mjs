import test from 'node:test';
import assert from 'node:assert/strict';
import {adminHandlers,publicHandlers} from '../../../client-runtime-adapters/kernel/node/http.ts';
import {ModuleError,lines,requestKey} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {clientModulePackIds,clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {build} from '../../helpers/standalone-crm.mjs';

const calls=[];
const api={module:'probe',permission:'orders',
 queries:{list:{run:()=>({items:[1]})},secret:{owner:true,run:()=>({secret:true})},fail:{run:()=>{throw new ModuleError('not_found','Missing.');}},crash:{run:()=>{throw Error('/home/secret/path leaked');}}},
 commands:{add:{fields:['value'],run:(ctx,b)=>{calls.push([ctx.actor,b]);return {ok:true};}},wipe:{owner:true,fields:['id'],run:()=>({wiped:true})}},
 publicQueries:{open:{run:()=>({open:true})}},publicCommands:{send:{fields:['text'],run:(ctx,b)=>({got:b,actor:ctx.actor})}},
 ui:{title:'Probe',intro:'',views:[],forms:[]}};
const deps=(o={})=>({store:()=>({}),requireClientModule:()=>o.disabled?Response.json({error:'disabled'},{status:404}):null,can:async()=>o.authorized??true,isAdmin:async()=>o.owner??true,cmsActor:async()=>'staff-1',limit:o.limit});
const get=q=>new Request('https://c.test/api/admin/probe?query='+q);
const post=(body,origin='https://c.test',type='application/json')=>new Request('https://c.test/api/admin/probe',{method:'POST',headers:{'content-type':type,...(origin?{origin}:{})},body:typeof body==='string'?body:JSON.stringify(body)});

test('admin handlers enforce module, sign-in, owner, origin, field allow-lists and never leak internal errors',async()=>{
 assert.equal((await adminHandlers(api,deps({disabled:true})).GET(get('list'))).status,404);
 assert.equal((await adminHandlers(api,deps({authorized:false})).GET(get('list'))).status,401);
 const staff=adminHandlers(api,deps({owner:false}));
 assert.equal((await staff.GET(get('list'))).status,200);assert.equal((await staff.GET(get('secret'))).status,403);
 assert.equal((await staff.POST(post({action:'wipe',id:'x'}))).status,403);
 assert.deepEqual(await (await staff.GET(get('ui'))).json(),{ui:api.ui,owner:false});
 const owner=adminHandlers(api,deps());
 assert.equal((await owner.GET(get('nope'))).status,400);assert.equal((await owner.GET(get('fail'))).status,404);
 const crash=await owner.GET(get('crash'));assert.equal(crash.status,500);assert.doesNotMatch(await crash.text(),/secret/);
 assert.equal((await owner.POST(post({action:'add',value:1},'https://evil.test'))).status,403);
 assert.equal((await owner.POST(post({action:'add',value:1},null))).status,403);
 assert.equal((await owner.POST(post({action:'add',value:1,tenant:'b'}))).status,400);
 assert.equal((await owner.POST(post('{"action":"add"}','https://c.test','text/plain'))).status,415);
 assert.equal((await owner.POST(post(JSON.stringify({action:'add',value:'x'.repeat(40000)})))).status,413);
 assert.equal((await owner.POST(post({action:'add',value:1}))).status,200);assert.deepEqual(calls.at(-1),['staff-1',{action:'add',value:1}]);
});

test('public handlers apply the durable rate cap, honeypot and allow-list and act as the public',async()=>{
 let n=0;const pub=publicHandlers(api,deps({limit:()=>({limited:++n>2,retryAfterSec:7})})),req=b=>new Request('https://c.test/api/probe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
 assert.deepEqual(await (await pub.POST(req({action:'send',text:'hi',website:''}))).json(),{got:{action:'send',text:'hi'},actor:'public'});
 assert.equal((await pub.POST(req({action:'send',text:'hi',website:'bot.example'}))).status,400);
 const limited=await pub.POST(req({action:'send',text:'hi'}));assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'7');
 assert.equal((await publicHandlers(api,deps()).POST(req({action:'add',value:1}))).status,400,'admin commands are not public');
 assert.equal((await publicHandlers(api,deps()).GET(new Request('https://c.test/api/probe?query=list'))).status,400,'admin queries are not public');
 assert.equal((await publicHandlers(api,deps({disabled:true})).GET(new Request('https://c.test/api/probe?query=open'))).status,404);
});

test('kernel validators refuse malformed lines and keys; packs are absent unless selected and PHP refuses packs without a PHP twin',()=>{
 for(const bad of [[],[{description:'',quantity:1,unitMinor:1,taxBasisPoints:0}],[{description:'a',quantity:0,unitMinor:1,taxBasisPoints:0}],[{description:'a',quantity:1,unitMinor:-1,taxBasisPoints:0}],[{description:'a',quantity:1,unitMinor:1,taxBasisPoints:10001}],[{description:'a',quantity:1,unitMinor:1,taxBasisPoints:0,extra:1}]])assert.throws(()=>lines(bad));
 assert.throws(()=>requestKey('short'));assert.throws(()=>requestKey('has spaces in it!!'));
 const none=build('node',[]);assert.ok(!none.output.has('src/lib/growth-kernel.ts'));assert.equal(none.manifest.modulePacks,undefined);
 // Revision 2026-11-04: packs with a parity-tested PHP twin are covered by queue-packs-php and php-module-kit; the rest stay refused.
 for(const pack of clientModulePackMeta.filter(p=>!p.phpReady))assert.throws(()=>build('php',[pack.id]),/not yet implemented|PHP/i,pack.id);
 // Revision 2026-11-04 (all 38 packs have PHP twins): the builder guard is exercised by marking one pack as not PHP-ready.
 const probe=clientModulePackMeta.find(p=>p.id==='human-handoff'),ready=probe.phpReady;probe.phpReady=false;
 try{assert.throws(()=>build('php',['human-handoff']),/no verified PHP version/,'a pack without a PHP twin is still refused on PHP');}finally{probe.phpReady=ready;}
});
