import {moduleStore} from '../../kernel/node/runtime.ts';
import {recordWorkflowModule} from '../../kernel/node/workflow.ts';
import {RecruitingStore,recruitingWorkflow,recruitingRecords} from './store.ts';

export const store=()=>moduleStore('recruiting',(db,tenant)=>new RecruitingStore(db,tenant));
export const api=recordWorkflowModule('recruiting','users',recruitingRecords,recruitingWorkflow,store,{title:"Recruiting",itemLabel:"Vacancy",
 intro:"Open a vacancy with its candidates and move each one a stage at a time. Offers and hires need someone other than the person who opened the vacancy, hires never exceed the open positions, and the vacancy closes only when nobody is still active. People decide; nothing is ranked automatically. Erase candidate data when its retention date passes."});
