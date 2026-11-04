import test from 'node:test';
import assert from 'node:assert/strict';
import {DataImportStore} from '../../../client-runtime-adapters/modules/data-import/store.ts';
import {api} from '../../../client-runtime-adapters/modules/data-import/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';

test('bad files, mappings and amounts, repeated commits, history edits and staff imports are refused',async t=>{
 const f=packFixture(t,(db,x)=>new DataImportStore(db,x),api),owner=f.admin();
 const base={action:'check',dataset:'products',source:'Old shop',policy:'source-wins'};
 assert.equal((await f.call(owner,{...base,csv:'sku,name\n',mapping:{sku:'sku',name:'name',priceMinor:'price'}})).status,400,'no data rows');
 assert.equal((await f.call(owner,{...base,csv:'sku,name,price\nA,B,1\n',mapping:{sku:'sku',name:'name'}})).status,400,'required field not mapped');
 assert.equal((await f.call(owner,{...base,csv:'sku,name,price\nA,B,1\n',mapping:{sku:'sku',name:'name',priceMinor:'cost'}})).status,400,'unknown column');
 assert.equal((await f.call(owner,{...base,csv:'sku,"name\nA,B',mapping:{sku:'sku',name:'name'}})).status,400,'unclosed quote');
 assert.equal((await f.call(owner,{...base,dataset:'payroll',csv:'a\n1\n',mapping:{}})).status,400);
 const c=await f.ok(owner,{...base,csv:'sku,name,price\nA,Bread,4.50\nB,Cake,4.5.0\nC,Pie,12,30\n',mapping:{sku:'sku',name:'name',priceMinor:'price'}});
 assert.deepEqual([c.accepted,c.quarantined],[2,1]);assert.equal(f.store.quarantine(c.jobId)[0].errors[0],'priceMinor is not an amount like 12.50');
 await f.ok(owner,{action:'commit',jobId:c.jobId});assert.equal((await f.call(owner,{action:'commit',jobId:c.jobId})).body.code,'invalid_state','a commit runs once');
 assert.equal(f.db.prepare("SELECT price_minor FROM growth_import_products_v1 WHERE sku='A'").get().price_minor,450);
 assert.throws(()=>f.db.exec('UPDATE import_changes SET after_json=\'{}\''),/append_only/);
 assert.equal((await f.call(f.admin({owner:false}),{...base,csv:'sku,name,price\nA,B,1\n',mapping:{sku:'sku',name:'name',priceMinor:'price'}})).status,403);
 assert.deepEqual(f.other('b').records('products'),[]);
});
