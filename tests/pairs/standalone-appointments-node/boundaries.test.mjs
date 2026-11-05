import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from '../../helpers/standalone-crm.mjs';
import {fixture,request,configure,customer} from './helpers.mjs';

test('disabled modules, missing sign-in, staff limits and forged origins are refused at the server',async t=>{
 const {route}=fixture(t),admin=route('src/app/api/admin/appointments/route.ts');await configure(admin);
 assert.equal((await route('src/app/api/appointments/route.ts',{enabled:false}).GET(request('/api/appointments'))).status,404);
 assert.equal((await route('src/app/api/appointments/book/route.ts',{enabled:false}).POST(request('/api/appointments/book',{action:'view',requestKey:'k'.repeat(32)}))).status,404);
 assert.equal((await route('src/app/api/admin/appointments/route.ts',{authorized:false}).GET(request('/api/admin/appointments'))).status,401);
 const staff=route('src/app/api/admin/appointments/route.ts',{owner:false});
 for(const body of [{action:'save-settings',revision:1,settings:{}},{action:'erase',id:'x'},{action:'export',email:'a@b.cd'}])assert.equal((await staff.POST(request('/api/admin/appointments',body))).status,403,body.action);
 assert.equal((await admin.POST(request('/api/admin/appointments',{action:'cancel',id:'x',revision:1},'https://evil.test'))).status,403);
 assert.equal((await admin.POST(request('/api/admin/appointments',{action:'cancel',id:'x',revision:1},null))).status,403);
 assert.equal((await admin.POST(request('/api/admin/appointments',{action:'drop-table'}))).status,400);
 assert.equal((await admin.POST(request('/api/admin/appointments',{action:'cancel',id:'x',revision:1,tenant:'other'}))).status,400,'unexpected fields are refused');
});

test('public booking refuses honeypots, smuggled fields, oversized bodies and taken slots without leaking internals',async t=>{
 const {route}=fixture(t),admin=route('src/app/api/admin/appointments/route.ts'),book=route('src/app/api/appointments/book/route.ts'),reader=route('src/app/api/appointments/route.ts');
 const {from}=await configure(admin),{slots}=await (await reader.GET(request('/api/appointments?service=consult&from='+from+'&days=1'))).json();
 const payload={serviceId:'consult',resourceId:'room-1',start:slots[0].start,requestKey:'a'.repeat(32),customer};
 assert.equal((await book.POST(request('/api/appointments/book',{...payload,website:'spam.example'}))).status,400);
 assert.equal((await book.POST(request('/api/appointments/book',{...payload,state:'confirmed'}))).status,400);
 assert.equal((await book.POST(new Request('https://client.test/api/appointments/book',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'}))).status,415);
 assert.equal((await book.POST(new Request('https://client.test/api/appointments/book',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...payload,customer:{...customer,note:'x'.repeat(9000)}})}))).status,413);
 assert.equal((await book.POST(request('/api/appointments/book',payload))).status,200);
 const taken=await book.POST(request('/api/appointments/book',{...payload,requestKey:'b'.repeat(32)}));assert.equal(taken.status,409);assert.equal((await taken.json()).code,'slot_taken');
 const odd=await book.POST(request('/api/appointments/book',{...payload,requestKey:'c'.repeat(32),start:'not-a-time'}));assert.equal(odd.status,400);assert.ok(!JSON.stringify(await odd.json()).includes('at '),'no stack trace');
 assert.equal((await reader.GET(request('/api/appointments?service=consult&from=bad&days=1'))).status,400);
});

test('unselected packages omit appointment files, and a PHP kit ships the PHP twin instead of Node routes',()=>{
 const none=build('node',[]);for(const path of ['public/appointments.html','src/app/api/appointments/book/route.ts','src/lib/growth-appointments-store.ts'])assert.ok(!none.output.has(path),path);
 const intake=build('node',['intake']);assert.ok(!intake.output.has('public/appointments.html'));assert.doesNotMatch(intake.text('src/app/page.tsx'),/appointments\.html/);
 // Revision 2026-11-04: PHP appointments now exist (PHP twin, tests/pairs/appointments-php), so the PHP kit ships them instead of refusing.
 const php=build('php',['appointments']);assert.ok(php.output.has('almachaab-app/src/Growth/Appointments.php')&&php.output.has('public_html/appointments.html'));assert.ok(!php.output.has('src/app/api/appointments/book/route.ts'),'no Node route in a PHP kit');
});
