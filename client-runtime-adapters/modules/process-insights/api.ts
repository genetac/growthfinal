import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {ProcessInsightsStore,processWorkflow,processRecords} from './store.ts';

export const store=()=>moduleStore('process-insights',(db,tenant)=>new ProcessInsightsStore(db,tenant));
export const api=recordWorkflowModule('process-insights','orders',processRecords,processWorkflow,store,{title:"Process timing",itemLabel:"Case",
 intro:"Follow one case of a defined process through its stages in order (for example quote request, quote sent, accepted, invoiced). Each stage is recorded once with when it happened and execution evidence; the case completes at the last stage with its elapsed time."});
