import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SqliteEngagement} from '../../../engagement/adapters/sqlite/store.ts';
import {ContactStore} from '../../../engagement/adapters/sqlite/contacts.ts';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
const now='2026-11-02T12:00:00.000Z';
test('merged identifiers are not leaked into another customer or business export',()=>{
 const db=new DatabaseSync(':memory:'),a=new SqliteEngagement(db,'a');a.migrate();const ca=new ContactStore(a),add=(store,name)=>store.ensure({name,email:name+'@example.test',createdFrom:'staff',now}).contact.id;
 const old=add(ca,'old'),root=add(ca,'root'),unrelated=add(ca,'unrelated');ca.merge(root,old,{by:'owner',now});
 const b=new SqliteEngagement(db,'b'),cb=new ContactStore(b),other=add(cb,'foreign');
 assert.equal(new PrivacyStore(b).exportContact(old,false),null);
 assert.deepEqual(new PrivacyStore(a).exportContact(unrelated,false).mergedContacts,[]);
 assert.deepEqual(new PrivacyStore(b).exportContact(other,false).mergedContacts,[]);
});
