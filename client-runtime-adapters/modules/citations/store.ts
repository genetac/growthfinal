/** Citations: directory listings tracked from proposal to verified, always against the owner-confirmed business identity. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,optionalText,plain,onlyKeys,iso,type Row} from '../../kernel/node/kernel.ts';

export const citationsConfig:QueueConfig={kind:'citation',initial:'proposed',states:['proposed','submitted','verified','needs_update','rejected'],
 transitions:{proposed:['submitted','rejected'],submitted:['verified','needs_update','rejected'],needs_update:['submitted','rejected'],verified:['needs_update'],rejected:['proposed']},closed:['rejected'],
 fields:[
  {key:'directory',label:'Directory',kind:'text',required:true,max:120,column:true},
  {key:'listingUrl',label:'Listing link',kind:'url',column:true},
  {key:'listedName',label:'Name as listed',kind:'text',max:200},
  {key:'listedAddress',label:'Address as listed',kind:'text',max:300},
  {key:'listedPhone',label:'Phone as listed',kind:'text',max:40},
  {key:'evidence',label:'Evidence (screenshot reference, date checked)',kind:'textarea',max:1000},
 ]};
type Identity={name:string;address:string;phone:string};
export class CitationsStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,citationsConfig);}
 migrate(){super.migrate();this.db.exec('CREATE TABLE IF NOT EXISTS citation_identity (tenant_id TEXT PRIMARY KEY, identity_json TEXT NOT NULL, confirmed_by TEXT NOT NULL, confirmed_at TEXT NOT NULL)');}
 /** The owner confirms the exact name, address and phone that every listing must match. */
 confirmIdentity(input:unknown,by:string,now:string){
  const v=onlyKeys(plain(input,'invalid_identity'),['name','address','phone'],'invalid_identity');
  const identity={name:text(v.name,200,'invalid_identity','Name'),address:text(v.address,300,'invalid_identity','Address'),phone:optionalText(v.phone,40,'invalid_identity')??''};
  this.run('INSERT INTO citation_identity(tenant_id,identity_json,confirmed_by,confirmed_at) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET identity_json=excluded.identity_json,confirmed_by=excluded.confirmed_by,confirmed_at=excluded.confirmed_at',this.tenant,JSON.stringify(identity),text(by,120),iso(now));
  return {identity};
 }
 identity():Identity|null{const r=this.get('SELECT identity_json FROM citation_identity WHERE tenant_id=?',this.tenant);return r?JSON.parse(String(r.identity_json)):null;}
 private static norm(v:unknown){return String(v??'').toLowerCase().replace(/[^a-z0-9ąčęėįšųūž]+/g,'');}
 /** A listing is verified only when its recorded details match the confirmed identity and evidence exists. */
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='submitted'&&!this.identity())bad('invalid_state','Confirm the business identity before submitting listings.');
  if(to==='verified'){
   const id=this.identity()!,n=CitationsStore.norm;
   if(!data.evidence||!data.listingUrl)bad('invalid_state','Record the listing link and evidence before verifying.');
   const mismatched=[['name',data.listedName,id.name],['address',data.listedAddress,id.address],...(id.phone?[['phone',data.listedPhone,id.phone]]:[])].filter(([,a,b])=>n(a)!==n(b)).map(([k])=>k);
   if(mismatched.length)bad('invalid_state','The listing does not match the confirmed '+mismatched.join(', ')+'; mark it needs update instead.');
  }
 }
}
