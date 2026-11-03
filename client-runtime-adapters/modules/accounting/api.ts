import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {AccountingStore} from './store.ts';

export const store=()=>moduleStore('accounting',(db,tenant)=>new AccountingStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<AccountingStore>={
 module:'accounting',permission:'settings',
 queries:{
  accounts:{run:({store})=>({accounts:store.accounts(),locks:store.locks()})},
  'trial-balance':{run:({store,now},p)=>store.trialBalance(p.get('asOf')||now.slice(0,10))},
  ledger:{run:({store},p)=>({lines:store.ledger(String(p.get('account')||''),String(p.get('from')||''),String(p.get('to')||''))})},
  journal:{run:({store},p)=>({entries:store.journal(String(p.get('from')||''),String(p.get('to')||''))})},
 },
 commands:{
  'save-account':{owner:true,fields:['code','account','revision'],run:({store},b:B)=>store.saveAccount(String(b.code),b.account as never,b.revision as number)},
  post:{fields:['entry'],run:({store,actor,now},b:B)=>store.post(b.entry,actor,now)},
  reverse:{owner:true,fields:['id','date','reason'],run:({store,actor,now},b:B)=>store.reverse(String(b.id),String(b.date),String(b.reason),actor,now)},
  lock:{owner:true,fields:['period'],run:({store,actor,now},b:B)=>store.lock(String(b.period),actor,now)},
  'save-mapping':{owner:true,fields:['mapping'],run:({store},b:B)=>store.saveMapping(b.mapping)},
  'import-invoicing':{owner:true,fields:['from','to'],run:({store,actor,now},b:B)=>store.importInvoicing(String(b.from),String(b.to),actor,now)},
 },
 ui:{title:'Accounting journal',intro:'Use the chart of accounts your accountant approves. Every entry must balance; corrections are reversals, and locked periods accept no postings. Importing invoices reads the invoicing module when installed. This is a bookkeeping record, not a tax filing.',
  views:[{query:'trial-balance',title:'Trial balance',params:[{name:'asOf',label:'As of',kind:'date'}],columns:[{key:'account',label:'Account'},{key:'name',label:'Name'},{key:'type',label:'Type'},{key:'debitMinor',label:'Debit',money:'currency'},{key:'creditMinor',label:'Credit',money:'currency'},{key:'balanceMinor',label:'Balance',money:'currency'}]},
   {query:'journal',title:'Journal',params:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],columns:[{key:'number',label:'#'},{key:'date',label:'Date'},{key:'memo',label:'Memo'},{key:'source',label:'Source'},{key:'lines',label:'Lines'}],rowActions:[{command:'reverse',label:'Reverse',owner:true,fields:[{name:'date',label:'Reversal date',kind:'date',required:true},{name:'reason',label:'Reason',kind:'text',required:true}],map:{id:'id'}}]},
   {query:'accounts',title:'Chart of accounts',columns:[{key:'code',label:'Code'},{key:'name',label:'Name'},{key:'type',label:'Type'},{key:'active',label:'Active'}]}],
  forms:[{command:'post',title:'Post an entry',intro:'Lines as JSON: [{"account":"6000","debitMinor":1000},{"account":"2710","creditMinor":1000}]',fields:[{name:'entry.date',label:'Date',kind:'date',required:true},{name:'entry.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'entry.memo',label:'Memo',kind:'text',required:true},{name:'entry.sourceRef',label:'Source reference',kind:'text'},{name:'entry.lines',label:'Lines (JSON)',kind:'json',required:true}],submit:'Post'},
   {command:'save-account',owner:true,title:'Account (owner)',fields:[{name:'code',label:'Code',kind:'text',required:true},{name:'account.name',label:'Name',kind:'text',required:true},{name:'account.type',label:'Type',kind:'select',options:['asset','liability','equity','income','expense'],required:true},{name:'account.active',label:'Active',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'lock',owner:true,title:'Lock a period (owner)',fields:[{name:'period',label:'Period',kind:'text',required:true,hint:'2026-10'}],submit:'Lock'},
   {command:'save-mapping',owner:true,title:'Invoice import mapping (owner)',fields:[{name:'mapping.receivable',label:'Receivables account',kind:'text',required:true},{name:'mapping.income',label:'Sales income account',kind:'text',required:true},{name:'mapping.tax',label:'Output tax account',kind:'text',required:true},{name:'mapping.cash',label:'Payment accounts by method (JSON)',kind:'json',required:true,hint:'{"bank":"2710","cash":"2720"}'}]},
   {command:'import-invoicing',owner:true,title:'Import invoices (owner)',fields:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],submit:'Import'}]},
};
