import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {TradeWatchStore,tradeWorkflow,tradeRecords} from './store.ts';

export const store=()=>moduleStore('trade-watch',(db,tenant)=>new TradeWatchStore(db,tenant));
export const api=recordWorkflowModule('trade-watch','settings',tradeRecords,tradeWorkflow,store,{title:"Trade watch",itemLabel:"Observation",
 intro:"Record an observation from a public authoritative source (a sanctions list update, a customs rule, a tariff change) with its jurisdiction and reviewer. Verify the source while it is current, have the assigned reviewer decide whether it applies, and have someone else accept it onto the watch list. A name match is not a sanctions determination; nothing is fetched or screened automatically."});
