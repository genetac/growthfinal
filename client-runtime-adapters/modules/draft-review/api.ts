import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {DraftReviewStore,draftConfig} from './store.ts';

export const store=()=>moduleStore('draft-review',(db,tenant)=>new DraftReviewStore(db,tenant));
export const api=queueModule('draft-review','content',draftConfig,store,{title:'Draft review',itemLabel:'Draft',
 intro:'Record the sources a draft relies on, check every claim, and get owner approval; campaign concepts also need audience permission checked. Approved drafts are handed to a person to use. Nothing is sent, posted or spent from here.'});
