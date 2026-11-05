import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {backupWorkspace,restoreWorkspace} from '../../../src/backup.mjs';
import {PrivacyService} from '../../../src/privacy-service.mjs';
const codec=()=>createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)});
test('restore rejects missing journals, stale review watermarks, wrong keys and altered archives without publishing a database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-backup-reject-'));const h=harness('cash-flow',{codec:codec()});try{const source=join(dir,'snapshot.gfb'),destination=join(dir,'target.sqlite'),key=Buffer.alloc(32,7),journal=new PrivacyService(h.w).exportErasureJournal();backupWorkspace({workspace:h.w,destination:source,backupKey:key,keyId:'backup1'});const a={source,destination,backupKey:key,codec:codec(),erasureJournal:journal,minimumErasureSequence:0};assert.throws(()=>restoreWorkspace({...a,erasureJournal:null}),/journal/);assert.throws(()=>restoreWorkspace({...a,minimumErasureSequence:1}),/sequence mismatch/);assert.throws(()=>restoreWorkspace({...a,backupKey:Buffer.alloc(32,8)}));const raw=readFileSync(source);raw[raw.length-1]^=1;writeFileSync(source,raw);assert.throws(()=>restoreWorkspace(a));assert.equal(existsSync(destination),false);
 }finally{h.w.close();rmSync(dir,{recursive:true,force:true});}
});
