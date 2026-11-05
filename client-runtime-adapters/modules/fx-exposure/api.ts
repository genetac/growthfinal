import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {FxExposureStore,fxWorkflow,fxRecords} from './store.ts';

export const store=()=>moduleStore('fx-exposure',(db,tenant)=>new FxExposureStore(db,tenant));
export const api=recordWorkflowModule('fx-exposure','settings',fxRecords,fxWorkflow,store,{title:"Foreign-currency exposures",itemLabel:"Exposure",
 intro:"Record an amount in another currency with the rate you observed. The estimate uses exact arithmetic; a stale rate stops the review and the approval. Someone else approves the plan; the actual home-currency amount closes it with its variance. Nothing here trades or converts money."});
