import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {AccessReviewStore,accessConfig} from './store.ts';

export const store=()=>moduleStore('access-review',(db,tenant)=>new AccessReviewStore(db,tenant));
export const api=queueModule('access-review','users',accessConfig,store,{title:'Access reviews',itemLabel:'Check',
 intro:'Review who can reach each system. Record what you found, the accounts removed or secrets rotated, and the next review date; only the owner confirms a check. Never paste passwords or keys here.',
 extraCommands:{'start-cycle':{owner:true,fields:['due'],run:({store,actor,now},b)=>(store as AccessReviewStore).startCycle(String(b.due),actor,now)}}});
api.ui!.forms.unshift({command:'start-cycle',owner:true,title:'Start a review cycle (owner)',fields:[{name:'due',label:'Due',kind:'date',required:true}],submit:'Create checks',done:'Checks created'});
