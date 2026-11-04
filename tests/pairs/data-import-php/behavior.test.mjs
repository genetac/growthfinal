import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const mapping={externalId:'ID',name:'Full name',email:'E-mail',phone:'Phone'};
const csv='﻿ID,Full name,E-mail,Phone\r\n1,"Kaunas, Ada",ada@example.test,+370 600 00001\r\n2,Bo,bo@bad,\r\n3,"Cy ""C"" Lee",cy@example.test,\r\n1,Ada again,ada2@example.test,\r\n4,Dė Šimkutė, de@example.test ,(8) 600-00004\r\n';
test('PHP data import dry-runs with quarantine reasons, commits with a field policy, reports missing records and rolls back like Node',async()=>{
 const steps=[
  {as:'owner',body:{action:'check',dataset:'contacts',source:'Old booking app',csv,mapping,policy:'source-wins'}},
  {as:'owner',query:{query:'quarantine',jobId:'$0.jobId'}},
  {as:'owner',body:{action:'commit',jobId:'$0.jobId'}},
  {as:'staff',query:{query:'records',dataset:'contacts'}},
  {as:'owner',body:{action:'check',dataset:'contacts',source:'Old booking app',csv:'ID,Full name,E-mail,Phone\n1,Ada K,ada@example.test,\n',mapping,policy:'fill-empty-only'}},
  {as:'owner',body:{action:'check',dataset:'contacts',source:'Old booking app',csv:'ID,Full name,E-mail,Phone\n1,Ada K,ada@example.test,\n',mapping,policy:'source-wins'}},
  {as:'owner',body:{action:'commit',jobId:'$5.jobId'}},
  {as:'owner',body:{action:'rollback',jobId:'$0.jobId'}},
  {as:'owner',body:{action:'discard',jobId:'$4.jobId'}},
  {as:'staff',query:{query:'jobs'}},
  {as:'owner',body:{action:'rollback',jobId:'$5.jobId'}},
  {as:'owner',body:{action:'rollback',jobId:'$0.jobId'}},
  {as:'owner',body:{action:'check',dataset:'products',source:'Old shop',csv:'sku,name,price,vat,stock\nA-1,Bread,"4,50",900,12\nB-2,Cake,4.5.0,900,\nC-3,Pie,12,,-3\n',mapping:{sku:'sku',name:'name',priceMinor:'price',taxBasisPoints:'vat',stock:'stock'},policy:'source-wins'}},
  {as:'owner',body:{action:'commit',jobId:'$12.jobId'}},
  {as:'staff',query:{query:'records',dataset:'products'}},
 ];
 const sql=['SELECT name,email,phone,external_id FROM growth_import_contacts_v1 ORDER BY record_key','SELECT sku,name,price_minor,tax_basis_points,stock FROM growth_import_products_v1 ORDER BY sku','SELECT dataset,record_key,data_json FROM import_records ORDER BY dataset,record_key',"UPDATE import_changes SET after_json='{}'"];
 const {node,php}=await parity('data-import',steps,sql);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual([node[0].body.rows,node[0].body.accepted,node[0].body.quarantined,node[0].body.duplicatesInFile],[5,3,2,1]);
 assert.deepEqual(node[1].body.rows.map(r=>[r.line,r.errors[0]]),[[3,'email is not an email'],[5,'duplicate of an earlier row in this file']]);
 assert.deepEqual(node[2].body,{created:3,updated:0,unchanged:0,recordsNow:3});
 assert.deepEqual([node[4].body.unchanged,node[4].body.missingFromSource],[1,2],'fill-empty-only keeps existing values; absent records are reported, never deleted');
 assert.equal(node[7].body.code,'conflict','roll back the later import first');assert.deepEqual(node[10].body,{restored:1,removed:0});assert.deepEqual(node[11].body,{restored:0,removed:3});
 assert.deepEqual([node[12].body.accepted,node[12].body.quarantined],[2,1]);
 const products=node[steps.length+1].sql;assert.deepEqual(products.map(p=>[p.sku,p.price_minor,p.tax_basis_points,p.stock]),[['A-1',450,900,12],['C-3',1200,null,-3]]);
 assert.equal(JSON.stringify(node[steps.length+2]),JSON.stringify(php[steps.length+2]),'stored record JSON is byte-identical');
 assert.match(String(php[steps.length+3].sqlError),/append_only/);
});
