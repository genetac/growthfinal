/** Quotes: drafts, numbered versions frozen when sent, a private customer link to accept or decline that exact version, and expiry.
 * No CRM, catalog, e-signature or payment is required. Acceptance here is a recorded response, not a qualified electronic signature. */
import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {ScopedStore,bad,text,optionalText,whole,iso,actor,isDate,isEmail,plain,onlyKeys,lines,totals,currency,oneOf,newId,sha,type Row,type LineInput} from '../../kernel/node/kernel.ts';

type Business={name:string;address:string;taxId?:string;email?:string;prefix:string;validDays:number;terms?:string};
type Customer={name:string;email?:string;address?:string};
type Draft={customer:Customer;currency:string;lines:LineInput[];validUntil?:string;terms?:string;notes?:string;title?:string};

function business(v:unknown):Business{
 const s=onlyKeys(plain(v,'invalid_settings'),['name','address','taxId','email','prefix','validDays','terms'],'invalid_settings');
 const prefix=text(s.prefix,12,'invalid_settings','Prefix');if(!/^[A-Z0-9-]{1,12}$/.test(prefix))bad('invalid_settings','The prefix uses capital letters, digits and -.');
 const email=optionalText(s.email,254,'invalid_settings');if(email&&!isEmail(email))bad('invalid_settings','The email is invalid.');
 return {name:text(s.name,200,'invalid_settings','Business name'),address:text(s.address,500,'invalid_settings','Address'),taxId:optionalText(s.taxId,40,'invalid_settings'),email,prefix,validDays:whole(s.validDays,1,365,'invalid_settings','Validity'),terms:optionalText(s.terms,4000,'invalid_settings')};
}
function draft(v:unknown):Draft{
 const d=onlyKeys(plain(v,'invalid_quote'),['customer','currency','lines','validUntil','terms','notes','title'],'invalid_quote');
 const c=onlyKeys(plain(d.customer,'invalid_quote'),['name','email','address'],'invalid_quote'),email=optionalText(c.email,254,'invalid_quote');if(email&&!isEmail(email))bad('invalid_quote','The customer email is invalid.');
 if(d.validUntil!==undefined&&d.validUntil!==''&&!isDate(d.validUntil))bad('invalid_quote','The validity date is invalid.');
 return {customer:{name:text(c.name,200,'invalid_quote','Customer name'),...(email?{email}:{}),...(c.address?{address:text(c.address,500,'invalid_quote')}:{})},currency:currency(d.currency),lines:lines(d.lines),validUntil:d.validUntil?String(d.validUntil):undefined,terms:optionalText(d.terms,4000,'invalid_quote'),notes:optionalText(d.notes,2000,'invalid_quote'),title:optionalText(d.title,200,'invalid_quote')};
}
const addDays=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const keyHash=(k:string)=>sha('quote-link-v1:'+k);

