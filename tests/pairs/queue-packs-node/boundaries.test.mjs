import test from 'node:test';
import assert from 'node:assert/strict';
import {queuePack,packs} from './helpers.mjs';
import {key} from '../../helpers/module-pack.mjs';

test('each queue pack refuses its own unsafe step',async t=>{
 const h=queuePack(t,'human-handoff'),hs=h.admin({owner:false});
 const hr=await h.create(hs,'Call',{customerName:'Ada',message:'Hi',channel:'phone'});assert.equal((await h.move(hs,{id:hr.id,revision:1},'assigned')).body.code,'invalid_state','assign before assigned');
 assert.equal((await h.call(h.pub(),{action:'submit',data:{customerName:'A',message:'x',channel:'phone'},requestKey:key()})).status,400,'the public cannot set staff fields');

 const r=queuePack(t,'reputation'),rs=r.admin({owner:false});
 const rr=await r.ok(r.pub(),{action:'submit',data:{rating:1,comment:'Bad',email:'c@example.test'},requestKey:key()});
 assert.match((await r.move(rs,{id:rr.id,revision:1},'responding')).body.error,/did not agree/);
 assert.equal((await r.call(r.pub(),{action:'submit',data:{rating:9,comment:'x'},requestKey:key()})).status,400);

 const e=queuePack(t,'expenses'),es=e.admin({owner:false,actor:'sam'});
 const claim={amountMinor:1000,currency:'EUR',vendor:'Shop',spentOn:'2026-11-02',category:'supplies'};const ec=await e.create(es,'Paper',claim);
 assert.equal((await e.call(es,{action:'create',title:'Paper again',data:claim})).body.code,'conflict');
 assert.equal((await e.call(es,{action:'create',title:'Bad',data:{...claim,currency:'EURO'}})).status,400);
 assert.equal((await e.move(es,{id:ec.id,revision:1},'approved')).status,403,'staff cannot approve');
 assert.equal((await e.query(es,'summary')).status,403);

 const o=queuePack(t,'staff-onboarding'),oo=o.admin();await o.ok(oo,{action:'start-flow',person:'Jonas',flow:'offboarding',startDate:'2026-11-30'});
 const access=(await o.query(oo,'list')).body.items.find(i=>i.data.revokesAccess);
 assert.equal((await o.move(oo,{...access},'skipped')).body.code,'invalid_state');assert.equal((await o.move(oo,{...access},'done')).body.code,'invalid_state');
 assert.equal((await o.call(o.admin({owner:false}),{action:'start-flow',person:'X',flow:'onboarding',startDate:'2026-11-30'})).status,403);

 const c=queuePack(t,'citations'),co=c.admin();const cc=await c.create(co,'Dir',{directory:'Dir'});
 assert.match((await c.move(co,{id:cc.id,revision:1},'submitted')).body.error,/Confirm the business identity/);
 await c.ok(co,{action:'confirm-identity',identity:{name:'Sample Studio',address:'Laisvės al. 1, Kaunas'}});const ci={id:cc.id,revision:1};await c.move(co,ci,'submitted');
 await c.update(co,ci,'Dir',{directory:'Dir',listingUrl:'https://d.example/x',listedName:'Sample Studios',listedAddress:'Laisvės al. 1, Kaunas',evidence:'seen'});
 assert.match((await c.move(co,ci,'verified')).body.error,/does not match the confirmed name/);

 const p=queuePack(t,'content-program'),po=p.admin();const pc=await p.create(po,'Article',{destination:'website-article',draftLink:'https://d.example/1'});const pi={id:pc.id,revision:1};
 await p.move(po,pi,'drafting');await p.move(po,pi,'review');assert.match((await p.move(po,pi,'approved')).body.error,/claim was checked/);

 const l=queuePack(t,'local-seo'),lo=l.admin();const lc=await l.create(lo,'Phone',{platform:'facebook',field:'phone',proposedValue:'+370'});const li={id:lc.id,revision:1};
 await l.move(lo,li,'approved');await l.move(lo,li,'applied');assert.match((await l.move(lo,li,'verified')).body.error,/evidence/);
 assert.equal((await l.move(l.admin({owner:false}),{id:(await l.create(lo,'Hours',{platform:'website',field:'hours',proposedValue:'9–5'})).id,revision:1},'approved')).status,403);

 const m=queuePack(t,'customer-retention'),ms=m.admin({owner:false});
 const ma=await m.create(ms,'Offer',{customerName:'Bo',email:'bo@example.test',segment:'s',purpose:'marketing',channel:'email'});
 assert.match((await m.move(ms,{id:ma.id,revision:1},'contacted')).body.error,/recorded permission/);
 const mo=await m.create(ms,'Earlier',{customerName:'Bo',email:'BO@example.test',segment:'s',purpose:'marketing',channel:'email',permissionRecorded:true});const moi={id:mo.id,revision:1};await m.move(ms,moi,'contacted');await m.move(ms,moi,'opted_out');
 const again=await m.create(ms,'Again',{customerName:'Bo',email:'bo@example.test',segment:'s',purpose:'marketing',channel:'email',permissionRecorded:true});
 assert.match((await m.move(ms,{id:again.id,revision:1},'contacted')).body.error,/opted out/);

 const f=queuePack(t,'field-service'),fs=f.admin({owner:false});const fc=await f.create(fs,'Job',{customerName:'A',address:'X 1',jobType:'Fix'});const fi={id:fc.id,revision:1};
 assert.match((await f.move(fs,fi,'scheduled')).body.error,/scheduled date/);
 await f.update(fs,fi,'Job',{customerName:'A',address:'X 1',jobType:'Fix',scheduledDate:'2026-11-05'});await f.move(fs,fi,'scheduled');
 assert.equal((await f.move(fs,fi,'dispatched')).body.code,'invalid_state','assign before dispatch');
 const stale=await f.call(fs,{action:'update',id:fi.id,title:'Job',data:{customerName:'A',address:'X 1',jobType:'Fix'},revision:1});assert.equal(stale.status,409,'concurrent edits conflict');
});

test('every queue pack is staff-only for its admin API and erases and exports by email',async t=>{
 for(const id of packs){
  const q=queuePack(t,id);assert.equal((await q.query(q.admin({authorized:false}),'list')).status,401,id);assert.equal((await q.query(q.admin({enabled:false}),'list')).status,404,id);
  assert.equal((await q.call(q.admin({owner:false}),{action:'erase',id:'x'})).status,403,id);assert.equal((await q.query(q.admin({owner:false}),'export',{email:'a@b.cd'})).status,403,id);
 }
});
