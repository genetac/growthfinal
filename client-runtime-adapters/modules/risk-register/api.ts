import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {RiskRegisterStore,riskWorkflow,riskRecords} from './store.ts';

export const store=()=>moduleStore('risk-register',(db,tenant)=>new RiskRegisterStore(db,tenant));
export const api=recordWorkflowModule('risk-register','settings',riskRecords,riskWorkflow,store,{title:"Risk register",itemLabel:"Risk",
 intro:"List the risks that matter, with an owner, likelihood and impact. The score is a ranking, not a money estimate. Plan the mitigation, test the control after the plan, and have someone else verify and accept it within the appetite and the review date, or escalate it."});
