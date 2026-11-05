import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {PolicyRegisterStore,policyWorkflow,policyRecords} from './store.ts';

export const store=()=>moduleStore('policy-register',(db,tenant)=>new PolicyRegisterStore(db,tenant));
export const api=recordWorkflowModule('policy-register','content',policyRecords,policyWorkflow,store,{title:"Policy register",itemLabel:"Policy revision",
 intro:"Keep each policy revision with its owner and dates. Someone other than the author reviews and publishes it; each person in its scope then acknowledges this revision for themselves with a receipt. An acknowledgement records reading the revision, not behaviour."});
