import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {RetentionStore,retentionConfig} from './store.ts';

export const store=()=>moduleStore('customer-retention',(db,tenant)=>new RetentionStore(db,tenant));
export const api=queueModule('customer-retention','customers',retentionConfig,store,{title:'Retention follow-ups',itemLabel:'Follow-up',
 intro:'Plan follow-ups with the segment rule written down. Marketing contact by email, SMS, phone or letter needs recorded permission at the time of contact, and anyone who opted out is blocked. Staff make the contact; nothing is sent from here.',
 extraQueries:{segments:{run:({store})=>({segments:(store as RetentionStore).segments()})}}});
