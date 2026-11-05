import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const business={name:'Alma',address:'Vilnius',prefix:'Q',validDays:14};
const quote={customer:{name:'Ada'},currency:'EUR',lines:[{description:'Work',quantity:1,unitMinor:100,taxBasisPoints:0}]};
test('PHP quotes refuse bad settings, drafts, edits of sent quotes, guessed links and staff settings as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-settings',business,revision:0}},
  {as:'owner',body:{action:'save-settings',business:{...business,prefix:'q-'},revision:0}},
  {as:'owner',body:{action:'save-settings',business:{...business,validDays:0},revision:0}},
  {as:'owner',body:{action:'save-settings',business:{...business,email:'nope'},revision:0}},
  {as:'owner',body:{action:'save-settings',business,revision:0}},
  {as:'owner',body:{action:'save-settings',business,revision:0}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,customer:{name:''}}}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,customer:{name:'A',email:'x'}}}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,lines:[]}}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,validUntil:'soon'}}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,discount:5}}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,validUntil:'2026-10-01'}}},
  {as:'staff',body:{action:'send',id:'$11.id',revision:1}},
  {as:'staff',body:{action:'save-draft',quote}},
  {as:'staff',body:{action:'send',id:'$13.id',revision:5}},
  {as:'staff',body:{action:'send',id:'$13.id',revision:1}},
  {as:'staff',body:{action:'save-draft',id:'$13.id',quote,revision:2}},
  {as:'staff',body:{action:'send',id:'$13.id',revision:2}},
  {as:'staff',body:{action:'revise',id:'$13.id',revision:1}},
  {public:true,body:{action:'view',key:'short'}},
  {public:true,body:{action:'accept',key:'$15.link',version:0}},
  {public:true,body:{action:'accept',key:'$15.link',version:1,signature:'x'}},
  {as:'staff',body:{action:'record-response',id:'$13.id',response:'maybe',note:'x'}},
  {as:'staff',body:{action:'record-response',id:'$13.id',response:'accepted',note:''}},
  {as:'staff',body:{action:'withdraw',id:'missing',revision:1}},
  {as:'staff',query:{query:'accepted',id:'$13.id'}},
  {as:'staff',query:{query:'list',state:'lost'}},
  {as:'staff',query:{query:'export',email:'a@example.test'}},
  {as:'staff',body:{action:'erase-customer',email:'a@example.test'}},
 ];
 const {node,php}=await parity('quotes',steps,[],{mask:['link','customerPath']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[403,400,400,400,200,409,400,400,400,400,400,200,400,200,409,200,409,409,409,404,400,400,400,400,404,409,400,403,403]);
});
