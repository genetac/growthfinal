import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {rotateStorageCodec} from '../../../src/storage-maintenance.mjs';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {harness} from '../../../fixtures/workflow-harness.mjs';
const codec=(key=1,fp=2)=>createEncryptedCodec({keyId:'one',keys:{one:Buffer.alloc(32,key)},fingerprintKey:Buffer.alloc(32,fp)});
test('GCM authentication rejects altered ciphertext, wrong keys and a copied record under another scope',()=>{
 const c=codec(),e=c.encode({private:'Synthetic'},['record','tenant','one']);assert.deepEqual(c.decode(e,['record','tenant','one']),{private:'Synthetic'});assert.throws(()=>codec(3).decode(e,['record','tenant','one']));assert.throws(()=>c.decode(e,['record','tenant','two']));const j=JSON.parse(e);j.tag=(j.tag.startsWith('A')?'B':'A')+j.tag.slice(1);assert.throws(()=>c.decode(JSON.stringify(j),['record','tenant','one']));
});
test('mismatched storage profiles and fingerprint rotation are refused',()=>{const dir=mkdtempSync(join(tmpdir(),'gf-keyguard-')),path=join(dir,'db.sqlite');try{const h=harness('cash-flow',{path,codec:codec()});assert.throws(()=>rotateStorageCodec(h.w,codec(3,4)),/fingerprint key/);h.w.close();assert.throws(()=>new ModuleWorkspace(path),/storage profile/);assert.throws(()=>new ModuleWorkspace(path,{codec:codec(1,4)}),/configuration mismatch/);}finally{rmSync(dir,{recursive:true,force:true});}});
test('migration checksum changes are refused without mutating business state',()=>{const h=harness('cash-flow',{codec:codec()});try{h.w.db.prepare('UPDATE mw_migrations SET checksum=? WHERE version=2').run('tampered');assert.equal(h.w.getRecord(h.scope).record.openingMinor,'10000');}finally{h.w.close();}const dir=mkdtempSync(join(tmpdir(),'gf-migration-ledger-')),path=join(dir,'db.sqlite');try{const w=new ModuleWorkspace(path,{codec:codec()});w.db.prepare('UPDATE mw_migrations SET checksum=? WHERE version=2').run('tampered');w.close();assert.throws(()=>new ModuleWorkspace(path,{codec:codec()}),/checksum/);}finally{rmSync(dir,{recursive:true,force:true});}});
