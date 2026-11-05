import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {ContinuityStore,continuityWorkflow,continuityRecords} from './store.ts';

export const store=()=>moduleStore('continuity',(db,tenant)=>new ContinuityStore(db,tenant));
export const api=recordWorkflowModule('continuity','settings',continuityRecords,continuityWorkflow,store,{title:"Continuity plans",itemLabel:"Process",
 intro:"For each critical process, document how it is recovered and set recovery-time and data-loss targets. Schedule a drill, record its outage, last good data and recovery times with a recovery test, and have someone else approve it only if the targets were met; otherwise plan a retest. The earlier drills are kept."});
