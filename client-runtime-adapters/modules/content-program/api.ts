import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {ContentStore,contentConfig} from './store.ts';

export const store=()=>moduleStore('content-program',(db,tenant)=>new ContentStore(db,tenant));
export const api=queueModule('content-program','content',contentConfig,store,{title:'Content plan',itemLabel:'Piece',
 intro:'Plan each piece from idea to published. Approval is the owner’s and needs supporting facts with every claim checked. Publishing is done by a person in the website or channel; the published link is recorded here.'});
