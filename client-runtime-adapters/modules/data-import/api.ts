import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {DataImportStore} from './store.ts';

export const store=()=>moduleStore('data-import',(db,tenant)=>new DataImportStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<DataImportStore>={
 module:'data-import',permission:'settings',
 queries:{jobs:{run:({store})=>({jobs:store.jobs()})},quarantine:{run:({store},p)=>({rows:store.quarantine(String(p.get('jobId')||''))})},records:{run:({store},p)=>({records:store.records(String(p.get('dataset')||'contacts'))})}},
 commands:{
  check:{owner:true,fields:['dataset','source','csv','mapping','policy'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.check(rest as never,actor,now);}},
  commit:{owner:true,fields:['jobId'],run:({store,actor,now},b:B)=>store.commit(String(b.jobId),actor,now)},
  rollback:{owner:true,fields:['jobId'],run:({store,actor,now},b:B)=>store.rollback(String(b.jobId),actor,now)},
  discard:{owner:true,fields:['jobId'],run:({store},b:B)=>store.discard(String(b.jobId))},
 },
 ui:{title:'Data import',intro:'Bring records from an old system: upload a CSV, map its columns, and review the dry run — rows with problems are quarantined with reasons and nothing is written. Commit only after checking the counts; the latest commit can be rolled back. Records missing from the new file are reported, never deleted. Other modules read the clean records from here through their own import step.',
  views:[{query:'jobs',title:'Imports',columns:[{key:'createdAt',label:'When'},{key:'dataset',label:'Dataset'},{key:'source',label:'From'},{key:'state',label:'State'},{key:'rows',label:'Rows'},{key:'accepted',label:'Accepted'},{key:'quarantined',label:'Quarantined'},{key:'new',label:'New'},{key:'changed',label:'Changed'},{key:'missingFromSource',label:'Missing'}],
   rowActions:[{command:'commit',label:'Commit',owner:true,confirm:'Write the accepted rows?',map:{jobId:'id'}},{command:'rollback',label:'Roll back',owner:true,confirm:'Undo this import?',map:{jobId:'id'}},{command:'discard',label:'Discard',owner:true,map:{jobId:'id'}}]},
   {query:'quarantine',title:'Quarantined rows',params:[{name:'jobId',label:'Import ID',kind:'text',required:true}],columns:[{key:'line',label:'Line'},{key:'errors',label:'Problems'},{key:'data',label:'Values'}]},
   {query:'records',title:'Imported records',params:[{name:'dataset',label:'Dataset',kind:'select',options:['contacts','products']}],columns:[{key:'key',label:'Key'},{key:'name',label:'Name'},{key:'email',label:'Email'},{key:'sku',label:'SKU'},{key:'updatedAt',label:'Updated'}]}],
  forms:[{command:'check',owner:true,title:'Check a file (owner)',intro:'Mapping as JSON: {"name":"Full name","email":"E-mail"}. Contacts: externalId, name, email, phone, notes. Products: sku, name, priceMinor, taxBasisPoints, stock.',fields:[{name:'dataset',label:'Dataset',kind:'select',options:['contacts','products'],required:true},{name:'source',label:'Source system',kind:'text',required:true},{name:'csv',label:'CSV content',kind:'textarea',required:true},{name:'mapping',label:'Mapping (JSON)',kind:'json',required:true},{name:'policy',label:'When a record exists',kind:'select',options:['source-wins','fill-empty-only'],required:true}],submit:'Dry run'}]},
};
