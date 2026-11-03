import test from 'node:test';
import assert from 'node:assert/strict';
import {queuePack} from './helpers.mjs';
import {key} from '../../helpers/module-pack.mjs';

test('support inbox: a public request is assigned, escalated and resolved; web is the default channel',async t=>{
 const q=queuePack(t,'human-handoff'),staff=q.admin({owner:false});
 const r=await q.ok(q.pub(),{action:'submit',data:{customerName:'Ada',email:'ada@example.test',message:'My order is late',category:'order'},requestKey:key()});
 const item=(await q.query(staff,'item',{id:r.id})).body.item;assert.equal(item.data.channel,'web');assert.equal(item.title,'My order is late');
 await q.assign(staff,item,'sam');assert.equal((await q.move(staff,item,'assigned')).status,200);await q.move(staff,item,'escalated');await q.move(staff,item,'resolved');
 assert.deepEqual((await q.query(staff,'list',{open:'1'})).body.items,[]);
});
test('feedback: a response is written before it is marked responded',async t=>{
 const q=queuePack(t,'reputation'),staff=q.admin({owner:false});
 const r=await q.ok(q.pub(),{action:'submit',data:{rating:2,comment:'Slow service',email:'bo@example.test',consentToContact:true},requestKey:key()});
 const item=(await q.query(staff,'item',{id:r.id})).body.item;assert.equal(item.title,'Feedback 2/5');
 await q.move(staff,item,'responding');await q.update(staff,item,item.title,{...item.data,response:'Sorry — we have added a second barista on weekends.'});
 assert.equal((await q.move(staff,item,'responded')).status,200);
});
test('expenses: staff claim, owner approves and reimburses; a confirmed duplicate is allowed',async t=>{
 const q=queuePack(t,'expenses'),staff=q.admin({owner:false,actor:'sam'}),owner=q.admin();
 const claim={amountMinor:4599,currency:'EUR',vendor:'Train',spentOn:'2026-11-02',category:'travel',receiptRef:'R-1'};
 const c=await q.create(staff,'Trip to Vilnius',claim);const item={id:c.id,revision:1};
 await q.move(owner,item,'approved');await q.move(owner,item,'reimbursed');
 await q.create(staff,'Return trip',{...claim,receiptRef:'R-2',confirmDuplicate:true});
 assert.deepEqual((await q.query(owner,'summary')).body.totals,{reimbursed:{EUR:4599},submitted:{EUR:4599}});
});
test('offboarding: the standard checklist closes access tasks only with evidence',async t=>{
 const q=queuePack(t,'staff-onboarding'),owner=q.admin();
 const tasks=await q.ok(owner,{action:'start-flow',person:'Jonas',flow:'offboarding',startDate:'2026-11-30'});assert.equal(tasks.length,4);
 const list=(await q.query(owner,'list')).body.items;const access=list.find(i=>i.data.revokesAccess);assert.equal(access.priority,3);
 await q.update(owner,access,access.title,{...access.data,evidence:'Owner removed role in staff settings on 30 Nov'});
 assert.equal((await q.move(owner,access,'done')).status,200);
});
test('listings: verified only when the listing matches the confirmed identity',async t=>{
 const q=queuePack(t,'citations'),owner=q.admin();
 await q.ok(owner,{action:'confirm-identity',identity:{name:'Sample Studio',address:'Laisvės al. 1, Kaunas',phone:'+370 600 00000'}});
 const c=await q.create(owner,'Directory A',{directory:'Directory A'});const item={id:c.id,revision:1};await q.move(owner,item,'submitted');
 await q.update(owner,item,'Directory A',{directory:'Directory A',listingUrl:'https://dir.example/sample',listedName:'SAMPLE STUDIO',listedAddress:'Laisvės al. 1, Kaunas',listedPhone:'+370 600 00000',evidence:'Checked 3 Nov'});
 assert.equal((await q.move(owner,item,'verified')).status,200);
});
test('content: owner approval needs checked claims; publication needs a link',async t=>{
 const q=queuePack(t,'content-program'),owner=q.admin(),staff=q.admin({owner:false});
 const c=await q.create(staff,'Winter menu article',{destination:'website-article',draftLink:'https://docs.example/draft',evidence:'Menu approved 1 Nov',claimsChecked:true});const item={id:c.id,revision:1};
 await q.move(staff,item,'drafting');await q.move(staff,item,'review');assert.equal((await q.move(staff,item,'approved')).status,403,'approval is the owner’s');
 await q.move(owner,item,'approved');await q.update(owner,item,'Winter menu article',{destination:'website-article',draftLink:'https://docs.example/draft',evidence:'Menu approved 1 Nov',claimsChecked:true,publishedLink:'https://sample.example/winter'});
 assert.equal((await q.move(staff,item,'published')).status,200);
});
test('profile changes: verified with evidence, then listed for recheck after 90 days',async t=>{
 let clock='2026-11-03T10:00:00.000Z';const q=queuePack(t,'local-seo',{clock:()=>clock}),owner=q.admin();
 const c=await q.create(owner,'Holiday hours',{platform:'google-business-profile',field:'special-hours',proposedValue:'24 Dec 10–14'});const item={id:c.id,revision:1};
 await q.move(owner,item,'approved');await q.move(owner,item,'applied');await q.update(owner,item,'Holiday hours',{platform:'google-business-profile',field:'special-hours',proposedValue:'24 Dec 10–14',evidence:'Profile shows new hours'});
 await q.move(owner,item,'verified');assert.deepEqual((await q.query(owner,'recheck')).body.items,[]);
 clock='2027-02-15T10:00:00.000Z';assert.equal((await q.query(owner,'recheck')).body.items.length,1);
});
test('follow-ups: service calls need no marketing permission; recorded permission allows marketing contact',async t=>{
 const q=queuePack(t,'customer-retention'),staff=q.admin({owner:false});
 const a=await q.create(staff,'Check new boiler',{customerName:'Ada',segment:'Installed this month',purpose:'service',channel:'phone'});assert.equal((await q.move(staff,{id:a.id,revision:1},'contacted')).status,200);
 const b=await q.create(staff,'Winter offer',{customerName:'Bo',email:'bo@example.test',segment:'No visit 90 days',purpose:'marketing',channel:'email',permissionRecorded:true});assert.equal((await q.move(staff,{id:b.id,revision:1},'contacted')).status,200);
 assert.deepEqual((await q.query(staff,'segments')).body.segments,{'Installed this month':{contacted:1},'No visit 90 days':{contacted:1}});
});
test('field jobs: scheduled, dispatched to an assignee, completed with confirmation, on the run sheet',async t=>{
 const q=queuePack(t,'field-service'),staff=q.admin({owner:false});
 const c=await q.create(staff,'Leaking tap',{customerName:'Ada',address:'Gedimino pr. 1',jobType:'Plumbing',scheduledDate:'2026-11-04',window:'09:00–12:00'});const item={id:c.id,revision:1};
 await q.move(staff,item,'scheduled');await q.assign(staff,item,'tomas');
 assert.equal((await q.query(staff,'run-sheet',{assignee:'tomas',date:'2026-11-04'})).body.items.length,1);
 await q.move(staff,item,'dispatched');await q.move(staff,item,'on_site');await q.update(staff,item,'Leaking tap',{customerName:'Ada',address:'Gedimino pr. 1',jobType:'Plumbing',scheduledDate:'2026-11-04',workDone:'Replaced washer',customerConfirmedBy:'Ada'});
 assert.equal((await q.move(staff,item,'completed')).status,200);
});
