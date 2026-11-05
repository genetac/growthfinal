import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {ContractLifecycleStore,contractWorkflow,contractRecords} from './store.ts';

export const store=()=>moduleStore('contract-lifecycle',(db,tenant)=>new ContractLifecycleStore(db,tenant));
export const api=recordWorkflowModule('contract-lifecycle','orders',contractRecords,contractWorkflow,store,{title:"Contracts",itemLabel:"Contract",
 intro:"Keep each contract with its counterparty, dates and required signatories. Record every signature with a receipt; once all have signed, someone else reviews the executed contract inside its effective dates. Renewals are new contract records, never edits; the renewal notice window opens a finding. Nothing is signed here."});
