import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

test('PHP data import refuses bad files, mappings, datasets, repeated commits and staff imports as Node does',async()=>{
 const base={action:'check',dataset:'products',source:'Old shop',policy:'source-wins'},m={sku:'sku',name:'name',priceMinor:'price'};
 const steps=[
  {as:'owner',body:{...base,csv:'sku,name\n',mapping:m}},
  {as:'owner',body:{...base,csv:'sku,name,price\nA,B,1\n',mapping:{sku:'sku',name:'name'}}},
  {as:'owner',body:{...base,csv:'sku,name,price\nA,B,1\n',mapping:{...m,priceMinor:'cost'}}},
  {as:'owner',body:{...base,csv:'sku,name,price\nA,B,1\n',mapping:{...m,colour:'price'}}},
  {as:'owner',body:{...base,csv:'sku,"name\nA,B',mapping:m}},
  {as:'owner',body:{...base,dataset:'payroll',csv:'a\n1\n',mapping:{}}},
  {as:'owner',body:{...base,policy:'merge',csv:'sku,name,price\nA,B,1\n',mapping:m}},
  {as:'owner',body:{...base,source:'',csv:'sku,name,price\nA,B,1\n',mapping:m}},
  {as:'owner',body:{...base,csv:42,mapping:m}},
  {as:'owner',body:{...base,csv:'sku,name,price\nA,B,1\n',mapping:'sku'}},
  {as:'staff',body:{...base,csv:'sku,name,price\nA,B,1\n',mapping:m}},
  {as:'owner',body:{...base,csv:'sku,name,price\nA,Bread,4.50\n,NoSku,1\n',mapping:m}},
  {as:'owner',body:{action:'commit',jobId:'$11.jobId'}},
  {as:'owner',body:{action:'commit',jobId:'$11.jobId'}},
  {as:'owner',body:{action:'discard',jobId:'$11.jobId'}},
  {as:'owner',body:{action:'commit',jobId:'missing'}},
  {as:'owner',body:{action:'rollback',jobId:'missing'}},
  {as:'staff',body:{action:'commit',jobId:'$11.jobId'}},
  {as:'staff',query:{query:'records',dataset:'payroll'}},
  {as:'staff',tenant:'other',query:{query:'records',dataset:'products'}},
 ];
 const {node,php}=await parity('data-import',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,400,400,400,400,400,400,400,403,200,200,409,409,404,404,403,400,200]);
 assert.equal(node[11].body.quarantined,1,'a row without its key is quarantined');
});
