import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {LocalTillStore} from './store.ts';

export const store=()=>moduleStore('local-till',(db,tenant)=>new LocalTillStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<LocalTillStore>={
 module:'local-till',permission:'orders',
 queries:{
  sessions:{run:({store})=>({sessions:store.sessions()})},
  receipts:{run:({store},p)=>({receipts:store.receipts(String(p.get('sessionId')||''))})},
  report:{run:({store},p)=>store.report(String(p.get('sessionId')||''))},
 },
 commands:{
  open:{fields:['register','currency','floatMinor'],run:({store,actor,now},b:B)=>store.open(String(b.register),String(b.currency),b.floatMinor as number,actor,now)},
  sale:{fields:['sessionId','lines','method','tenderedMinor','requestKey'],run:({store,actor,now},b:B)=>store.sale(b as never,actor,now)},
  void:{owner:true,fields:['id','reason'],run:({store,actor,now},b:B)=>store.void(String(b.id),String(b.reason),actor,now)},
  refund:{fields:['sessionId','saleId','lines','method','reason','requestKey'],run:({store,actor,now},b:B)=>store.refund(b as never,actor,now)},
  close:{fields:['sessionId','countedMinor','note'],run:({store,actor,now},b:B)=>store.close(String(b.sessionId),b.countedMinor as number,b.note as string|undefined,actor,now)},
 },
 ui:{title:'Till',intro:'Not a certified fiscal register. Open a session with the float, ring up sales, refund against a receipt and cash up at the end; any cash difference must be explained. Card payments are taken on your own terminal and recorded here.',
  views:[{query:'sessions',title:'Sessions',columns:[{key:'register',label:'Register'},{key:'state',label:'State'},{key:'openedAt',label:'Opened'},{key:'openedBy',label:'By'},{key:'closedAt',label:'Closed'}],
   rowActions:[{command:'close',label:'Cash up',fields:[{name:'countedMinor',label:'Counted cash',kind:'money',required:true},{name:'note',label:'Explain any difference',kind:'text'}],map:{sessionId:'id'}}]},
   {query:'receipts',title:'Receipts',params:[{name:'sessionId',label:'Session ID',kind:'text',required:true}],columns:[{key:'number',label:'No.'},{key:'kind',label:'Kind'},{key:'method',label:'Method'},{key:'totalMinor',label:'Total'},{key:'reason',label:'Reason'},{key:'at',label:'Time'},{key:'by',label:'By'}],
    rowActions:[{command:'void',label:'Void',owner:true,fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{id:'id'}}]}],
  forms:[{command:'open',title:'Open the register',fields:[{name:'register',label:'Register',kind:'text',required:true,hint:'Counter 1'},{name:'currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'floatMinor',label:'Opening float',kind:'money',required:true}],submit:'Open'},
   {command:'sale',title:'Sale',fields:[{name:'sessionId',label:'Session ID',kind:'text',required:true},{name:'lines',label:'Lines',kind:'lines',required:true,hint:'2 | Coffee | 2.50 | 21'},{name:'method',label:'Paid by',kind:'select',options:['cash','card-terminal','other'],required:true},{name:'tenderedMinor',label:'Cash tendered',kind:'money'},{name:'requestKey',label:'',kind:'key'}],submit:'Ring up',done:'Sale recorded'},
   {command:'refund',title:'Refund',intro:'Lines as JSON: [{"description":"Coffee","quantity":1}]',fields:[{name:'sessionId',label:'Session ID',kind:'text',required:true},{name:'saleId',label:'Original receipt ID',kind:'text',required:true},{name:'lines',label:'Lines',kind:'json',required:true},{name:'method',label:'Refunded by',kind:'select',options:['cash','card-terminal','other'],required:true},{name:'reason',label:'Reason',kind:'text',required:true},{name:'requestKey',label:'',kind:'key'}],submit:'Refund'}]},
};
