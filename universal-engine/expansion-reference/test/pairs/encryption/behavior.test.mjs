import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {rotateStorageCodec,validateProtectedStorage} from '../../../src/storage-maintenance.mjs';
import {harness} from '../../../fixtures/workflow-harness.mjs';
const codec=(keyId='one')=>createEncryptedCodec({keyId,keys:{[keyId]:Buffer.alloc(32,keyId==='one'?1:3)},fingerprintKey:Buffer.alloc(32,2)});
test('encrypted records, command receipts, evidence and workflow histories survive rotation and reopen',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-crypto-')),path=join(dir,'db.sqlite');try{const h=harness('cash-flow',{path,codec:codec()});h.run();const before=validateProtectedStorage(h.w);assert.ok(before.validatedFields>20);assert.doesNotMatch(h.w.db.prepare('SELECT body FROM mw_records').get().body,/openingMinor/);assert.doesNotMatch(h.w.db.prepare('SELECT response FROM mw_commands LIMIT 1').get().response,/Synthetic/);
  assert.equal(rotateStorageCodec(h.w,codec('two')).keyId,'two');h.w.close();assert.equal(readFileSync(path).includes(Buffer.from('Synthetic evidence.')),false);const w=new ModuleWorkspace(path,{codec:codec('two')});try{assert.equal(w.getRecord({tenant:'tenant',installationId:'site',moduleId:'cash-flow',recordId:'sample'}).record.openingMinor,'10000');assert.equal(validateProtectedStorage(w).validatedFields,before.validatedFields);}finally{w.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('legacy version 1 is migrated without losing records and conversion disables unsafe legacy receipt replays',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-migrate-')),path=join(dir,'db.sqlite');try{const db=new DatabaseSync(path);db.exec(readFileSync(new URL('../../../fixtures/schema-v1.sql',import.meta.url),'utf8'));db.prepare('INSERT INTO mw_installations VALUES(?,?,?)').run('tenant','site','"Legacy business"');db.prepare('INSERT INTO mw_modules VALUES(?,?,?,?,?)').run('tenant','site','cash-flow',1,1);db.prepare('INSERT INTO mw_records VALUES(?,?,?,?,?,?,0,?)').run('tenant','site','cash-flow','old',JSON.stringify({scenarioId:'old',currency:'EUR',openingMinor:'100',asOf:'2026-01-01',horizon:'2026-12-01'}),1,1);db.prepare('INSERT INTO mw_commands VALUES(?,?,?,?)').run('tenant','legacy-command','legacy-payload-hash',JSON.stringify({private:'Synthetic legacy receipt'}));db.close();
  const w=new ModuleWorkspace(path);try{assert.equal(w.db.prepare('SELECT version FROM mw_schema').get().version,3);assert.equal(w.decode('mw_installations',['tenant','site'],w.db.prepare('SELECT name FROM mw_installations').get().name).name,'"Legacy business"');assert.equal(w.getRecord({tenant:'tenant',installationId:'site',moduleId:'cash-flow',recordId:'old'}).record.openingMinor,'100');rotateStorageCodec(w,codec());assert.equal(w.db.prepare('SELECT replayable FROM mw_commands WHERE command_key=?').get('legacy-command').replayable,0);assert.doesNotMatch(w.db.prepare('SELECT response FROM mw_commands WHERE command_key=?').get('legacy-command').response,/Synthetic legacy receipt/);assert.ok(validateProtectedStorage(w).validatedFields>=2);}finally{w.close();}
  const reopened=new ModuleWorkspace(path,{codec:codec()});reopened.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});
