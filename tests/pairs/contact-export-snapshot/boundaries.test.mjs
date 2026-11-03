import test from 'node:test';
import assert from 'node:assert/strict';
import {PrivacyStore} from '../../../engagement/adapters/sqlite/privacy.ts';
import {fixture} from './helpers.mjs';

test('a failed export releases its transaction and nested exports use the caller transaction',t=>{
 const {db,other,engine,id}=fixture(t),prepare=db.prepare.bind(db);let injected=false;
 db.prepare=sql=>{if(sql.includes('SELECT purpose, state, version, source, at')&&!injected){injected=true;throw Error('injected read failure');}return prepare(sql);};
 assert.throws(()=>new PrivacyStore(engine).exportContact(id,false),/injected read failure/);db.prepare=prepare;
 other.prepare('UPDATE eng_contacts SET name=? WHERE id=?').run('After failure',id);
 assert.equal(engine.tx(()=>new PrivacyStore(engine).exportContact(id,false)).contact.name,'After failure');
 assert.equal(new PrivacyStore(engine).exportContact('missing',false),null);
});
