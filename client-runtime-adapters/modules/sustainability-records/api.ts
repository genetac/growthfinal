import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {SustainabilityRecordsStore,sustainabilityWorkflow,sustainabilityRecords} from './store.ts';

export const store=()=>moduleStore('sustainability-records',(db,tenant)=>new SustainabilityRecordsStore(db,tenant));
export const api=recordWorkflowModule('sustainability-records','settings',sustainabilityRecords,sustainabilityWorkflow,store,{title:"Sustainability records",itemLabel:"Measurement",
 intro:"Record a measured quantity for a period and convert it with a named, versioned factor whose unit and source match the measurement. The calculation is exact and rounds half up; others review and approve it while the factor is valid. No certification is implied."});
