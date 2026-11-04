import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from '../../helpers/standalone-crm.mjs';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';

test('the served PHP kit refuses missing sign-in, cross-origin writes, bad bodies, unknown modules and public floods',async t=>{
 const k=await servePhpClient(t,['human-handoff']);
 assert.equal((await k.call('/api/admin/human-handoff?query=list',{owner:false})).status,401);
 assert.equal((await k.call('/api/admin/human-handoff',{method:'POST',owner:false,body:{action:'create',title:'x',data:{customerName:'a',message:'b'}}})).status,401);
 const cross=await k.call('/api/admin/human-handoff',{method:'POST',body:{action:'create',title:'x',data:{customerName:'a',message:'b'}},headers:{origin:'https://evil.test'}});assert.equal(cross.status,403);
 assert.equal((await k.call('/api/admin/human-handoff',{method:'POST',body:'{"action":'})).status,400);
 assert.equal((await k.call('/api/admin/human-handoff',{method:'POST',body:{action:'create',title:'x',data:{customerName:'a',message:'b'},colour:'red'}})).status,400);
 assert.equal((await k.call('/api/admin/human-handoff',{method:'POST',body:JSON.stringify({action:'note',id:'x',body:'y'.repeat(40_000)})})).status,413);
 const stale=await k.call('/api/admin/human-handoff',{method:'POST',body:{action:'create',title:'x',data:{customerName:'a',message:'b'}}});
 assert.equal((await k.call('/api/admin/human-handoff',{method:'POST',body:{action:'update',id:stale.body.id,title:'y',data:{customerName:'a',message:'b'},revision:5}})).body.code,'stale_revision');
 assert.equal((await k.call('/api/admin/citations?query=list')).status,404,'a pack that was not selected has no route');
 assert.equal((await k.call('/api/admin/human-handoff?query=bogus')).status,400);
 const crash=await k.call('/api/admin/human-handoff?query=item&id=missing');assert.equal(crash.status,404);assert.doesNotMatch(JSON.stringify(crash.body),/\.php|Stack|#\d/);
 const statuses=[];for(let i=0;i<22;i++)statuses.push((await k.call('/api/human-handoff',{method:'POST',owner:false,body:{action:'submit',data:{customerName:'Bo',message:'Hi'},requestKey:'kit-burst-'+String(i).padStart(12,'0')}})).status);
 assert.ok(statuses.includes(429),'the public rate cap applies on the real host: '+statuses.join(','));
 assert.equal((await k.call('/api/human-handoff',{method:'POST',owner:false,body:{action:'submit',data:{customerName:'Bo',message:'Hi'},requestKey:'kit-trap-000000000001',website:'http://spam.test'}})).status,429,'still limited within the minute');
});
// Revision 2026-11-04: every pack now has a parity-tested PHP twin, so the refusal is exercised by marking one pack as not PHP-ready.
test('a PHP client is refused for any selected pack that has no parity-tested PHP twin',()=>{
 assert.deepEqual(clientModulePackMeta.filter(p=>!p.phpReady).map(p=>p.id),[],'all packs ship a PHP twin');
 const probe=clientModulePackMeta.find(p=>p.id==='expenses'),ready=probe.phpReady;probe.phpReady=false;
 try{assert.throws(()=>build('php',['expenses']),/PHP/i);assert.throws(()=>build('php',['human-handoff','expenses']),/PHP/i,'one unready pack blocks the whole PHP build');}
 finally{probe.phpReady=ready;}
});
