import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {DeliveryQualityStore,qualityWorkflow,qualityRecords} from './store.ts';

export const store=()=>moduleStore('delivery-quality',(db,tenant)=>new DeliveryQualityStore(db,tenant));
export const api=recordWorkflowModule('delivery-quality','orders',qualityRecords,qualityWorkflow,store,{title:"Job quality checks",itemLabel:"Quality check",
 intro:"Add quality checkpoints to a field-service job (or a manual job). The job itself stays in field service. Assign and start the work; every checkpoint is verified by someone other than the person who opened the check; finish with a checklist and have someone else accept it. A reopen for rework keeps the earlier checkpoints."});
