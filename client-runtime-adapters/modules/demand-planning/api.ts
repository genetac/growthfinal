import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {DemandPlanningStore,demandWorkflow,demandRecords} from './store.ts';

export const store=()=>moduleStore('demand-planning',(db,tenant)=>new DemandPlanningStore(db,tenant));
export const api=recordWorkflowModule('demand-planning','orders',demandRecords,demandWorkflow,store,{title:"Demand forecasts",itemLabel:"Series",
 intro:"Enter the attested history of units per period for one item. Three simple baselines are backtested on held-out periods; someone else chooses and justifies a forecast that must equal a tested baseline, another person approves it, and the actual units close it. Sales are not automatically demand."});
