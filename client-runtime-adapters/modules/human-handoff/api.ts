import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {HandoffStore,handoffConfig} from './store.ts';

export const store=()=>moduleStore('human-handoff',(db,tenant)=>new HandoffStore(db,tenant));
export const api=queueModule('human-handoff','customers',handoffConfig,store,{title:'Support inbox',itemLabel:'Request',
 intro:'Every customer request stays visible until resolved: unassigned and overdue items are flagged. Replies are sent by staff through their own channel; no message is sent from here.',
 publicTitle:d=>String(d.message??'Request').slice(0,80),
 publicForm:{title:'Contact the team',intro:'Your details are used only to answer this request.',submit:'Send',done:'Request received'}});
