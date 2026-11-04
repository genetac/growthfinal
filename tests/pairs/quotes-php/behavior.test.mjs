import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const business={name:'Alma Studio',address:'Gedimino pr. 1, Vilnius',taxId:'LT100',prefix:'Q',validDays:14,terms:'50% upfront.'};
const quote={customer:{name:'Ada Kaunas',email:'Ada@Example.test'},currency:'EUR',lines:[{description:'Design',quantity:2,unitMinor:15000,taxBasisPoints:2100},{description:'Print',quantity:1,unitMinor:333,taxBasisPoints:900}],title:'Brand refresh'};
test('PHP quotes freeze byte-identical versions, number them gap-free, take one response per version by private link and expire like Node',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-draft',quote}},
  {as:'staff',body:{action:'send',id:'$0.id',revision:1}},
  {as:'owner',body:{action:'save-settings',business,revision:0}},
  {as:'staff',body:{action:'save-draft',id:'$0.id',quote:{...quote,notes:'Includes two rounds of changes'},revision:1}},
  {as:'staff',query:{query:'document',id:'$0.id'}},
  {as:'staff',body:{action:'send',id:'$0.id',revision:2}},
  {public:true,body:{action:'view',key:'$5.link'}},
  {as:'staff',body:{action:'revise',id:'$0.id',revision:3}},
  {public:true,body:{action:'view',key:'$5.link'}},
  {as:'staff',body:{action:'send',id:'$0.id',revision:4}},
  {public:true,body:{action:'accept',key:'$9.link',version:1}},
  {public:true,body:{action:'accept',key:'$9.link',version:2}},
  {public:true,body:{action:'accept',key:'$9.link',version:2}},
  {public:true,body:{action:'decline',key:'$9.link',version:2}},
  {as:'staff',query:{query:'accepted',id:'$0.id'}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,customer:{name:'Bo'},validUntil:'2026-11-10'}}},
  {as:'staff',body:{action:'send',id:'$15.id',revision:1}},
  {as:'staff',now:'2026-11-20T10:00:00.000Z',body:{action:'record-response',id:'$15.id',response:'accepted',note:'Phone call'}},
  {as:'staff',now:'2026-11-20T10:00:00.000Z',query:{query:'list'}},
  {as:'staff',body:{action:'save-draft',quote:{...quote,customer:{name:'Ada again',email:'ada@example.test'}}}},
  {as:'staff',body:{action:'withdraw',id:'$19.id',revision:1}},
  {as:'owner',query:{query:'export',email:'ada@example.test'}},
  {as:'owner',body:{action:'erase-customer',email:'ADA@example.test'}},
 ];
 const sql=['SELECT version,snapshot_json,snapshot_hash FROM quote_versions ORDER BY sent_at,version','SELECT number,state,current_version,valid_until,customer_email,total_minor FROM quotes ORDER BY created_at','SELECT business_json FROM quote_settings',"UPDATE quote_versions SET snapshot_hash='x'","DELETE FROM quote_responses"];
 const {node,php}=await parity('quotes',steps,sql,{mask:['link','customerPath']});
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[1].body.code,'invalid_state','business details come first');assert.equal(node[5].body.number,'Q-2026-0001');
 assert.equal(node[8].body.code,'not_found','a revised quote link stops working');assert.equal(node[9].body.version,2);
 assert.equal(node[10].body.code,'stale_revision');assert.equal(node[11].body.changed,true);assert.equal(node[12].body.changed,false);assert.equal(node[13].body.code,'conflict');
 assert.equal(node[16].body.number,'Q-2026-0002');assert.equal(node[17].body.code,'invalid_state','an expired quote cannot be accepted');
 assert.deepEqual([node[22].body.deleted,node[22].body.retainedAccepted],[1,1]);
 const v=steps.length;assert.equal(JSON.stringify(node[v].sql),JSON.stringify(php[v].sql),'frozen versions and their hashes are byte-identical');assert.equal(JSON.stringify(node[v+2].sql),JSON.stringify(php[v+2].sql));
 assert.match(String(php[v+3].sqlError),/append_only/);assert.match(String(php[v+4].sqlError),/append_only/,'an accepted quote keeps its response');
});
