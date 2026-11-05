import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {SupplierManagementStore,supplierWorkflow,supplierRecords} from './store.ts';

export const store=()=>moduleStore('supplier-management',(db,tenant)=>new SupplierManagementStore(db,tenant));
export const api=recordWorkflowModule('supplier-management','orders',supplierRecords,supplierWorkflow,store,{title:"Supplier offers",itemLabel:"Offer",
 intro:"Record a supplier offer for a quantity of one item, review it while the quote is valid, have someone else approve it, record the purchase, receive it in parts (never beyond the approved quantity) and have someone else close it. With inventory on, a named SKU must exist there; stock movements stay in inventory."});
