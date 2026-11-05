import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {fixture} from '../../../fixtures/records.mjs';
test('single prototype database can be backed up and reopened with records and relationships',()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-recovery-')),w=new ModuleWorkspace(join(dir,'live.sqlite')),s={tenant:'t',installationId:'site',actor:'owner'};let restored;
 try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});for(const m of ['risk-register','continuity'])w.configureModule({...s,commandKey:`enable-${m}`,moduleId:m,enabled:true,expectedRevision:0});
  w.putRecord({...s,commandKey:'risk',moduleId:'risk-register',record:fixture('risk-register'),expectedRevision:0});w.putRecord({...s,commandKey:'continuity',moduleId:'continuity',record:fixture('continuity'),expectedRevision:0});
  w.configureConnection({...s,commandKey:'connect',moduleA:'risk-register',moduleB:'continuity',enabled:true,expectedRevision:0});
  const link={...s,commandKey:'link',fromModule:'risk-register',fromRecord:'sample',toModule:'continuity',toRecord:'sample',relation:'impacts'};w.linkRecords(link);
  const copy=join(dir,'backup.sqlite');w.db.prepare('VACUUM INTO ?').run(copy);restored=new ModuleWorkspace(copy);
  assert.equal(restored.getLinked(link).from.record.riskId,'sample');assert.equal(restored.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{restored?.close();w.close();rmSync(dir,{recursive:true,force:true});}
});
