import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
import {fixture,now} from '../crm-pipeline/helpers.mjs';

test('a person receives the identifiers retained on all of their merged contact records',async()=>{
 const {engine,contacts,add}=await fixture(),first=add('First','first@example.test'),middle=add('Middle','middle@example.test'),root=add('Current','current@example.test');
 contacts.merge(middle,first,{by:'owner',now});contacts.merge(root,middle,{by:'owner',now});
 const out=new PrivacyStore(engine).exportContact(first,false),aliases=out.mergedContacts;
 assert.equal(aliases.length,2);assert.deepEqual(new Set(aliases.map(x=>x.email)),new Set(['first@example.test','middle@example.test']));
 assert.equal(out.contact.email,'current@example.test');
 contacts.erase(first,{actor:'owner',now});
 const erased=new PrivacyStore(engine).exportContact(root,false);assert.ok(erased.mergedContacts.every(x=>x.email===null&&x.name===''&&x.pseudonymizedAt!==null));
});
