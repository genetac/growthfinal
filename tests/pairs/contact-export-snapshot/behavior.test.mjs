import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
import {fixture} from './helpers.mjs';

test('one access export holds a consistent database transaction against a concurrent writer',t=>{
 const {db,other,engine,id}=fixture(t),prepare=db.prepare.bind(db);let reads=0,attempted=false;
 db.prepare=sql=>{
  if(sql.startsWith('SELECT * FROM eng_contacts')&&++reads===2){
   attempted=true;
   assert.throws(()=>other.prepare('UPDATE eng_contacts SET name=? WHERE id=?').run('Concurrent',id),/locked|busy/i);
  }
  return prepare(sql);
 };
 const out=new PrivacyStore(engine).exportContact(id,false);db.prepare=prepare;
 assert.equal(attempted,true);assert.equal(out.contact.name,'Original');
 other.prepare('UPDATE eng_contacts SET name=? WHERE id=?').run('Concurrent',id);
 assert.equal(new PrivacyStore(engine).exportContact(id,false).contact.name,'Concurrent');
});
