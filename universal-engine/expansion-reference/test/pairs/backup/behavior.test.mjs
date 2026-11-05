import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {createEncryptedCodec} from '../../../src/storage-codec.mjs';
import {backupWorkspace,restoreWorkspace} from '../../../src/backup.mjs';
import {PrivacyService} from '../../../src/privacy-service.mjs';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {AccessController,allOperatorGrants} from '../../../src/secure-runtime.mjs';
const codec=()=>createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)});
test('encrypted restore reapplies later erasures, revokes restored credentials and preserves unaffected records',()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-backup-'));let h;try{h=harness('cash-flow',{path:join(dir,'db.sqlite'),codec:codec()});h.run();const p=new PrivacyService(h.w),access=new AccessController(h.w),token=access.issueToken({...h.scope,actor:'owner',grants:allOperatorGrants(),expiresAtMs:h.now()+60000});p.registerSubject({...h.command(),...h.scope,subjectRef:'p1'});const snapshot=join(dir,'encrypted.gfb'),key=Buffer.alloc(32,7);backupWorkspace({workspace:h.w,destination:snapshot,backupKey:key,keyId:'backup1'});
  p.eraseSubject({...h.command(),...h.scope,subjectRef:'p1',requestRef:'erasure1',expectedRecords:p.exportSubject({...h.scope,subjectRef:'p1'}).items});const journal=p.exportErasureJournal(),dest=join(dir,'restored.sqlite');const restored=restoreWorkspace({source:snapshot,destination:dest,backupKey:key,codec:codec(),erasureJournal:journal,minimumErasureSequence:journal.body.sequence});assert.equal(restored.credentialsRevoked,true);assert.equal(restored.erasureSequence,1);
  const w=new ModuleWorkspace(dest,{codec:codec()});try{assert.throws(()=>w.getRecord(h.scope),/unavailable/);assert.throws(()=>new AccessController(w).authenticate(token.token),/invalid_credentials/);assert.equal(w.db.prepare('SELECT COUNT(*) AS n FROM mw_installations').get().n,1);assert.equal(w.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(w.db.prepare('SELECT COUNT(*) AS n FROM mw_evidence').get().n,0);}finally{w.close();}
 }finally{h?.w.close();rmSync(dir,{recursive:true,force:true});}
});
