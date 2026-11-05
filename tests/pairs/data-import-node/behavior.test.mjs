import test from 'node:test';
import assert from 'node:assert/strict';
import {DataImportStore,parseCsv} from '../../../client-runtime-adapters/modules/data-import/store.ts';
import {api} from '../../../client-runtime-adapters/modules/data-import/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';
const mapping={externalId:'ID',name:'Full name',email:'E-mail',phone:'Phone'};
const csv='ID,Full name,E-mail,Phone\r\n1,"Kaunas, Ada",ada@example.test,+370 600 00001\r\n2,Bo,bo@bad,\r\n3,"Cy ""C"" Lee",cy@example.test,\r\n1,Ada again,ada2@example.test,\r\n';

test('a dry run quarantines bad rows with reasons, a commit writes the rest, and rollback restores the previous state',async t=>{
 assert.deepEqual(parseCsv('a,"b,c","d ""e"""\n'),[['a','b,c','d "e"']]);
 const f=packFixture(t,(db,x)=>new DataImportStore(db,x),api),owner=f.admin();
 const c=await f.ok(owner,{action:'check',dataset:'contacts',source:'Old booking app',csv,mapping,policy:'source-wins'});
 assert.deepEqual([c.rows,c.accepted,c.quarantined,c.duplicatesInFile,c.new],[4,2,2,1,2]);
 assert.equal(f.db.prepare('SELECT count(*) n FROM import_records').get().n,0,'a dry run writes no records');
 const q=(await f.query(owner,'quarantine',{jobId:c.jobId})).body.rows;assert.deepEqual(q.map(r=>[r.line,r.errors[0]]),[[3,'email is not an email'],[5,'duplicate of an earlier row in this file']]);
 assert.deepEqual(await f.ok(owner,{action:'commit',jobId:c.jobId}),{created:2,updated:0,unchanged:0,recordsNow:2});
 const v=f.db.prepare("SELECT name,email,phone FROM growth_import_contacts_v1 ORDER BY name").all().map(r=>({...r}));assert.deepEqual(v,[{name:'Cy "C" Lee',email:'cy@example.test',phone:null},{name:'Kaunas, Ada',email:'ada@example.test',phone:'+37060000001'}]);
 const c2=await f.ok(owner,{action:'check',dataset:'contacts',source:'Old booking app',csv:'ID,Full name,E-mail,Phone\n1,Ada K,ada@example.test,\n',mapping,policy:'fill-empty-only'});
 assert.deepEqual([c2.unchanged,c2.missingFromSource],[1,1],'fill-empty-only keeps existing values; a record absent from the file is reported');
 const c3=await f.ok(owner,{action:'check',dataset:'contacts',source:'Old booking app',csv:'ID,Full name,E-mail,Phone\n1,Ada K,ada@example.test,\n',mapping,policy:'source-wins'});
 assert.equal((await f.ok(owner,{action:'commit',jobId:c3.jobId})).updated,1);assert.equal(f.db.prepare("SELECT name FROM growth_import_contacts_v1 WHERE external_id='1'").get().name,'Ada K');
 assert.equal((await f.call(owner,{action:'rollback',jobId:c.jobId})).status,409,'roll back the later import first');
 assert.deepEqual(await f.ok(owner,{action:'rollback',jobId:c3.jobId}),{restored:1,removed:0});assert.equal(f.db.prepare("SELECT name FROM growth_import_contacts_v1 WHERE external_id='1'").get().name,'Kaunas, Ada');
 assert.deepEqual(await f.ok(owner,{action:'rollback',jobId:c.jobId}),{restored:0,removed:2});assert.equal(f.db.prepare('SELECT count(*) n FROM import_records').get().n,0);
});
