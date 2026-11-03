import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {LocalSeoStore,localSeoConfig} from './store.ts';

export const store=()=>moduleStore('local-seo',(db,tenant)=>new LocalSeoStore(db,tenant));
export const api=queueModule('local-seo','content',localSeoConfig,store,{title:'Business profile changes',itemLabel:'Change',
 intro:'Propose a profile change, get owner approval, apply it on the platform by hand and verify with evidence. Verified values are flagged for a recheck after 90 days. No platform is edited from here.',
 extraQueries:{recheck:{run:({store,now})=>({items:(store as LocalSeoStore).dueForRecheck(now)})}}});
api.ui!.views.push({query:'recheck',title:'Due for recheck',columns:[{key:'title',label:'Change'},{key:'data.platform',label:'Platform'},{key:'data.field',label:'Field'},{key:'updatedAt',label:'Last verified'}],rowActions:[{command:'move',label:'Mark stale',map:{id:'id',revision:'revision'},fields:[{name:'state',label:'State',kind:'select',options:['stale'],required:true}]}]});
