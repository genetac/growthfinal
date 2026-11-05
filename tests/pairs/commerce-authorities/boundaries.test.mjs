// Edges of P1-11 in both runtimes: the store fails safely when its chosen stock authority is missing, holds are counted
// and released identically, inventory applies a sold hold once and reports unmatched SKUs, and the payment view exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const settings=extra=>({currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['pay-on-pickup','payment-link'],prefix:'WEB',...extra});
const k=n=>'commerce-edge-'+String(n).padStart(8,'0');
const place=(qty,n)=>({public:true,body:{action:'place',items:[{productId:'bread',quantity:qty}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer:{name:'Ada',email:'ada@example.test'},key:k(n)}});
// A stand-in for inventory's view so the store side can be compared alone; holds live in the shared ledger.
const fakeInventory=`CREATE TABLE fake_stock(tenant_id TEXT,sku TEXT,on_hand INTEGER);INSERT INTO fake_stock VALUES('local','BREAD',3);
 CREATE VIEW growth_inventory_available_v1 AS SELECT f.tenant_id,f.sku,f.on_hand-coalesce((SELECT sum(h.quantity) FROM growth_stock_holds h WHERE h.tenant_id=f.tenant_id AND h.sku=f.sku AND h.applied=0 AND h.state IN ('held','sold')),0) available FROM fake_stock f;`;

test('the online store keeps stock in inventory identically in Node and PHP, and refuses safely without it',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-settings',settings:settings({stockAuthority:'inventory'}),revision:0}},
  {exec:fakeInventory},
  {as:'owner',body:{action:'save-settings',settings:settings({stockAuthority:'inventory'}),revision:0}},
  {as:'owner',body:{action:'save-product',id:'bread',product:{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:0,active:true,trackStock:true},revision:0}},
  {as:'staff',body:{action:'set-stock',id:'bread',stock:50}},
  place(2,1),place(2,2),place(1,3),
  {as:'owner',query:{query:'products'}},
  {as:'staff',body:{action:'move',id:'$5.id',state:'cancelled',revision:1}},
  {as:'owner',query:{query:'products'}},
  {as:'owner',body:{action:'save-settings',settings:settings({stockAuthority:'warehouse'}),revision:1}},
 ];
 const sql=["SELECT source,sku,quantity,state,applied FROM growth_stock_holds ORDER BY created_at,sku,state"];
 const on=await parity('online-store',steps,sql,{enabled:['online-store','inventory']});
 assert.equal(firstDifference(on.node,on.php),null);
 assert.equal(on.node[0].body.code,'unavailable','inventory cannot be chosen before its view exists');
 assert.equal(on.node[4].body.code,'invalid_state','the store count is not editable under inventory authority');
 assert.deepEqual([on.node[6].body.code,on.node[7].status],['insufficient',200],'two of three units are held; the second order of two is refused');
 assert.deepEqual([on.node[8].body.products[0].available,on.node[10].body.products[0].available],[0,2]);
 assert.equal(on.node[11].body.code,'invalid_settings');
 assert.deepEqual(on.node[12].sql.map(r=>r.state),['released','held']);
 const off=await parity('online-store',[{exec:fakeInventory},steps[2],steps[3],{as:'owner',query:{query:'products'}}],[],{enabled:['online-store']});
 assert.equal(firstDifference(off.node,off.php),null);assert.equal(off.node[1].body.code,'unavailable','inventory disabled: it cannot become the authority');
});

test('inventory applies a sold hold once, reports an unknown SKU, and shares the payment view contract',async()=>{
 const holds=`INSERT INTO growth_stock_holds VALUES('local','online-store','o-1','BREAD',2,'sold',0,'2026-11-04T09:00:00.000Z','2026-11-04T09:00:00.000Z'),
  ('local','online-store','o-2','CAKE',1,'sold',0,'2026-11-04T09:01:00.000Z','2026-11-04T09:01:00.000Z'),('local','online-store','o-3','BREAD',1,'held',0,'2026-11-04T09:02:00.000Z','2026-11-04T09:02:00.000Z');`;
 const steps=[
  {as:'owner',body:{action:'save-item',id:'bread',item:{sku:'BREAD',name:'Bread',unit:'pcs',reorderLevel:0,active:true},revision:0}},
  {as:'owner',body:{action:'save-location',id:'shop',name:'Shop',revision:0}},
  {as:'staff',body:{action:'record',itemId:'bread',locationId:'shop',kind:'receive',quantity:4,requestKey:k(10)}},
  {exec:holds},
  {as:'staff',body:{action:'record',itemId:'bread',locationId:'shop',kind:'sell',quantity:2,requestKey:k(11)}},
  {as:'staff',query:{query:'holds'}},
  {as:'staff',body:{action:'apply-holds',locationId:'shop',requestKey:k(12)}},
  {as:'staff',body:{action:'apply-holds',locationId:'shop',requestKey:k(13)}},
  {as:'staff',body:{action:'apply-holds',locationId:'nowhere',requestKey:k(14)}},
  {as:'owner',query:{query:'reconcile'}},
 ];
 const i=await parity('inventory',steps,["SELECT reference,applied FROM growth_stock_holds ORDER BY reference","SELECT available FROM growth_inventory_available_v1"]);
 assert.equal(firstDifference(i.node,i.php),null);
 assert.equal(i.node[4].body.code,'insufficient','four on hand, three held: two cannot be sold at the counter');
 assert.equal(Object.keys(i.node[5].body.holds).length,3);
 assert.deepEqual(i.node[6].body.applied,['online-store:o-1:BREAD']);assert.equal(i.node[6].body.pending[0].sku,'CAKE');
 assert.equal(Object.keys(i.node[7].body.applied).length,0,'applied once');assert.equal(i.node[8].body.code,'not_found');
 assert.deepEqual(i.node[10].sql.map(r=>r.applied),[1,0,0]);assert.deepEqual(i.node[11].sql,[{available:1}],'two left after the sale, one still held');
 const p=await parity('payment-requests',[{as:'staff',query:{query:'list'}}],["SELECT name FROM sqlite_master WHERE type='view' AND name='growth_payment_status_v1'"]);
 assert.equal(firstDifference(p.node,p.php),null);assert.deepEqual(p.node[1].sql,[{name:'growth_payment_status_v1'}]);
});
