import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {ComplianceWorkspaceStore,complianceWorkflow,complianceRecords} from './store.ts';

export const store=()=>moduleStore('compliance-workspace',(db,tenant)=>new ComplianceWorkspaceStore(db,tenant));
export const api=recordWorkflowModule('compliance-workspace','users',complianceRecords,complianceWorkflow,store,{title:"Compliance obligations",itemLabel:"Obligation",
 intro:"Keep each obligation (a licence, inspection or certificate) with the evidence kinds it requires and when that evidence expires. Evidence is submitted, reviewed and accepted by people other than the author; the obligation is active until the evidence expires or it is revoked. This records evidence; it is not legal advice."});
