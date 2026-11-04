import test from 'node:test';
import assert from 'node:assert/strict';
import {QuotesStore} from '../../../client-runtime-adapters/modules/quotes/store.ts';
import {api} from '../../../client-runtime-adapters/modules/quotes/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
import {business,quote} from './helpers.mjs';
const make=(db,t)=>new QuotesStore(db,t);

test('expired, guessed, foreign and edited quotes cannot be accepted; frozen versions cannot change',async t=>{
 let clock='2026-11-03T10:00:00.000Z';const f=packFixture(t,make,api,{clock:()=>clock}),owner=f.admin(),pub=f.pub();
 const d=await f.ok(owner,{action:'save-draft',quote:{...quote,validUntil:'2026-11-10'}});
 assert.equal((await f.call(owner,{action:'send',id:d.id,revision:1})).body.code,'invalid_state','no business settings');
 await f.ok(owner,{action:'save-settings',business,revision:0});const s=await f.ok(owner,{action:'send',id:d.id,revision:1});
 assert.equal((await f.call(owner,{action:'save-draft',id:d.id,quote,revision:2})).body.code,'invalid_state','sent quotes need a revision first');
 for(const key of ['x','A'.repeat(32),s.link.slice(0,-1)+(s.link.endsWith('_')?'-':'_')] /* Revision 2026-11-04: always a different last character */)assert.equal((await f.call(pub,{action:'view',key})).status,404);
 assert.equal((await f.call(pub,{action:'accept',key:s.link,version:1,extra:true})).status,400);
 assert.equal((await f.call(pub,{action:'send',id:d.id,revision:2})).status,400,'staff commands are not public');
 const other=f.other('business-b');assert.throws(()=>other.view(s.link,clock),{code:'not_found'},'a link is scoped to its business');
 clock='2026-11-11T09:00:00.000Z';
 assert.equal((await f.ok(pub,{action:'view',key:s.link})).expired,true);assert.equal((await f.call(pub,{action:'accept',key:s.link,version:1})).body.code,'invalid_state');
 assert.throws(()=>f.db.exec("UPDATE quote_versions SET snapshot_json='{}'"),/append_only/);
 assert.equal((await f.call(owner,{action:'record-response',id:d.id,response:'accepted',note:'Customer phoned'})).body.code,'invalid_state','staff cannot record acceptance after expiry either');
 clock='2026-11-03T10:00:00.000Z';
 const e=await f.ok(owner,{action:'save-draft',quote});const es=await f.ok(owner,{action:'send',id:e.id,revision:1});await f.ok(pub,{action:'accept',key:es.link,version:1});
 assert.throws(()=>f.db.exec(`DELETE FROM quote_versions WHERE quote_id='${e.id}'`),/append_only/,'accepted evidence cannot be deleted');
 for(const bad of [{...quote,currency:'eur'},{...quote,lines:[]},{...quote,customer:{}},{...quote,validUntil:'2026-13-01'},{...quote,price:1}])assert.equal((await f.call(owner,{action:'save-draft',quote:bad})).status,400);
 assert.equal((await f.call(f.admin({owner:false}),{action:'erase-customer',email:'a@b.cd'})).status,403);
});
