import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {CitationsStore,citationsConfig} from './store.ts';

export const store=()=>moduleStore('citations',(db,tenant)=>new CitationsStore(db,tenant));
export const api=queueModule('citations','content',citationsConfig,store,{title:'Directory listings',itemLabel:'Listing',
 intro:'Track each directory listing from proposal to verified. A listing is verified only when its name, address and phone match the owner-confirmed identity and evidence is recorded. Submissions are made by hand on each directory.',
 extraQueries:{identity:{run:({store})=>({identity:(store as CitationsStore).identity()})}},
 extraCommands:{'confirm-identity':{owner:true,fields:['identity'],run:({store,actor,now},b)=>(store as CitationsStore).confirmIdentity(b.identity,actor,now)}}});
api.ui!.forms.unshift({command:'confirm-identity',owner:true,title:'Confirmed business identity (owner)',fields:[{name:'identity.name',label:'Business name',kind:'text',required:true},{name:'identity.address',label:'Address',kind:'text',required:true},{name:'identity.phone',label:'Phone',kind:'text'}],submit:'Confirm',done:'Identity confirmed'});
