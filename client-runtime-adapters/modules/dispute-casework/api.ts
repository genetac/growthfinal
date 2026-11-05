import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {DisputeCaseworkStore,disputeWorkflow,disputeRecords} from './store.ts';

export const store=()=>moduleStore('dispute-casework',(db,tenant)=>new DisputeCaseworkStore(db,tenant));
export const api=recordWorkflowModule('dispute-casework','orders',disputeRecords,disputeWorkflow,store,{title:"Payment disputes",itemLabel:"Dispute",
 intro:"Track each payment dispute or chargeback with its amount and exact response deadline. Compile the case with documents and a checklist, have someone else review it, record the submission before the deadline with a receipt, and record the decision with an amount that matches the outcome. Nothing is submitted to a provider from here."});
