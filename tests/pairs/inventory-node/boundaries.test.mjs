import test from 'node:test';
import assert from 'node:assert/strict';
import {InventoryStore} from '../../../client-runtime-adapters/modules/inventory/store.ts';
import {api} from '../../../client-runtime-adapters/modules/inventory/api.ts';
import {packFixture,key,now,race} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new InventoryStore(db,t);

test('invalid movements, negative stock, history edits, staff configuration and other businesses are refused',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 assert.equal((await f.call(staff,{action:'save-item',id:'x',item:{},revision:0})).status,403);
 await f.ok(owner,{action:'save-location',id:'shop',name:'Shop',revision:0});
 await f.ok(owner,{action:'save-item',id:'wine',item:{sku:'W-01',name:'Wine',unit:'bottle',reorderLevel:0,active:true},revision:0});
 assert.equal((await f.call(owner,{action:'save-item',id:'beer',item:{sku:'W-01',name:'Beer',unit:'can',reorderLevel:0,active:true},revision:0})).status,409,'SKU is unique');
 assert.equal((await f.call(owner,{action:'save-item',id:'wine',item:{sku:'W-01',name:'Wine',unit:'bottle',reorderLevel:0,active:true},revision:0})).status,409,'stale revision');
 for(const bad of [{kind:'receive',quantity:0},{kind:'receive',quantity:-1},{kind:'adjust',quantity:0,reason:'lost'},{kind:'adjust',quantity:-1},{kind:'steal',quantity:1},{kind:'receive',quantity:1.5}])
  assert.equal((await f.call(staff,{action:'record',itemId:'wine',locationId:'shop',requestKey:key(),...bad})).status,400,JSON.stringify(bad));
 assert.equal((await f.call(staff,{action:'record',itemId:'wine',locationId:'shop',kind:'sell',quantity:1,requestKey:key()})).body.code,'insufficient');
 assert.equal((await f.call(staff,{action:'record',itemId:'ghost',locationId:'shop',kind:'receive',quantity:1,requestKey:key()})).status,404);
 const k=key();await f.ok(staff,{action:'record',itemId:'wine',locationId:'shop',kind:'receive',quantity:5,requestKey:k});
 assert.equal((await f.call(staff,{action:'record',itemId:'wine',locationId:'shop',kind:'receive',quantity:6,requestKey:k})).status,409,'same key, different quantity');
 assert.throws(()=>f.db.exec("UPDATE inventory_movements SET quantity=500"),/append_only/);assert.throws(()=>f.db.exec('DELETE FROM inventory_movements'),/append_only/);
 assert.throws(()=>f.db.exec("UPDATE inventory_balances SET reserved=99"),/CHECK/,'the database refuses impossible balances');
 assert.equal((await f.call(staff,{action:'count',itemId:'wine',locationId:'shop',counted:-1,requestKey:key()})).status,400);
 const b=f.other('business-b');assert.deepEqual(b.stock(),[]);assert.throws(()=>b.record({itemId:'wine',locationId:'shop',kind:'sell',quantity:1,requestKey:key()},'x',now),{code:'not_found'});
 assert.equal((await f.query(staff,'reconcile')).status,403,'reconciliation is an owner view');
 assert.equal((await f.call(staff,{action:'save-location',id:'Bad Id',name:'x',revision:0})).status,403);
 f.db.exec("CREATE TRIGGER fail BEFORE INSERT ON inventory_movements BEGIN SELECT RAISE(ABORT,'injected'); END");
 assert.equal((await f.call(staff,{action:'record',itemId:'wine',locationId:'shop',kind:'receive',quantity:1,requestKey:key()})).status,500);
 f.db.exec('DROP TRIGGER fail');assert.equal(f.store.stock()[0].onHand,5,'a failed write leaves balances unchanged');
 f.db.exec("INSERT INTO inventory_balances(tenant_id,item_id,location_id,on_hand,reserved) VALUES('local','ghost','shop',3,0)");
 assert.deepEqual(f.store.reconcile().mismatches,[{itemId:'ghost',locationId:'shop',onHand:3,movementSum:0,reserved:0,activeHolds:0}],'a balance without movements is reported, not hidden');
});

test('several processes racing for the last unit reserve it at most once',async t=>{
 const url=new URL('../../../client-runtime-adapters/modules/inventory/store.ts',import.meta.url).href;
 const {results,store}=await race(t,url,'InventoryStore',s=>{s.saveLocation('shop','Shop',0,now);s.saveItem('wine',{sku:'W',name:'Wine',unit:'b',reorderLevel:0,active:true},0,'owner',now);s.record({itemId:'wine',locationId:'shop',kind:'receive',quantity:1,requestKey:key()},'owner',now);},
  [1,2,3,4].map(i=>({method:'reserve',args:[{itemId:'wine',locationId:'shop',quantity:1,minutes:30,requestKey:'race-key-'+String(i).padStart(12,'0')},now]})));
 assert.equal(results.filter(r=>r.reservationId).length,1,JSON.stringify(results));assert.deepEqual(results.filter(r=>r.error).map(r=>r.error),['insufficient','insufficient','insufficient']);
 assert.deepEqual(store.stock().map(s=>[s.onHand,s.reserved]),[[1,1]]);assert.deepEqual(store.reconcile().mismatches,[]);
});
