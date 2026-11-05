import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {OrderOperationsStore,orderWorkflow,orderRecords} from './store.ts';

export const store=()=>moduleStore('order-operations',(db,tenant)=>new OrderOperationsStore(db,tenant));
export const api=recordWorkflowModule('order-operations','orders',orderRecords,orderWorkflow,store,{title:"Order fulfilment",itemLabel:"Order work",
 intro:"Run the fulfilment of an online-store order: its lines come from the store, and the order itself is never changed here. Fulfil lines in parts with receipts, never more than ordered; someone else completes or cancels. Returns are requested, approved or denied by someone else, and received in parts. Manual orders can be used when the store module is not."});
