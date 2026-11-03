import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {OnboardingStore,onboardingConfig} from './store.ts';

export const store=()=>moduleStore('staff-onboarding',(db,tenant)=>new OnboardingStore(db,tenant));
export const api=queueModule('staff-onboarding','users',onboardingConfig,store,{title:'Onboarding and offboarding',itemLabel:'Task',
 intro:'Start a standard checklist for a person, then work through it. Tasks that remove access cannot be skipped and need evidence. Keep only the staff details the checklist needs.',
 extraCommands:{'start-flow':{owner:true,fields:['person','flow','startDate'],run:({store,actor,now},b)=>(store as OnboardingStore).startFlow(String(b.person),b.flow as 'onboarding',String(b.startDate),actor,now)}}});
api.ui!.forms.unshift({command:'start-flow',owner:true,title:'Start a checklist (owner)',fields:[{name:'person',label:'Staff member',kind:'text',required:true},{name:'flow',label:'Flow',kind:'select',options:['onboarding','offboarding'],required:true},{name:'startDate',label:'Start or last day',kind:'date',required:true}],submit:'Create checklist',done:'Checklist created'});
