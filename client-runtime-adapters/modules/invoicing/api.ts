import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {InvoicingStore} from './store.ts';

export const store=()=>moduleStore('invoicing',(db,tenant)=>new InvoicingStore(db,tenant));
type B=Record<string,unknown>;
const money=[{key:'totalMinor',label:'Total',money:'currency'},{key:'outstandingMinor',label:'Outstanding',money:'currency'}];
export const api:ModuleApi<InvoicingStore>={
 module:'invoicing',permission:'orders',
 queries:{
  list:{run:({store,now},p)=>({invoices:store.list({state:p.get('state')||undefined,overdue:p.get('overdue')==='1'},now)})},
  document:{run:({store},p)=>store.document(String(p.get('id')||''))},
  settings:{run:({store})=>({settings:store.settings()})},
  journal:{owner:true,run:({store},p)=>store.journal(String(p.get('from')||''),String(p.get('to')||''))},
  export:{owner:true,run:({store},p)=>({invoices:store.exportFor(String(p.get('email')||''))})},
 },
 commands:{
  'save-settings':{owner:true,fields:['seller','revision'],run:({store,actor,now},b:B)=>store.saveSettings(b.seller,b.revision as number,actor,now)},
  'save-draft':{fields:['id','invoice','revision'],run:({store,actor,now},b:B)=>store.saveDraft((b.id as string)||null,b.invoice,(b.revision as number)??0,actor,now)},
  issue:{owner:true,fields:['id','revision'],run:({store,actor,now},b:B)=>store.issue(String(b.id),b.revision as number,actor,now)},
  'record-payment':{fields:['invoiceId','amountMinor','method','reference','receivedOn','requestKey'],run:({store,actor,now},b:B)=>store.recordPayment(b as never,actor,now)},
  credit:{owner:true,fields:['invoiceId','lines','reason','requestKey'],run:({store,actor,now},b:B)=>store.credit(b as never,actor,now)},
  void:{owner:true,fields:['id','reason','revision'],run:({store,actor,now},b:B)=>store.void(String(b.id),String(b.reason),b.revision as number,actor,now)},
  'erase-customer':{owner:true,fields:['email'],run:({store,actor,now},b:B)=>store.eraseCustomer(String(b.email),actor,now)},
 },
 ui:{title:'Invoices',intro:'Drafts can change; an issued invoice is numbered and frozen. Corrections use credit notes. Payments are recorded manually unless a gateway is separately connected. Tax rates and wording must be reviewed by your accountant.',
  views:[
   {query:'list',title:'Invoices',params:[{name:'state',label:'State',kind:'select',options:['draft','issued','partly_paid','paid','void','credited']},{name:'overdue',label:'Overdue only',kind:'checkbox'}],
    columns:[{key:'number',label:'Number'},{key:'kind',label:'Kind'},{key:'state',label:'State'},{key:'customer',label:'Customer'},{key:'issueDate',label:'Issued'},{key:'dueDate',label:'Due'},...money,{key:'overdue',label:'Overdue'}],
    rowActions:[
     {command:'issue',label:'Issue',owner:true,confirm:'Issue and number this invoice? It cannot be edited afterwards.',map:{id:'id',revision:'revision'}},
     {command:'record-payment',label:'Record payment',fields:[{name:'amountMinor',label:'Amount',kind:'money',required:true},{name:'method',label:'Method',kind:'select',options:['bank','cash','card','gateway','other'],required:true},{name:'receivedOn',label:'Received on',kind:'date',required:true},{name:'reference',label:'Reference',kind:'text'},{name:'requestKey',label:'',kind:'key'}],map:{invoiceId:'id'}},
     {command:'credit',label:'Credit note',owner:true,fields:[{name:'reason',label:'Reason',kind:'text',required:true},{name:'lines',label:'Lines to credit (blank = whole invoice)',kind:'lines',hint:'1 | Description | 10.00 | 21'},{name:'requestKey',label:'',kind:'key'}],map:{invoiceId:'id'}},
     {command:'void',label:'Void / delete draft',owner:true,fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{id:'id',revision:'revision'}},
    ]},
   {query:'journal',title:'Accounting journal (owner)',params:[{name:'from',label:'From',kind:'date',required:true},{name:'to',label:'To',kind:'date',required:true}],columns:[{key:'date',label:'Date'},{key:'type',label:'Type'},{key:'number',label:'Number'},{key:'customer',label:'Customer'},{key:'netMinor',label:'Net',money:'currency'},{key:'taxMinor',label:'Tax',money:'currency'},{key:'totalMinor',label:'Total',money:'currency'}]},
  ],
  forms:[
   {command:'save-draft',title:'New invoice draft',intro:'Open the printable view at /growth-document.html?module=invoicing&id=… after saving.',fields:[{name:'invoice.customer.name',label:'Customer name',kind:'text',required:true},{name:'invoice.customer.email',label:'Customer email',kind:'email'},{name:'invoice.customer.address',label:'Customer address',kind:'textarea'},{name:'invoice.customer.taxId',label:'Customer tax ID',kind:'text'},{name:'invoice.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'invoice.lines',label:'Lines',kind:'lines',required:true,hint:'2 | Consultation hour | 60.00 | 21'},{name:'invoice.dueDate',label:'Due date (blank = terms)',kind:'date'},{name:'invoice.sourceRef',label:'Source (e.g. quote number)',kind:'text'},{name:'invoice.notes',label:'Notes',kind:'textarea'}],submit:'Save draft',done:'Draft saved'},
   {command:'save-settings',owner:true,title:'Seller details (owner)',fields:[{name:'seller.legalName',label:'Legal name',kind:'text',required:true},{name:'seller.address',label:'Address',kind:'textarea',required:true},{name:'seller.taxId',label:'VAT / tax ID',kind:'text'},{name:'seller.registrationId',label:'Company code',kind:'text'},{name:'seller.email',label:'Email',kind:'email'},{name:'seller.bankDetails',label:'Bank details',kind:'textarea'},{name:'seller.currency',label:'Default currency',kind:'text',required:true,hint:'EUR'},{name:'seller.prefix',label:'Number prefix',kind:'text',required:true,hint:'INV'},{name:'seller.termsDays',label:'Payment terms (days)',kind:'number',required:true},{name:'seller.footer',label:'Footer',kind:'textarea'},{name:'revision',label:'Current revision (0 first time)',kind:'number',required:true}]},
   {command:'erase-customer',owner:true,title:'Erase a customer (owner)',intro:'Deletes their drafts; issued documents are retained and reported.',fields:[{name:'email',label:'Customer email',kind:'email',required:true}],submit:'Erase'},
  ]},
};