export class QuotesStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS quote_settings (tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, business_json TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS quotes (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, number TEXT, state TEXT NOT NULL CHECK(state IN ('draft','sent','accepted','declined','withdrawn')),
    currency TEXT NOT NULL, draft_json TEXT, current_version INTEGER NOT NULL DEFAULT 0, valid_until TEXT, link_hash TEXT, customer_email TEXT, total_minor INTEGER NOT NULL,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));
   CREATE UNIQUE INDEX IF NOT EXISTS quotes_link ON quotes(link_hash) WHERE link_hash IS NOT NULL;
   CREATE TABLE IF NOT EXISTS quote_versions (
    tenant_id TEXT NOT NULL, quote_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot_json TEXT NOT NULL, snapshot_hash TEXT NOT NULL, sent_at TEXT NOT NULL, sent_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,quote_id,version));
   CREATE TABLE IF NOT EXISTS quote_responses (
    tenant_id TEXT NOT NULL, quote_id TEXT NOT NULL, version INTEGER NOT NULL, response TEXT NOT NULL CHECK(response IN ('accepted','declined')), snapshot_hash TEXT NOT NULL,
    at TEXT NOT NULL, by_actor TEXT NOT NULL, note TEXT, PRIMARY KEY(tenant_id,quote_id,version));
   CREATE TRIGGER IF NOT EXISTS quote_versions_no_update BEFORE UPDATE ON quote_versions BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_responses_no_update BEFORE UPDATE ON quote_responses BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_versions_keep_accepted BEFORE DELETE ON quote_versions WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.tenant_id=OLD.tenant_id AND q.id=OLD.quote_id AND q.state='accepted') BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_responses_keep_accepted BEFORE DELETE ON quote_responses WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.tenant_id=OLD.tenant_id AND q.id=OLD.quote_id AND q.state='accepted') BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
 }
 saveSettings(input:unknown,expectedRevision:number,now:string){
  const b=business(input),at=iso(now);
  return this.tx(()=>{
   const old=this.get('SELECT revision FROM quote_settings WHERE tenant_id=?',this.tenant);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','Settings changed; reload before saving.');
   if(old)this.run('UPDATE quote_settings SET revision=revision+1,business_json=?,updated_at=? WHERE tenant_id=?',JSON.stringify(b),at,this.tenant);else this.run('INSERT INTO quote_settings(tenant_id,revision,business_json,updated_at) VALUES(?,1,?,?)',this.tenant,JSON.stringify(b),at);
   return {revision:expectedRevision+1};
  });
 }
 settings(){const r=this.get('SELECT revision,business_json FROM quote_settings WHERE tenant_id=?',this.tenant);return r?{revision:Number(r.revision),business:JSON.parse(String(r.business_json)) as Business}:null;}
 private row(id:string){const r=this.get('SELECT * FROM quotes WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Quote not found.');return r!;}
 private rev(r:Row,expected:unknown){if(Number(r.revision)!==expected)bad('stale_revision','The quote changed; reload it.');}
 saveDraft(id:string|null,input:unknown,expectedRevision:number,by:string,now:string){
  const d=draft(input),who=actor(by),at=iso(now),t=totals(d.lines);
  return this.tx(()=>{
   if(!id){const fresh=newId();this.run("INSERT INTO quotes(tenant_id,id,state,currency,draft_json,customer_email,total_minor,revision,created_at,updated_at,updated_by) VALUES(?,?,'draft',?,?,?,?,1,?,?,?)",this.tenant,fresh,d.currency,JSON.stringify(d),d.customer.email?.toLowerCase()??null,t.totalMinor,at,at,who);return {id:fresh,revision:1,totalMinor:t.totalMinor};}
   const r=this.row(id);if(r.state!=='draft')bad('invalid_state','Revise a sent quote before editing it.');this.rev(r,expectedRevision);
   this.run('UPDATE quotes SET currency=?,draft_json=?,customer_email=?,total_minor=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',d.currency,JSON.stringify(d),d.customer.email?.toLowerCase()??null,t.totalMinor,at,who,this.tenant,id);
   return {id,revision:expectedRevision+1,totalMinor:t.totalMinor};
  });
 }
 /** Freezes the next version and returns a new private link key once; any earlier link stops working. */
 send(id:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const s=this.settings();if(!s)bad('invalid_state','Configure the business details before sending quotes.');
   const r=this.row(id);if(r.state!=='draft')bad('invalid_state','Only a draft can be sent.');this.rev(r,expectedRevision);
   const d=JSON.parse(String(r.draft_json)) as Draft,today=at.slice(0,10),validUntil=d.validUntil??addDays(today,s!.business.validDays);if(validUntil<today)bad('invalid_quote','The validity date has passed.');
   const number=r.number?String(r.number):`${s!.business.prefix}-${today.slice(0,4)}-${String(this.nextNumber('quote:'+s!.business.prefix+':'+today.slice(0,4))).padStart(4,'0')}`;
   const version=Number(r.current_version)+1,snapshot={kind:'quote',number,version,title:d.title??null,issueDate:today,validUntil,seller:{legalName:s!.business.name,address:s!.business.address,taxId:s!.business.taxId,email:s!.business.email},customer:d.customer,currency:d.currency,...totals(d.lines),terms:d.terms??s!.business.terms??null,notes:d.notes??null};
   const json=JSON.stringify(snapshot),link=randomBytes(24).toString('base64url');
   this.run('INSERT INTO quote_versions(tenant_id,quote_id,version,snapshot_json,snapshot_hash,sent_at,sent_by) VALUES(?,?,?,?,?,?,?)',this.tenant,id,version,json,sha(json),at,who);
   this.run("UPDATE quotes SET state='sent',number=?,current_version=?,valid_until=?,link_hash=?,draft_json=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",number,version,validUntil,keyHash(link),at,who,this.tenant,id);
   return {id,number,version,validUntil,link,revision:expectedRevision+1};
  });
 }
 /** Reopen a sent quote as a draft of the next version; its customer link stops working. */
 revise(id:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const r=this.row(id);if(!['sent','declined'].includes(String(r.state)))bad('invalid_state','Only a sent or declined quote can be revised.');this.rev(r,expectedRevision);
   const snap=JSON.parse(String(this.get('SELECT snapshot_json FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',this.tenant,id,Number(r.current_version))!.snapshot_json));
   const next:Draft={customer:snap.customer,currency:snap.currency,lines:snap.lines.map((l:LineInput)=>({description:l.description,quantity:l.quantity,unitMinor:l.unitMinor,taxBasisPoints:l.taxBasisPoints})),terms:snap.terms??undefined,notes:snap.notes??undefined,title:snap.title??undefined};
   this.run("UPDATE quotes SET state='draft',draft_json=?,link_hash=NULL,valid_until=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",JSON.stringify(next),at,who,this.tenant,id);
   return {revision:expectedRevision+1};
  });
 }
 withdraw(id:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{const r=this.row(id);if(!['draft','sent'].includes(String(r.state)))bad('invalid_state','Only an open quote can be withdrawn.');this.rev(r,expectedRevision);
   this.run("UPDATE quotes SET state='withdrawn',link_hash=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",at,who,this.tenant,id);return {state:'withdrawn'};});
 }
 private respond(r:Row,version:number,response:'accepted'|'declined',by:string,at:string,note?:string){
  const id=String(r.id),current=Number(r.current_version);
  const prior=this.get('SELECT response FROM quote_responses WHERE tenant_id=? AND quote_id=? AND version=?',this.tenant,id,version);
  if(prior){if(prior.response===response)return {state:String(r.state),changed:false};bad('conflict','This quote already has a different response.');}
  if(r.state!=='sent')bad('invalid_state','This quote is not open for a response.');
  if(version!==current)bad('stale_revision','A newer version of this quote exists; review it first.');
  if(String(r.valid_until)<at.slice(0,10))bad('invalid_state','This quote has expired.');
  const v=this.get('SELECT snapshot_hash FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',this.tenant,id,version)!;
  this.run('INSERT INTO quote_responses(tenant_id,quote_id,version,response,snapshot_hash,at,by_actor,note) VALUES(?,?,?,?,?,?,?,?)',this.tenant,id,version,response,String(v.snapshot_hash),at,by,note??null);
  this.run('UPDATE quotes SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',response,at,by,this.tenant,id);
  return {state:response,changed:true,snapshotHash:String(v.snapshot_hash)};
 }
 private byLink(link:string){if(typeof link!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(link))bad('not_found','Quote not found.');const r=this.get('SELECT * FROM quotes WHERE tenant_id=? AND link_hash=?',this.tenant,keyHash(link));if(!r)bad('not_found','Quote not found.');return r!;}
 /** Customer view by private link: that quote's current version only. */
 view(link:string,now:string){
  const r=this.byLink(link),at=iso(now),snap=JSON.parse(String(this.get('SELECT snapshot_json FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',this.tenant,String(r.id),Number(r.current_version))!.snapshot_json));
  return {state:String(r.state),expired:r.state==='sent'&&String(r.valid_until)<at.slice(0,10),document:snap};
 }
 customerRespond(link:string,version:number,response:'accepted'|'declined',now:string){
  const at=iso(now);whole(version,1,1000,'invalid_request','Version');oneOf(response,['accepted','declined'] as const);
  return this.tx(()=>this.respond(this.byLink(link),version,response,'customer',at));
 }
 /** A response received offline (phone, signed paper) recorded by staff with a note. */
 recordResponse(id:string,response:'accepted'|'declined',note:string,by:string,now:string){
  const who=actor(by),at=iso(now),clean=text(note,1000,'invalid_request','A note');oneOf(response,['accepted','declined'] as const);
  return this.tx(()=>{const r=this.row(id);return this.respond(r,Number(r.current_version),response,who,at,clean);});
 }
 list(state?:string,now?:string){
  if(state)oneOf(state,['draft','sent','accepted','declined','withdrawn'] as const);
  const today=now?iso(now).slice(0,10):undefined,rows=state?this.all('SELECT * FROM quotes WHERE tenant_id=? AND state=? ORDER BY updated_at DESC LIMIT 500',this.tenant,state):this.all('SELECT * FROM quotes WHERE tenant_id=? ORDER BY updated_at DESC LIMIT 500',this.tenant);
  return rows.map(r=>{const d=r.draft_json?JSON.parse(String(r.draft_json)):null;const snap=Number(r.current_version)?JSON.parse(String(this.get('SELECT snapshot_json FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',this.tenant,String(r.id),Number(r.current_version))!.snapshot_json)):null;
   return {id:String(r.id),number:r.number?String(r.number):null,state:String(r.state),version:Number(r.current_version),customer:(d??snap)?.customer?.name??null,currency:String(r.currency),totalMinor:Number(r.total_minor),validUntil:r.valid_until?String(r.valid_until):null,expired:!!(today&&r.state==='sent'&&String(r.valid_until)<today),revision:Number(r.revision)};});
 }
 document(id:string){
  const r=this.row(id),versions=this.all('SELECT version,snapshot_json,snapshot_hash,sent_at FROM quote_versions WHERE tenant_id=? AND quote_id=? ORDER BY version',this.tenant,id),responses=this.all('SELECT version,response,at,by_actor,note,snapshot_hash FROM quote_responses WHERE tenant_id=? AND quote_id=? ORDER BY version',this.tenant,id);
  const current=versions.at(-1),d=r.draft_json?JSON.parse(String(r.draft_json)):null;
  return {id,state:String(r.state),number:r.number?String(r.number):null,revision:Number(r.revision),document:d&&r.state==='draft'?{kind:'draft',...d,...totals(d.lines),seller:this.settings()?.business?{legalName:this.settings()!.business.name,address:this.settings()!.business.address}:null}:current?JSON.parse(String(current.snapshot_json)):null,
   versions:versions.map(v=>({version:Number(v.version),sentAt:String(v.sent_at),hash:String(v.snapshot_hash)})),responses:responses.map(x=>({version:Number(x.version),response:String(x.response),at:String(x.at),by:String(x.by_actor),note:x.note?String(x.note):null,hash:String(x.snapshot_hash)}))};
 }
 /** Lines of an accepted quote, for an explicitly selected invoice step. */
 accepted(id:string){const d=this.document(id);if(d.state!=='accepted')bad('invalid_state','The quote is not accepted.');return {number:d.number,currency:d.document.currency,customer:d.document.customer,lines:d.document.lines.map((l:LineInput)=>({description:l.description,quantity:l.quantity,unitMinor:l.unitMinor,taxBasisPoints:l.taxBasisPoints}))};}
 exportFor(email:string){const e=text(email,254).toLowerCase();return this.all('SELECT id FROM quotes WHERE tenant_id=? AND customer_email=? ORDER BY created_at',this.tenant,e).map(r=>this.document(String(r.id)));}
 /** Erasure deletes every quote that was not accepted; accepted quotes are kept as agreement evidence and reported. */
 eraseCustomer(email:string,now:string){
  iso(now);const e=text(email,254).toLowerCase();
  return this.tx(()=>{
   const ids=this.all("SELECT id FROM quotes WHERE tenant_id=? AND customer_email=? AND state<>'accepted'",this.tenant,e).map(r=>String(r.id));
   for(const id of ids){this.run('DELETE FROM quote_responses WHERE tenant_id=? AND quote_id=?',this.tenant,id);this.run('DELETE FROM quote_versions WHERE tenant_id=? AND quote_id=?',this.tenant,id);this.run('DELETE FROM quotes WHERE tenant_id=? AND id=?',this.tenant,id);}
   const kept=Number(this.get<{n:number}>("SELECT count(*) n FROM quotes WHERE tenant_id=? AND customer_email=? AND state='accepted'",this.tenant,e)!.n);
   return {deleted:ids.length,retainedAccepted:kept,retentionReason:kept?'Accepted quotes are kept as evidence of the agreed scope and price.':null};
  });
 }
}
