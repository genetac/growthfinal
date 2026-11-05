import {ModuleWorkspace,recordIdentity} from '../src/module-workspace.mjs';
import {WorkflowStore} from '../src/workflow-store.mjs';
import {workflowDefinition} from '../src/workflow-specs.mjs';
import {stories,storyRecord,startMs} from './workflow-stories.mjs';
export function harness(moduleId,{path=':memory:',codec,create=true}={}){
 let now=startMs,n=0;const w=new ModuleWorkspace(path,{clock:()=>now,...(codec?{codec}:{})}),f=new WorkflowStore(w),base={tenant:'tenant',installationId:'site'},command=(actor='owner')=>({...base,actor,commandKey:'test-'+(++n)});
 if(create){w.createInstallation({...command(),name:'Synthetic installation'});w.configureModule({...command(),moduleId,enabled:true,expectedRevision:0});w.putRecord({...command(),moduleId,record:storyRecord(moduleId),expectedRevision:0});}
 const scope={...base,moduleId,recordId:recordIdentity(moduleId,storyRecord(moduleId))};
 const h={w,f,scope,command,now:()=>now,setNow:value=>{now=value;},start:()=>f.createWorkflow({...command(),...scope,config:stories[moduleId].config,expectedRevision:0}),
  evidence:(kind,{observedAt=new Date(now).toISOString(),validUntil='2026-12-01T00:00:00Z',content='Synthetic evidence. Not a real provider result.'}={})=>{const evidenceId='evidence-'+(++n);f.addEvidence({...command('collector'),...scope,evidenceId,expectedRevision:0,evidence:{kind,content,description:'Synthetic test proof',observedAt,validUntil}});f.verifyEvidence({...command('auditor'),...scope,evidenceId,expectedRevision:1});return evidenceId;},
  step:(s)=>{if(s.atMs)now=s.atMs;const proof=s.evidence??workflowDefinition(moduleId).actions[s.action]?.proof??[];const evidenceIds=proof.map(k=>h.evidence(k));return f.actWorkflow({...command(s.actor??'owner'),...scope,action:s.action,input:s.input??{},evidenceIds,expectedRevision:f.getWorkflow(scope).revision});},
  run:()=>{h.start();let result;for(const s of stories[moduleId].steps)result=h.step(s);return result;}
 };return h;
}
