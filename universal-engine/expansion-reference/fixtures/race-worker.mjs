import {parentPort,workerData} from 'node:worker_threads';
import {ModuleWorkspace} from '../src/module-workspace.mjs';
const w=new ModuleWorkspace(workerData.path);
parentPort.postMessage('ready');
parentPort.once('message',()=>{
 try{const value=w.putRecord(workerData.command);parentPort.postMessage({ok:true,revision:value.revision});}
 catch(e){parentPort.postMessage({ok:false,error:e.message});}
 finally{w.close();}
});
