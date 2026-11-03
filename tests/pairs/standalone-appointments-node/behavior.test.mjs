import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {clientAppointmentsSources,clientAppointmentsSourceSha256} from '../../../lib/client-appointments-source.generated.ts';
import {validatePresentationSelection} from '../../../lib/client-presentation.ts';
import {fixture,request,configure,customer} from './helpers.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');

test('the Node appointments-only package contains the standalone workflow and nothing it does not need',t=>{
 const {generated}=fixture(t),enabled=generated.manifest.enabledModules;
 assert.ok(enabled.includes('appointments'));for(const id of ['crm','loyalty','intake','accounts','email','pickup','payments'])assert.ok(!enabled.includes(id),id);
 for(const [path,content] of Object.entries(clientAppointmentsSources))assert.equal(generated.text(path),content,path);
 assert.equal(generated.manifest.appointmentsSource.sha256,clientAppointmentsSourceSha256);
 const log=JSON.parse(generated.text('CLIENT-SOURCE-CHANGES.json'));assert.equal(log.added.find(row=>row.path==='public/appointments.html').sha256,hash(generated.output.get('public/appointments.html')));
 assert.ok(validatePresentationSelection({runtime:'node',modules:[],solutionIds:['appointments']}).modules.includes('appointments'));
 assert.match(generated.text('src/app/page.tsx'),/appointments\.html/);assert.match(generated.text('CLIENT-ACCEPTANCE.md'),/Appointments:/);
 for(const name of ['public/appointments.html','public/appointments-admin.html']){const script=generated.text(name).match(/<script>([\s\S]*)<\/script>/)[1];assert.doesNotThrow(()=>new Function(script),name);}
 execFileSync(process.execPath,['scripts/generate-client-appointments-source.mjs','--check']);
});

test('owner configures; the public books once, views and cancels by key; staff reschedule; owner exports and erases',async t=>{
 const {route}=fixture(t),admin=route('src/app/api/admin/appointments/route.ts'),reader=route('src/app/api/appointments/route.ts'),book=route('src/app/api/appointments/book/route.ts');
 const {from}=await configure(admin);
 const catalogue=await (await reader.GET(request('/api/appointments'))).json();
 assert.deepEqual(catalogue.catalogue.services,[{id:'consult',title:'Consultation',durationMin:60,resources:[{id:'room-1',name:'Room 1'}]}]);
 const {slots}=await (await reader.GET(request('/api/appointments?service=consult&from='+from+'&days=1'))).json();
 assert.equal(slots.length,19);assert.equal(slots[0].local.time,'08:00');assert.ok(!('customer' in slots[0]));
 const payload={serviceId:'consult',resourceId:'room-1',start:slots[0].start,requestKey:'k'.repeat(32),customer,website:''};
 const first=await (await book.POST(request('/api/appointments/book',payload))).json(),retry=await (await book.POST(request('/api/appointments/book',payload))).json();
 assert.equal(first.created,true);assert.deepEqual(retry,{id:first.id,created:false,state:'confirmed'});
 const viewed=await (await book.POST(request('/api/appointments/book',{action:'view',requestKey:'k'.repeat(32)}))).json();assert.equal(viewed.booking.customer.name,'Ada');
 const staff=route('src/app/api/admin/appointments/route.ts',{owner:false});
 const calendar=await (await staff.GET(request('/api/admin/appointments?from='+from+'T00:00:00.000Z&to='+from+'T23:59:59.000Z'))).json();
 assert.equal(calendar.bookings.length,1);assert.equal(calendar.bookings[0].customer.email,'ada@example.test');
 const moved=await staff.POST(request('/api/admin/appointments',{action:'reschedule',id:first.id,resourceId:'room-1',start:slots[4].start,revision:1}));assert.equal(moved.status,200);
 const exported=await (await admin.POST(request('/api/admin/appointments',{action:'export',email:'ADA@example.test'}))).json();assert.equal(exported.bookings[0].start,slots[4].start);
 assert.equal((await book.POST(request('/api/appointments/book',{action:'cancel',requestKey:'k'.repeat(32)}))).status,200);
 assert.equal((await admin.POST(request('/api/admin/appointments',{action:'erase',id:first.id}))).status,200);
 assert.equal((await book.POST(request('/api/appointments/book',{action:'view',requestKey:'k'.repeat(32)}))).status,404);
 assert.equal((await book.POST(request('/api/appointments/book',payload))).status,409,'an erased key cannot be replayed into a new booking');
});
