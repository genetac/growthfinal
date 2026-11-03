import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {PrivacyRequestsStore,privacyConfig} from './store.ts';

export const store=()=>moduleStore('privacy-requests',(db,tenant)=>new PrivacyRequestsStore(db,tenant));
export const api=queueModule('privacy-requests','customers',privacyConfig,store,{title:'Privacy requests',itemLabel:'Request',
 intro:'Each request gets a 30-day due date. Confirm identity before acting, run the export or erase action in each module that holds the person’s data and record what was done. Completing or refusing is the owner’s decision; take advice where the law is unclear.',
 publicTitle:d=>'Privacy request: '+String(d.type??'request'),
 publicForm:{title:'Ask about your personal data',intro:'We will confirm your identity before acting and reply within one month.',submit:'Send request',done:'Request received'}});
