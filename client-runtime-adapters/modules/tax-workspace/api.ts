import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {TaxWorkspaceStore,taxWorkflow,taxRecords} from './store.ts';

export const store=()=>moduleStore('tax-workspace',(db,tenant)=>new TaxWorkspaceStore(db,tenant));
export const api=recordWorkflowModule('tax-workspace','settings',taxRecords,taxWorkflow,store,{title:"Tax obligations",itemLabel:"Obligation",
 intro:"Track each tax obligation and period: prepare it with documents and a checklist, have the assigned qualified reviewer check it, record the filing and its receipt, and let someone else reconcile it. Rules are referenced by version; missing inputs are never treated as zero. Nothing is filed from here."});
