import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {SpendControlStore,spendWorkflow,spendRecords} from './store.ts';

export const store=()=>moduleStore('spend-control',(db,tenant)=>new SpendControlStore(db,tenant));
export const api=recordWorkflowModule('spend-control','orders',spendRecords,spendWorkflow,store,{title:"Budgets",itemLabel:"Budget",
 intro:"Set a budget, approve commitments before money is spent, and record expenses against them in full or in part, plus credit notes. With the expenses module on, each expense must be an approved claim there with the same amount and currency; claims are never created or changed here. Someone else approves the close; a reopen keeps the closed period."});
