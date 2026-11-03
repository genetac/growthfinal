import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
import {now} from '../crm-pipeline/helpers.mjs';
function setup(){const db=new DatabaseSync(':memory:'),engine=new SqliteEngagement(db,'one');engine.migrate();const contacts=new ContactStore(engine);const add=(name,email)=>contacts.ensure({name,email,createdFrom:'staff',now}).contact.id;return{db,engine,contacts,add};}

test('long chains export all history and do not cross the business boundary',()=>{
 const {db,engine,contacts,add}=setup(),first=add('Original','o@example.test');let root=first;
 contacts.recordConsent(first,'marketing_email','granted',{version:'first-version',source:'fixture',at:now});
 for(let i=0;i<24;i++){const next=add('Alias '+i,'alias'+i+'@example.test');assert.equal(contacts.merge(next,root,{by:'owner',now}).ok,true);root=next;}
 const foreignEngine=new SqliteEngagement(db,'two'),foreignContacts=new ContactStore(foreignEngine),foreign=foreignContacts.ensure({name:'Foreign',email:'foreign@example.test',createdFrom:'staff',now}).contact.id;
 const out=new PrivacyStore(engine).exportContact(first,false);assert.equal(out.contact.id,root);assert.equal(out.contact.mergedFrom.length,24);assert.ok(out.consents.some(c=>c.version==='first-version'));
 assert.equal(new PrivacyStore(foreignEngine).exportContact(first,false),null);assert.throws(()=>foreignContacts.erase(first,{actor:'owner',now}),/contact/i);
 contacts.erase(first,{actor:'owner',now});assert.equal(foreignContacts.get(foreign).name,'Foreign');
});

test('cycles and a failed database write cannot produce partial erasure',()=>{
 const {db,contacts,add}=setup(),a=add('A','a@example.test'),b=add('B','b@example.test');
 assert.equal(contacts.merge(b,a,{by:'owner',now}).ok,true);
 db.prepare('UPDATE eng_contacts SET merged_into=? WHERE id=?').run(a,b);
 assert.equal(contacts.resolve(a),undefined);assert.throws(()=>contacts.erase(a,{actor:'owner',now}),/contact|merge/i);
 assert.equal(contacts.get(a).name,'A');assert.equal(contacts.get(b).name,'B');
 db.prepare('UPDATE eng_contacts SET merged_into=NULL WHERE id=?').run(b);
 const last=[a,b].sort().at(-1);
 db.exec("CREATE TRIGGER fixture_fail BEFORE UPDATE OF pseudonymized_at ON eng_contacts WHEN NEW.id='"+last+"' AND NEW.pseudonymized_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 assert.throws(()=>contacts.erase(a,{actor:'owner',now}),/fixture failure/);assert.equal(contacts.get(a).name,'A');assert.equal(contacts.get(b).name,'B');
});

test('exports scale beyond SQLite bind-variable limits and the merge lookup is indexed',()=>{
 const {db,engine,add}=setup(),root=add('Root','root@example.test');
 const ins=db.prepare("INSERT INTO eng_contacts(id,tenant_id,name,created_from,created_at,merged_into) VALUES(?, 'one','Alias','staff',?,?)");
 for(let i=0;i<1200;i++)ins.run('fixture-'+i,now,root);
 const out=new PrivacyStore(engine).exportContact(root,false);assert.equal(out.contact.mergedFrom.length,1200);
 const indices=db.prepare("PRAGMA index_list('eng_contacts')").all().map(x=>x.name);assert.ok(indices.includes('eng_contacts_merged'));
});


test('the PHP port export queries execute against SQLite with complete tenant-scoped families',()=>{
 const {db,contacts,add}=setup(),a=add('Old','old@example.test'),b=add('Middle','middle@example.test'),root=add('New','new@example.test');
 contacts.recordConsent(a,'marketing_email','granted',{version:'old-consent',source:'fixture',at:now});
 assert.equal(contacts.merge(b,a,{by:'owner',now}).ok,true);assert.equal(contacts.merge(root,b,{by:'owner',now}).ok,true);
 const phpContacts=readFileSync(new URL('../../../client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/ContactStore.php',import.meta.url),'utf8');
 const phpPrivacy=readFileSync(new URL('../../../client-runtime-adapters/overlays/php/almachaab-app/src/Engagement/PrivacyStore.php',import.meta.url),'utf8');
 const family=phpContacts.match(/public const FAMILY_SQL = '([^']+)'/)[1];
 const scope=family+", person_accounts(id) AS (SELECT id FROM eng_accounts WHERE tenant_id = ? AND subject_type = 'contact' AND subject_id IN (SELECT id FROM contact_family)) ";
 const queries=[...phpPrivacy.matchAll(/\$query\("([^"]+)",\s*\[\$t\]\)/g)].map(m=>m[1]);assert.equal(queries.length,8);
 const rows=queries.map(sql=>db.prepare(scope+sql).all(root,'one','one','one'));
 assert.ok(rows[2].some(r=>r.version==='old-consent'));
 assert.ok(queries.every(sql=>db.prepare(scope+sql).all(root,'two','two','two').length===0));
});
