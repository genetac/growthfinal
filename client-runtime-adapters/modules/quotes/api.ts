import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {QuotesStore} from './store.ts';

export const store=()=>moduleStore('quotes',(db,tenant)=>new QuotesStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<QuotesStore>={
 module:'quotes',permission:'orders',publicLimit:30,
 queries:{
  list:{run:({store,now},p)=>({quotes:store.list(p.get('state')||undefined,now)})},
  document:{run:({store},p)=>store.document(String(p.get('id')||''))},
  accepted:{run:({store},p)=>store.accepted(String(p.get('id')||''))},
  export:{owner:true,run:({store},p)=>({quotes:store.exportFor(String(p.get('email')||''))})},
 },
 commands:{
  'save-settings':{owner:true,fields:['business','revision'],run:({store,now},b:B)=>store.saveSettings(b.business,b.revision as number,now)},
  'save-draft':{fields:['id','quote','revision'],run:({store,actor,now},b:B)=>store.saveDraft((b.id as string)||null,b.quote,(b.revision as number)??0,actor,now)},
  send:{fields:['id','revision'],run:({store,actor,now},b:B)=>{const r=store.send(String(b.id),b.revision as number,actor,now);return {...r,customerPath:'/growth-document.html?module=quotes#key='+r.link};}},
  revise:{fields:['id','revision'],run:({store,actor,now},b:B)=>store.revise(String(b.id),b.revision as number,actor,now)},
  withdraw:{fields:['id','revision'],run:({store,actor,now},b:B)=>store.withdraw(String(b.id),b.revision as number,actor,now)},
  'record-response':{fields:['id','response','note'],run:({store,actor,now},b:B)=>store.recordResponse(String(b.id),b.response as 'accepted',String(b.note),actor,now)},
  'erase-customer':{owner:true,fields:['email'],run:({store,now},b:B)=>store.eraseCustomer(String(b.email),now)},
 },
 publicCommands:{
  view:{fields:['key'],run:({store,now},b:B)=>store.view(String(b.key),now)},
  accept:{fields:['key','version'],run:({store,now},b:B)=>store.customerRespond(String(b.key),b.version as number,'accepted',now)},
  decline:{fields:['key','version'],run:({store,now},b:B)=>store.customerRespond(String(b.key),b.version as number,'declined',now)},
 },
 ui:{title:'Quotes',intro:'Each sent version is frozen and numbered. Share the customer path returned by Send; it shows only that quote and records an accept or decline for that exact version. Acceptance is a recorded response, not an electronic signature.',
  views:[{query:'list',title:'Quotes',params:[{name:'state',label:'State',kind:'select',options:['draft','sent','accepted','declined','withdrawn']}],
   columns:[{key:'number',label:'Number'},{key:'version',label:'Ver.'},{key:'state',label:'State'},{key:'customer',label:'Customer'},{key:'totalMinor',label:'Total',money:'currency'},{key:'validUntil',label:'Valid until'},{key:'expired',label:'Expired'}],
   rowActions:[{command:'send',label:'Send',confirm:'Freeze and send this version?',map:{id:'id',revision:'revision'}},{command:'revise',label:'Revise',map:{id:'id',revision:'revision'}},{command:'withdraw',label:'Withdraw',confirm:'Withdraw this quote?',map:{id:'id',revision:'revision'}},
    {command:'record-response',label:'Record response',fields:[{name:'response',label:'Response',kind:'select',options:['accepted','declined'],required:true},{name:'note',label:'How it was received',kind:'text',required:true}],map:{id:'id'}}]}],
  forms:[
   {command:'save-draft',title:'New quote',fields:[{name:'quote.title',label:'Title',kind:'text'},{name:'quote.customer.name',label:'Customer name',kind:'text',required:true},{name:'quote.customer.email',label:'Customer email',kind:'email'},{name:'quote.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'quote.lines',label:'Lines',kind:'lines',required:true,hint:'1 | Website design | 1500.00 | 21'},{name:'quote.validUntil',label:'Valid until (blank = default)',kind:'date'},{name:'quote.terms',label:'Terms',kind:'textarea'}],submit:'Save draft',done:'Draft saved'},
   {command:'save-settings',owner:true,title:'Business details (owner)',fields:[{name:'business.name',label:'Business name',kind:'text',required:true},{name:'business.address',label:'Address',kind:'textarea',required:true},{name:'business.taxId',label:'Tax ID',kind:'text'},{name:'business.email',label:'Email',kind:'email'},{name:'business.prefix',label:'Number prefix',kind:'text',required:true,hint:'Q'},{name:'business.validDays',label:'Default validity (days)',kind:'number',required:true},{name:'business.terms',label:'Default terms',kind:'textarea'},{name:'revision',label:'Current revision (0 first time)',kind:'number',required:true}]},
   {command:'erase-customer',owner:true,title:'Erase a customer (owner)',fields:[{name:'email',label:'Customer email',kind:'email',required:true}],submit:'Erase'},
  ]},
};
