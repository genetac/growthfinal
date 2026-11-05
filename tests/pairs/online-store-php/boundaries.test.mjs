import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const settings={currency:'EUR',open:true,notice:'n',pickup:true,delivery:false,paymentModes:['pay-on-pickup'],prefix:'WEB'};
const k=n=>'store-bad-'+String(n).padStart(10,'0');
const order=(n,extra={})=>({public:true,body:{action:'place',items:[{productId:'tea',quantity:1}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer:{name:'Ada',email:'ada@example.test'},key:k(n),...extra}});
test('PHP online store refuses bad settings, products and orders, price tampering and staff settings as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-settings',settings,revision:0}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,pickup:false},revision:0}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,paymentModes:['crypto']},revision:0}},
  {as:'owner',body:{action:'save-settings',settings:{...settings,prefix:'web'},revision:0}},
  {as:'owner',body:{action:'save-settings',settings,revision:0}},
  {as:'owner',body:{action:'save-product',id:'tea',product:{sku:'TEA',name:'Tea',priceMinor:-1,taxBasisPoints:0,active:true,trackStock:false},revision:0}},
  {as:'owner',body:{action:'save-product',id:'tea',product:{sku:'TEA',name:'Tea',priceMinor:300,taxBasisPoints:0,active:'y',trackStock:false},revision:0}},
  {as:'owner',body:{action:'save-product',id:'tea',product:{sku:'TEA',name:'Tea',priceMinor:300,taxBasisPoints:0,active:true,trackStock:false},revision:0}},
  {as:'owner',body:{action:'save-product',id:'tea2',product:{sku:'TEA',name:'Tea 2',priceMinor:300,taxBasisPoints:0,active:true,trackStock:false},revision:0}},
  {as:'staff',body:{action:'set-stock',id:'tea',stock:5}},
  order(1,{items:[{productId:'tea',quantity:1,priceMinor:1}]}),
  order(2,{items:[]}),
  order(3,{items:[{productId:'tea',quantity:1},{productId:'tea',quantity:2}]}),
  order(4,{fulfilment:'delivery'}),
  order(5,{paymentMode:'bank-transfer'}),
  order(6,{customer:{name:'Ada',email:'bad'}}),
  order(7,{items:[{productId:'missing',quantity:1}]}),
  order(8,{key:'short'}),
  order(9,{coupon:'FREE'}),
  {public:true,body:{action:'view',key:k(99)}},
  order(10),
  {as:'staff',body:{action:'move',id:'$20.id',state:'shipped',revision:1}},
  {as:'staff',body:{action:'mark-paid',id:'$20.id',evidence:'',revision:1}},
  {as:'staff',body:{action:'mark-paid',id:'$20.id',evidence:'x',revision:5}},
  {as:'owner',body:{action:'erase-customer',email:'ada@example.test'}},
  {as:'staff',query:{query:'orders',state:'lost'}},
  {as:'staff',query:{query:'export',email:'ada@example.test'}},
 ];
 const {node,php}=await parity('online-store',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,200,400,400,200,409,409,400,400,400,400,400,400,404,400,400,404,200,409,400,409,409,400,403]);
});
