import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {EsignStore} from './store.ts';

export const store=()=>moduleStore('esign',(db,tenant)=>new EsignStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<EsignStore>={
 module:'esign',permission:'orders',publicLimit:30,
 queries:{list:{run:({store})=>({documents:store.list()})},evidence:{run:({store},p)=>store.evidence(String(p.get('id')||''))}},
 commands:{
  draft:{fields:['document'],run:({store,actor,now},b:B)=>store.draft(b.document,actor,now)},
  send:{owner:true,fields:['id','revision'],run:({store,actor,now},b:B)=>store.send(String(b.id),b.revision as number,actor,now)},
  cancel:{owner:true,fields:['id','reason','revision'],run:({store,actor,now},b:B)=>store.cancel(String(b.id),String(b.reason),b.revision as number,actor,now)},
 },
 publicCommands:{
  view:{fields:['key'],run:({store,now},b:B)=>store.view(String(b.key),now)},
  sign:{fields:['key','typedName','consent','documentSha256'],run:({store,now},b:B)=>store.sign(String(b.key),b as never,now)},
  decline:{fields:['key','reason'],run:({store,now},b:B)=>store.decline(String(b.key),String(b.reason),now)},
 },
 ui:{title:'Document signing',intro:'Simple electronic signatures only: the text is frozen with a SHA-256 hash when sent, each signer gets a private link, types their name and confirms. Every step is chained by hash. For contracts that need an advanced or qualified signature, use a certified provider.',
  views:[{query:'list',title:'Documents',columns:[{key:'title',label:'Title'},{key:'state',label:'State'},{key:'signed',label:'Signed'},{key:'signers',label:'Signers'},{key:'expiresOn',label:'Expires'}],
   rowActions:[{command:'send',label:'Send',owner:true,confirm:'Freeze this text and create signing links?',map:{id:'id',revision:'revision'}},{command:'cancel',label:'Cancel',owner:true,fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{id:'id',revision:'revision'}}]},
   {query:'evidence',title:'Evidence',params:[{name:'id',label:'Document ID',kind:'text',required:true}],columns:[{key:'seq',label:'#'},{key:'event',label:'Event'},{key:'at',label:'When'},{key:'detail',label:'Detail'},{key:'hash',label:'Hash'}]}],
  forms:[{command:'draft',title:'New document',intro:'Signers as JSON: [{"name":"Ada Client","email":"ada@example.lt"}]',fields:[{name:'document.title',label:'Title',kind:'text',required:true},{name:'document.body',label:'Full text',kind:'textarea',required:true},{name:'document.signers',label:'Signers',kind:'json',required:true},{name:'document.expiresOn',label:'Expires on',kind:'date'}],submit:'Save draft'}]},
};
