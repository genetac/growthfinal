import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {ReputationStore,reputationConfig} from './store.ts';

export const store=()=>moduleStore('reputation',(db,tenant)=>new ReputationStore(db,tenant));
export const api=queueModule('reputation','customers',reputationConfig,store,{title:'Feedback and reviews',itemLabel:'Feedback',
 intro:'Log private feedback and public reviews, write a response and track it to completion. Every customer may leave feedback and public reviews regardless of rating; nothing is posted or sent from here.',
 publicTitle:d=>'Feedback'+(d.rating?' '+d.rating+'/5':''),
 publicForm:{title:'Tell us how it went',intro:'Your feedback goes to the team. You can also leave a public review wherever you like.',submit:'Send feedback',done:'Thank you, your feedback was received'}});
