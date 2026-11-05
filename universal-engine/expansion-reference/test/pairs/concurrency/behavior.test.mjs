import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {fixture} from '../../../fixtures/records.mjs';
test('two real workers racing on the same revision apply at most one update',{timeout:10000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-race-')),path=join(dir,'workspace.sqlite'),s={tenant:'t',installationId:'site',actor:'owner'};let w=new ModuleWorkspace(path);let workers=[];
 try{
  w.createInstallation({...s,commandKey:'create',name:'Demo'});w.configureModule({...s,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  w.putRecord({...s,commandKey:'initial',moduleId:'risk-register',record:fixture('risk-register'),expectedRevision:0});
  workers=[2,3].map((impact,i)=>new Worker(new URL('../../../fixtures/race-worker.mjs',import.meta.url),{workerData:{path,command:{...s,commandKey:`update-${i}`,moduleId:'risk-register',record:{...fixture('risk-register'),impact},expectedRevision:1}}}));
  await Promise.all(workers.map(x=>once(x,'message')));const waiting=workers.map(x=>once(x,'message'));for(const x of workers)x.postMessage('go');const results=(await Promise.all(waiting)).map(x=>x[0]);
  assert.equal(results.filter(x=>x.ok).length,1);assert.match(results.find(x=>!x.ok).error,/stale record revision/);assert.equal(w.getRecord({...s,moduleId:'risk-register',recordId:'sample'}).revision,2);
 }finally{await Promise.all(workers.map(x=>x.terminate()));w.close();rmSync(dir,{recursive:true,force:true});}
});
