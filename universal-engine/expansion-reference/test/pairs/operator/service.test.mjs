import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
// Repair 2026-11-05 (Windows audit): the script path uses fileURLToPath; Windows has no SIGTERM delivery, so there the process
// is terminated and only the POSIX run checks the graceful drain.
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {createKeyfile,loadCodec} from '../../../src/operator-config.mjs';
import {AccessController,allOperatorGrants} from '../../../src/secure-runtime.mjs';

test('real service process starts against private storage, handles an authenticated request and drains on SIGTERM',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'gf-service-'));let child;
 try{
  const keyfile=join(dir,'keys.json'),path=join(dir,'modules.sqlite');createKeyfile(keyfile);const w=new ModuleWorkspace(path,{codec:loadCodec(keyfile)});w.createInstallation({tenant:'tenant',installationId:'site',actor:'operator',commandKey:'init',name:'Synthetic'});const c=new AccessController(w).issueToken({tenant:'tenant',installationId:'site',actor:'operator',grants:allOperatorGrants(),expiresAtMs:Date.now()+60000});w.close();
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  child=spawn(process.execPath,[fileURLToPath(new URL('../../../bin/serve.mjs',import.meta.url))],{env:{...process.env,GF_DB_PATH:path,GF_KEYFILE:keyfile,GF_ERASURE_LEDGER:join(dir,'erasures.sqlite'),GF_BIND_HOST:'127.0.0.1',GF_PORT:String(port)},stdio:['ignore','pipe','pipe']});let stderr='';child.stderr.on('data',x=>{stderr+=x;});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('service startup timeout')),5000);child.once('error',e=>{clearTimeout(timer);reject(e);});child.once('exit',()=>{clearTimeout(timer);reject(new Error('service exited during startup: '+stderr));});child.stdout.on('data',x=>{if(String(x).includes('listening on')){clearTimeout(timer);resolve();}});});
  const response=await fetch(`http://127.0.0.1:${port}/v1/command`,{method:'POST',headers:{authorization:`Bearer ${c.token}`,'content-type':'application/json'},body:JSON.stringify({operation:'listModules',commandKey:null,input:{}})});assert.equal(response.status,200);assert.deepEqual((await response.json()).result,[]);
  const exit=once(child,'exit');child.kill('SIGTERM');const [code,signal]=await exit;if(process.platform!=='win32'){assert.equal(code,0);assert.equal(signal,null);}assert.equal(stderr.includes(c.token),false);
 }finally{if(child&&child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await once(child,'exit');}rmSync(dir,{recursive:true,force:true});}
});
