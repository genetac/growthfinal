import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {StaffFeedbackStore,feedbackWorkflow,feedbackRecords} from './store.ts';

export const store=()=>moduleStore('staff-feedback',(db,tenant)=>new StaffFeedbackStore(db,tenant));
export const api=recordWorkflowModule('staff-feedback','users',feedbackRecords,feedbackWorkflow,store,{title:"Staff surveys",itemLabel:"Survey",
 intro:"Run a staff survey and enter its results only as totals per question (1–5 ratings: the sum and how many answered), never individual answers, and never for a group smaller than its minimum size. Others review and close it. Check any anonymity promise in the tool that collected the answers. There is no individual scoring."});
