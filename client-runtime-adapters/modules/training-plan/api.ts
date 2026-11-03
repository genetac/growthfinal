import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {TrainingStore,trainingConfig} from './store.ts';

export const store=()=>moduleStore('training-plan',(db,tenant)=>new TrainingStore(db,tenant));
export const api=queueModule('training-plan','users',trainingConfig,store,{title:'Training plan',itemLabel:'Task',
 intro:'Assign each person the daily tasks of the modules they use. They practise on test data and note what they did; the owner signs off. Use only practice data, never another business’s records.',
 extraCommands:{'assign-module':{owner:true,fields:['person','module','role','tasks','due'],run:({store,actor,now},b)=>(store as TrainingStore).assignModule(String(b.person),String(b.module),String(b.role),b.tasks as string[],String(b.due),actor,now)}}});
api.ui!.forms.unshift({command:'assign-module',owner:true,title:'Assign module training (owner)',fields:[{name:'person',label:'Person',kind:'text',required:true},{name:'module',label:'Module',kind:'text',required:true,hint:'appointments'},{name:'role',label:'Role',kind:'select',options:['owner','manager','front-desk','staff'],required:true},{name:'tasks',label:'Tasks',kind:'list',required:true,hint:'Book a customer, Move a booking, Cancel'},{name:'due',label:'Due',kind:'date',required:true}],submit:'Assign',done:'Training assigned'});
