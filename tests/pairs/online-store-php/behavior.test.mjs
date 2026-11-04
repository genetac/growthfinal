import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const settings={currency:'EUR',open:true,notice:'Your details are used for this order only.',pickup:true,delivery:true,deliveryFeeMinor:300,paymentModes:['pay-on-pickup','bank-transfer','bank-transfer'],prefix:'WEB'};
const k=n=>'store-key-'+String(n).padStart(10,'0');
const place=(n,extra={})=>({public:true,body:{action:'place',items:[{productId:'beans',quantity:2},{productId:'mug',quantity:1}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer:{name:'Ada',email:'Ada@Example.test'},key:k(n),...extra}});
test('PHP online store prices orders on the server, counts stock, replays orders by key and needs a recorded payment to complete, like Node',async()=>{
 const steps=[
  {public:true,query:{query:'storefront'}},
  {as:'owner',body:{action:'save-settings',settings,revision:0}},
  {as:'owner',body:{action:'save-product',id:'beans',product:{sku:'BEAN',name:'Coffee beans',description:'250 g',priceMinor:899,taxBasisPoints:900,active:true,trackStock:true},revision:0}},
  {as:'owner',body:{action:'save-product',id:'mug',product:{sku:'MUG',name:'Mug',priceMinor:1250,taxBasisPoints:2100,active:true,trackStock:false},revision:0}},
  {as:'staff',body:{action:'set-stock',id:'beans',stock:3}},
  {public:true,query:{query:'storefront'}},
  place(1),place(1),
  {public:true,body:{...place(1).body,customer:{name:'Ada',email:'other@example.test'}}},
  place(2),
  place(3,{items:[{productId:'beans',quantity:1}],fulfilment:'delivery',paymentMode:'bank-transfer',customer:{name:'Bo',email:'bo@example.test',address:'Kaunas'}}),
  {public:true,body:{action:'view',key:k(3)}},
  {as:'staff',body:{action:'move',id:'$6.id',state:'confirmed',revision:1}},
  {public:true,body:{action:'cancel',key:k(1)}},
  {as:'staff',body:{action:'move',id:'$6.id',state:'ready',revision:2}},
  {as:'staff',body:{action:'move',id:'$6.id',state:'completed',revision:3}},
  {as:'staff',body:{action:'mark-paid',id:'$6.id',evidence:'Card at the counter',revision:3}},
  {as:'staff',body:{action:'move',id:'$6.id',state:'completed',revision:4}},
  {public:true,body:{action:'cancel',key:k(3)}},
  {as:'owner',query:{query:'products'}},
  {as:'staff',query:{query:'order',id:'$6.id'}},
  {as:'owner',body:{action:'erase-customer',email:'ada@example.test'}},
  {as:'owner',query:{query:'export',email:'bo@example.test'}},
  {as:'staff',query:{query:'orders'}},
 ];
 const {node,php}=await parity('online-store',steps,['SELECT number,state,payment_state,snapshot_json,customer_json FROM store_orders ORDER BY number',"UPDATE store_orders SET total_minor=0"]);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[0].body.code,'unavailable');assert.equal(node[6].body.totalMinor,3048);assert.equal(node[7].body.replayed,true);assert.equal(node[8].body.code,'request_conflict');
 assert.equal(node[9].body.code,'insufficient','only one bag of beans is left');assert.equal(node[10].body.totalMinor,1199,'delivery fee added server-side');
 assert.equal(node[13].body.code,'invalid_state','a confirmed order is cancelled by the shop, not the link');assert.equal(node[15].body.code,'invalid_state');assert.equal(node[17].body.state,'completed');
 assert.equal(node[19].body.products.find(p=>p.id==='beans').available,1,'cancelling restocks');
 const v=steps.length;assert.equal(JSON.stringify(node[v].sql),JSON.stringify(php[v].sql),'order snapshots and customer JSON are byte-identical');assert.match(String(php[v+1].sqlError),/append_only/);
});
