import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {SecurityEventsStore,securityWorkflow,securityRecords} from './store.ts';

export const store=()=>moduleStore('security-events',(db,tenant)=>new SecurityEventsStore(db,tenant));
export const api=recordWorkflowModule('security-events','users',securityRecords,securityWorkflow,store,{title:"Security events",itemLabel:"Finding",
 intro:"Record each reported security finding, triage it with a measurement, propose containment and have someone else approve it, record containment and recovery, and have another person verify recovery with a test done afterwards. A finding that is not an incident is dismissed only after an independent review. Never paste passwords or keys."});
