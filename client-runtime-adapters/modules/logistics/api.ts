import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {LogisticsStore,logisticsWorkflow,logisticsRecords} from './store.ts';

export const store=()=>moduleStore('logistics',(db,tenant)=>new LogisticsStore(db,tenant));
export const api=recordWorkflowModule('logistics','orders',logisticsRecords,logisticsWorkflow,store,{title:"Shipments",itemLabel:"Shipment",
 intro:"Track a shipment from booking to delivery: book it with a carrier reference, dispatch it, record exceptions and resume, deliver it with the delivered units (on time and in full is measured against the promise), and have someone else close it. A named store order must exist in the online store. Nothing is booked with a carrier from here."});
