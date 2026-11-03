import test from 'node:test';
import assert from 'node:assert/strict';
import {InventoryStore} from '../../../client-runtime-adapters/modules/inventory/store.ts';
import {api} from '../../../client-runtime-adapters/modules/inventory/api.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';
const make=(db,t)=>new InventoryStore(db,t);
const later=m=>new Date(Date.parse(now)+m*60000).toISOString();

async function setup(f){
 const owner=f.admin();
 await f.ok(owner,{action:'save-location',id:'shop',name:'Shop',revision:0});await f.ok(owner,{action:'save-location',id:'store-room',name:'Store room',revision:0});
 await f.ok(owner,{action:'save-item',id:'wine',item:{sku:'W-01',name:'House wine',unit:'bottle',reorderLevel:5,active:true},revision:0});
 return owner;
}
test('receive, sell, count and transfer change stock only through recorded movements',async t=>{
 const f=packFixture(t,make,api),owner=await setup(f),staff=f.admin({owner:false});
 const k=key();assert.deepEqual(await f.ok(staff,{action:'record',itemId:'wine',locationId:'store-room',kind:'receive',quantity:24,requestKey:k}),{onHand:24,reserved:0});
 assert.equal((await f.ok(staff,{action:'record',itemId:'wine',locationId:'store-room',kind:'receive',quantity:24,requestKey:k})).replayed,true,'a retried delivery is recorded once');
 await f.ok(staff,{action:'transfer',itemId:'wine',from:'store-room',to:'shop',quantity:10,requestKey:key()});
 await f.ok(staff,{action:'record',itemId:'wine',locationId:'shop',kind:'sell',quantity:3,requestKey:key()});
 assert.equal((await f.ok(staff,{action:'count',itemId:'wine',locationId:'shop',counted:6,requestKey:key()})).difference,-1);
 await f.ok(staff,{action:'record',itemId:'wine',locationId:'store-room',kind:'adjust',quantity:-2,reason:'damaged',requestKey:key()});
 const stock=(await f.query(staff,'stock')).body.stock;
 assert.deepEqual(stock.map(s=>[s.locationId,s.onHand,s.available,s.lowStock]),[['shop',6,6,false],['store-room',12,12,false]]);
 const history=(await f.query(staff,'movements',{itemId:'wine'})).body.movements;assert.equal(history.length,6);assert.equal(history.reduce((a,m)=>a+m.quantity,0),18);
 assert.deepEqual((await f.query(owner,'reconcile')).body,{checked:2,mismatches:[]});
});
test('reservations hold stock until fulfilled, released or expired, and fulfilment records the sale',async t=>{
 let clock=now;const f=packFixture(t,make,api,{clock:()=>clock}),owner=await setup(f);
 await f.ok(owner,{action:'record',itemId:'wine',locationId:'shop',kind:'receive',quantity:3,requestKey:key()});
 const a=await f.ok(owner,{action:'reserve',itemId:'wine',locationId:'shop',quantity:2,minutes:30,reference:'order-1',requestKey:key()});
 const s1=(await f.query(owner,'stock')).body.stock.find(s=>s.locationId==='shop');assert.deepEqual([s1.onHand,s1.reserved,s1.available,s1.lowStock],[3,2,1,true]);
 assert.equal((await f.call(owner,{action:'record',itemId:'wine',locationId:'shop',kind:'sell',quantity:2,requestKey:key()})).body.code,'insufficient','reserved stock cannot be sold to someone else');
 await f.ok(owner,{action:'consume',id:a.reservationId});
 const s2=(await f.query(owner,'stock')).body.stock.find(s=>s.locationId==='shop');assert.deepEqual([s2.onHand,s2.reserved],[1,0]);
 const b=await f.ok(owner,{action:'reserve',itemId:'wine',locationId:'shop',quantity:1,minutes:10,requestKey:key()});
 clock=later(11);assert.deepEqual((await f.query(owner,'reservations',{state:'expired'})).body.reservations.map(r=>r.id),[b.reservationId]);
 assert.equal((await f.call(owner,{action:'consume',id:b.reservationId})).body.code,'invalid_state','an expired hold cannot be fulfilled');
 const c=await f.ok(owner,{action:'reserve',itemId:'wine',locationId:'shop',quantity:1,minutes:10,requestKey:key()});await f.ok(owner,{action:'release',id:c.reservationId});
 assert.deepEqual((await f.query(owner,'reconcile')).body.mismatches,[]);
});
