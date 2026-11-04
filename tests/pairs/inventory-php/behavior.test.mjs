import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const k=n=>'inv-key-'+String(n).padStart(12,'0');
test('PHP inventory records each movement once, protects reserved stock, expires holds, counts and reconciles like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-item',id:'beans',item:{sku:'BEAN-1',name:'Coffee beans',unit:'kg',reorderLevel:5,active:true},revision:0}},
  {as:'owner',body:{action:'save-location',id:'shop',name:'Shop',revision:0}},
  {as:'owner',body:{action:'save-location',id:'store',name:'Back store',revision:0}},
  {as:'staff',body:{action:'record',itemId:'beans',locationId:'shop',kind:'receive',quantity:20,reference:'PO-1',requestKey:k(1)}},
  {as:'staff',body:{action:'record',itemId:'beans',locationId:'shop',kind:'receive',quantity:20,reference:'PO-1',requestKey:k(1)}},
  {as:'staff',body:{action:'reserve',itemId:'beans',locationId:'shop',quantity:12,minutes:30,reference:'Order 7',requestKey:k(2)}},
  {as:'staff',body:{action:'record',itemId:'beans',locationId:'shop',kind:'sell',quantity:9,requestKey:k(3)}},
  {as:'staff',body:{action:'record',itemId:'beans',locationId:'shop',kind:'sell',quantity:8,requestKey:k(4)}},
  {as:'staff',body:{action:'transfer',itemId:'beans',from:'shop',to:'store',quantity:5,requestKey:k(5)}},
  {as:'staff',body:{action:'consume',id:'$5.reservationId'}},
  {as:'staff',body:{action:'consume',id:'$5.reservationId'}},
  {as:'staff',body:{action:'record',itemId:'beans',locationId:'shop',kind:'receive',quantity:10,reference:'PO-2',requestKey:k(10)}},
  {as:'staff',body:{action:'transfer',itemId:'beans',from:'shop',to:'store',quantity:5,requestKey:k(11)}},
  {as:'staff',body:{action:'reserve',itemId:'beans',locationId:'store',quantity:3,minutes:5,requestKey:k(6)}},
  {as:'staff',now:'2026-11-03T11:00:00.000Z',query:{query:'reservations',state:'expired'}},
  {as:'staff',now:'2026-11-03T11:00:00.000Z',body:{action:'release',id:'$13.reservationId'}},
  {as:'staff',now:'2026-11-03T11:01:00.000Z',body:{action:'record',itemId:'beans',locationId:'store',kind:'adjust',quantity:-1,reason:'damaged',requestKey:k(7)}},
  {as:'staff',now:'2026-11-03T11:02:00.000Z',body:{action:'count',itemId:'beans',locationId:'shop',counted:2,requestKey:k(8)}},
  {as:'staff',now:'2026-11-03T11:03:00.000Z',query:{query:'stock'}},
  {as:'staff',now:'2026-11-03T11:04:00.000Z',query:{query:'movements',itemId:'beans'}},
  {as:'owner',now:'2026-11-03T11:05:00.000Z',query:{query:'reconcile'}},
  {as:'owner',now:'2026-11-03T11:06:00.000Z',body:{action:'save-item',id:'beans',item:{sku:'BEAN-1',name:'Coffee beans',unit:'kg',reorderLevel:5,active:false},revision:1}},
  {as:'staff',now:'2026-11-03T11:07:00.000Z',body:{action:'record',itemId:'beans',locationId:'shop',kind:'receive',quantity:1,requestKey:k(9)}},
  {as:'staff',now:'2026-11-03T11:08:00.000Z',query:{query:'items'}},
 ];
 const {node,php}=await parity('inventory',steps,['SELECT item_id,location_id,on_hand,reserved FROM inventory_balances ORDER BY location_id','UPDATE inventory_movements SET quantity=0','DELETE FROM inventory_movements']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[4].body.replayed,true);assert.equal(node[6].body.code,'insufficient','reserved stock cannot be sold');assert.deepEqual([node[7].body.onHand,node[7].body.reserved],[12,12]);
 assert.equal(node[8].body.code,'insufficient','nor moved away');assert.equal(node[9].body.changed,true);assert.equal(node[10].body.changed,false);
 assert.deepEqual([node[12].body.from.onHand,node[12].body.to.onHand],[5,5]);assert.equal(node[14].body.reservations.length,1,'the 5-minute hold expired');assert.equal(node[15].body.code,'invalid_state');
 assert.deepEqual(node[16].body,{onHand:4,reserved:0});assert.equal(node[17].body.difference,-3);assert.deepEqual(node[20].body,{checked:2,mismatches:{}});assert.equal(node[22].body.code,'invalid_state','an inactive item takes no new stock');
 assert.match(String(php[steps.length+1].sqlError),/append_only/);assert.match(String(php[steps.length+2].sqlError),/append_only/);
});
