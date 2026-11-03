import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {ChangeRequestsStore,changeConfig} from './store.ts';

export const store=()=>moduleStore('change-requests',(db,tenant)=>new ChangeRequestsStore(db,tenant));
export const api=queueModule('change-requests','settings',changeConfig,store,{title:'Support and change requests',itemLabel:'Request',
 intro:'Report faults and ask for changes. Work starts only after the owner agrees the scope; a request is done only after the result is checked. Response times are those in your support agreement, not promised here.'});
