import test from 'node:test';
import assert from 'node:assert/strict';
import {QuotesStore} from '../../../client-runtime-adapters/modules/quotes/store.ts';
import {api} from '../../../client-runtime-adapters/modules/quotes/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {business,quote} from './helpers.mjs';
const make=(db,t)=>new QuotesStore(db,t);

test('a sent quote is a frozen numbered version; the customer accepts that exact version by private link',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false}),pub=f.pub();
 await f.ok(owner,{action:'save-settings',business,revision:0});
 const d=await f.ok(staff,{action:'save-draft',quote});assert.equal(d.totalMinor,181500);
 const sent=await f.ok(staff,{action:'send',id:d.id,revision:1});
 assert.equal(sent.number,'Q-2026-0001');assert.equal(sent.version,1);assert.equal(sent.validUntil,'2026-12-03');assert.match(sent.customerPath,/#key=/);
 const view=await f.ok(pub,{action:'view',key:sent.link});assert.equal(view.state,'sent');assert.equal(view.document.totalMinor,181500);assert.equal(view.document.customer.name,'Ada Client');
 await f.ok(staff,{action:'revise',id:d.id,revision:2});
 assert.equal((await f.call(pub,{action:'view',key:sent.link})).status,404,'the old link stops working after revision');
 await f.ok(staff,{action:'save-draft',id:d.id,quote:{...quote,lines:[{description:'Website design',quantity:1,unitMinor:120000,taxBasisPoints:2100}]},revision:3});
 const v2=await f.ok(staff,{action:'send',id:d.id,revision:4});assert.equal(v2.number,'Q-2026-0001','the number stays');assert.equal(v2.version,2);
 assert.equal((await f.call(pub,{action:'accept',key:v2.link,version:1})).status,409,'cannot accept a superseded version');
 const accepted=await f.ok(pub,{action:'accept',key:v2.link,version:2});assert.equal(accepted.state,'accepted');
 assert.equal((await f.ok(pub,{action:'accept',key:v2.link,version:2})).changed,false,'a retried acceptance is recorded once');
 assert.equal((await f.call(pub,{action:'decline',key:v2.link,version:2})).status,409);
 const doc=(await f.query(staff,'document',{id:d.id})).body;assert.deepEqual(doc.versions.map(v=>v.version),[1,2]);assert.equal(doc.responses[0].by,'customer');assert.equal(doc.responses[0].hash,doc.versions[1].hash);
 const lines=(await f.query(staff,'accepted',{id:d.id})).body;assert.deepEqual(lines.lines,[{description:'Website design',quantity:1,unitMinor:120000,taxBasisPoints:2100}]);
});

test('offline responses, withdrawal, export and erasure keep accepted evidence only',async t=>{
 const f=packFixture(t,make,api),owner=f.admin();await f.ok(owner,{action:'save-settings',business,revision:0});
 const a=await f.ok(owner,{action:'save-draft',quote});await f.ok(owner,{action:'send',id:a.id,revision:1});
 assert.equal((await f.ok(owner,{action:'record-response',id:a.id,response:'accepted',note:'Signed paper copy received'})).state,'accepted');
 const b=await f.ok(owner,{action:'save-draft',quote});await f.ok(owner,{action:'withdraw',id:b.id,revision:1});
 const c=await f.ok(owner,{action:'save-draft',quote});
 assert.equal((await f.query(owner,'export',{email:'ada@example.test'})).body.quotes.length,3);
 const erased=await f.ok(owner,{action:'erase-customer',email:'ADA@example.test'});assert.deepEqual([erased.deleted,erased.retainedAccepted],[2,1]);
 assert.equal((await f.query(owner,'document',{id:c.id})).status,404);assert.equal((await f.query(owner,'document',{id:a.id})).body.state,'accepted');
});
