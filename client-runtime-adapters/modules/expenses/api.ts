import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {ExpensesStore,expensesConfig} from './store.ts';

export const store=()=>moduleStore('expenses',(db,tenant)=>new ExpensesStore(db,tenant));
export const api=queueModule('expenses','orders',expensesConfig,store,{title:'Expense claims',itemLabel:'Claim',
 intro:'Staff submit claims; only the owner approves, rejects or marks them reimbursed. Possible duplicates must be confirmed. Export approved claims to your accountant; no payment or accounting sync happens here.',
 extraQueries:{summary:{owner:true,run:({store})=>({totals:(store as ExpensesStore).summary()})}}});
