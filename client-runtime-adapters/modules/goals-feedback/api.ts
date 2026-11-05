import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {GoalsFeedbackStore,goalsWorkflow,goalsRecords} from './store.ts';

export const store=()=>moduleStore('goals-feedback',(db,tenant)=>new GoalsFeedbackStore(db,tenant));
export const api=recordWorkflowModule('goals-feedback','users',goalsRecords,goalsWorkflow,store,{title:"Goals",itemLabel:"Goal",
 intro:"Set a goal with measurable milestones and record progress as dated observations, each once and in order. Targets change only with someone else’s approval and a reason, and every earlier target is kept. Request a review once every milestone is met; someone else approves it. Private feedback is not stored here."});
