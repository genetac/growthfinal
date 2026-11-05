import {parentPort,workerData} from 'node:worker_threads';
import {ModuleWorkspace} from '../src/module-workspace.mjs';
import {WorkflowStore} from '../src/workflow-store.mjs';
import {createEncryptedCodec} from '../src/storage-codec.mjs';
const codec=createEncryptedCodec({keyId:'test',keys:{test:Buffer.alloc(32,1)},fingerprintKey:Buffer.alloc(32,2)}),w=new ModuleWorkspace(workerData.path,{codec,clock:()=>workerData.now});
try{if(workerData.mode==='crash')w.command({tenant:'tenant',installationId:'site',actor:'owner',commandKey:'crash-command'},'crash-fixture',()=>{},()=>{w.db.prepare('UPDATE mw_workflows SET state=?').run('corrupted-uncommitted');process.exit(9);});
 else parentPort.postMessage({result:new WorkflowStore(w).actWorkflow({tenant:'tenant',installationId:'site',moduleId:'delivery-quality',recordId:'sample',actor:'owner',commandKey:workerData.key,action:'assign',input:{assigneeId:workerData.key},evidenceIds:[],expectedRevision:1})});
}catch(e){parentPort.postMessage({error:e.message});}finally{w.close();}
