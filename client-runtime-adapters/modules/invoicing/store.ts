/** Invoicing: drafts, gap-free numbering at issue, an immutable issued snapshot, manual payments, credit notes and void.
 * No quote, gateway or accounting provider is required. Tax rates and wording are configured and reviewed by the business's accountant. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,id as validId,iso,actor,isDate,isEmail,plain,onlyKeys,lines,totals,currency,minor,oneOf,newId,type Row,type LineInput} from '../../kernel/node/kernel.ts';

export type Seller={legalName:string;address:string;taxId?:string;registrationId?:string;email?:string;bankDetails?:string;currency:string;prefix:string;termsDays:number;footer?:string};
export type Customer={name:string;email?:string;address?:string;taxId?:string};
type Draft={customer:Customer;currency:string;lines:LineInput[];notes?:string;issueDate?:string;dueDate?:string;sourceRef?:string};
const methods=['bank','cash','card','gateway','other'] as const;

function seller(v:unknown):Seller{
 const s=onlyKeys(plain(v,'invalid_settings'),['legalName','address','taxId','registrationId','email','bankDetails','currency','prefix','termsDays','footer'],'invalid_settings');
 const prefix=text(s.prefix,12,'invalid_settings','Number prefix');if(!/^[A-Z0-9-]{1,12}$/.test(prefix))bad('invalid_settings','The prefix uses capital letters, digits and -.');
 const email=optionalText(s.email,254,'invalid_settings','Email');if(email&&!isEmail(email))bad('invalid_settings','The seller email is invalid.');
 return {legalName:text(s.legalName,200,'invalid_settings','Legal name'),address:text(s.address,500,'invalid_settings','Address'),taxId:optionalText(s.taxId,40,'invalid_settings'),registrationId:optionalText(s.registrationId,40,'invalid_settings'),email,bankDetails:optionalText(s.bankDetails,500,'invalid_settings'),currency:currency(s.currency),prefix,termsDays:whole(s.termsDays,0,365,'invalid_settings','Payment terms'),footer:optionalText(s.footer,1000,'invalid_settings')};
}
function customer(v:unknown):Customer{
 const c=onlyKeys(plain(v,'invalid_customer'),['name','email','address','taxId'],'invalid_customer');
 const email=optionalText(c.email,254,'invalid_customer','Email');if(email&&!isEmail(email))bad('invalid_customer','The customer email is invalid.');
 return {name:text(c.name,200,'invalid_customer','Customer name'),...(email?{email}:{}),...(c.address?{address:text(c.address,500,'invalid_customer')}:{}),...(c.taxId?{taxId:text(c.taxId,40,'invalid_customer')}:{})};
}
function draft(v:unknown):Draft{
 const d=onlyKeys(plain(v,'invalid_invoice'),['customer','currency','lines','notes','issueDate','dueDate','sourceRef'],'invalid_invoice');
 for(const k of ['issueDate','dueDate'])if(d[k]!==undefined&&d[k]!==''&&!isDate(d[k]))bad('invalid_invoice',k+' must be a date.');
 return {customer:customer(d.customer),currency:currency(d.currency),lines:lines(d.lines),notes:optionalText(d.notes,2000,'invalid_invoice'),issueDate:d.issueDate?String(d.issueDate):undefined,dueDate:d.dueDate?String(d.dueDate):undefined,sourceRef:optionalText(d.sourceRef,120,'invalid_invoice')};
}
const addDays=(date:string,n:number)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);

export class InvoicingStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS invoice_settings (tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, seller_json TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS invoices (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('invoice','credit')), credit_of TEXT, number TEXT,
    state TEXT NOT NULL CHECK(state IN ('draft','issued','partly_paid','paid','void','credited')), currency TEXT NOT NULL, draft_json TEXT,
    snapshot_json TEXT, total_minor INTEGER NOT NULL, paid_minor INTEGER NOT NULL DEFAULT 0, credited_minor INTEGER NOT NULL DEFAULT 0,
    issue_date TEXT, due_date TEXT, customer_email TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    CHECK(paid_minor>=0 AND credited_minor>=0 AND paid_minor+credited_minor<=abs(total_minor)), PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));
   CREATE INDEX IF NOT EXISTS invoices_due ON invoices(tenant_id,state,due_date);
   CREATE TRIGGER IF NOT EXISTS invoices_issued_immutable BEFORE UPDATE ON invoices WHEN OLD.state<>'draft' AND (NEW.number IS NOT OLD.number OR NEW.snapshot_json IS NOT OLD.snapshot_json OR NEW.total_minor<>OLD.total_minor OR NEW.currency<>OLD.currency OR NEW.issue_date IS NOT OLD.issue_date OR NEW.kind<>OLD.kind OR NEW.state='draft')
    BEGIN SELECT RAISE(ABORT,'issued_immutable'); END;
   CREATE TRIGGER IF NOT EXISTS invoices_no_delete_issued BEFORE DELETE ON invoices WHEN OLD.state<>'draft' BEGIN SELECT RAISE(ABORT,'issued_immutable'); END;
   CREATE TABLE IF NOT EXISTS invoice_payments (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, invoice_id TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), method TEXT NOT NULL,
    reference TEXT, received_on TEXT NOT NULL, recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
  appendOnly(this.db,'invoice_payments');
  // Versioned read model for an explicitly selected accounting step; other packs read it and never write here.
  this.db.exec(`DROP VIEW IF EXISTS growth_invoicing_journal_v1;
   CREATE VIEW growth_invoicing_journal_v1 AS
    SELECT tenant_id, 'document:'||number source_ref, kind, issue_date on_date, number, currency, json_extract(snapshot_json,'$.netMinor') net_minor, json_extract(snapshot_json,'$.taxMinor') tax_minor, json_extract(snapshot_json,'$.totalMinor') total_minor, NULL method FROM invoices WHERE state NOT IN ('draft','void')
    UNION ALL SELECT p.tenant_id, 'payment:'||p.id, 'payment', p.received_on, i.number, i.currency, NULL, NULL, p.amount_minor, p.method FROM invoice_payments p JOIN invoices i ON i.tenant_id=p.tenant_id AND i.id=p.invoice_id;`);
 }
 protected translate(e:unknown){if(e instanceof Error&&/issued_immutable/.test(e.message))return super.translate(new Error('append_only'));return super.translate(e);}
 saveSettings(input:unknown,expectedRevision:number,by:string,now:string){
  const s=seller(input),who=actor(by),at=iso(now);
  return this.tx(()=>{
   const old=this.get('SELECT revision FROM invoice_settings WHERE tenant_id=?',this.tenant);
   if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','Settings changed; reload before saving.');
   if(old)this.run('UPDATE invoice_settings SET revision=revision+1,seller_json=?,updated_at=?,updated_by=? WHERE tenant_id=?',JSON.stringify(s),at,who,this.tenant);
   else this.run('INSERT INTO invoice_settings(tenant_id,revision,seller_json,updated_at,updated_by) VALUES(?,1,?,?,?)',this.tenant,JSON.stringify(s),at,who);
   return {revision:expectedRevision+1};
  });
 }
 settings(){const r=this.get('SELECT revision,seller_json FROM invoice_settings WHERE tenant_id=?',this.tenant);return r?{revision:Number(r.revision),seller:JSON.parse(String(r.seller_json)) as Seller}:null;}
 private row(invoiceId:string){const r=this.get('SELECT * FROM invoices WHERE tenant_id=? AND id=?',this.tenant,invoiceId);if(!r)bad('not_found','Invoice not found.');return r!;}
 saveDraft(invoiceId:string|null,input:unknown,expectedRevision:number,by:string,now:string){
  const d=draft(input),who=actor(by),at=iso(now),t=totals(d.lines);
  return this.tx(()=>{
   if(!invoiceId){const fresh=newId();this.run("INSERT INTO invoices(tenant_id,id,kind,state,currency,draft_json,total_minor,customer_email,revision,created_at,updated_at,updated_by) VALUES(?,?,'invoice','draft',?,?,?,?,1,?,?,?)",this.tenant,fresh,d.currency,JSON.stringify(d),t.totalMinor,d.customer.email?.toLowerCase()??null,at,at,who);return {id:fresh,revision:1,totals:{netMinor:t.netMinor,taxMinor:t.taxMinor,totalMinor:t.totalMinor}};}
   const r=this.row(invoiceId);if(r.state!=='draft')bad('invalid_state','Only a draft can be edited; issue a credit note to correct an issued invoice.');
   if(Number(r.revision)!==expectedRevision)bad('stale_revision','The draft changed; reload before saving.');
   this.run('UPDATE invoices SET currency=?,draft_json=?,total_minor=?,customer_email=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',d.currency,JSON.stringify(d),t.totalMinor,d.customer.email?.toLowerCase()??null,at,who,this.tenant,invoiceId);
   return {id:invoiceId,revision:expectedRevision+1,totals:{netMinor:t.netMinor,taxMinor:t.taxMinor,totalMinor:t.totalMinor}};
  });
 }
 private allocate(prefix:string,date:string){const year=date.slice(0,4),n=this.nextNumber(`invoice:${prefix}:${year}`);return `${prefix}-${year}-${String(n).padStart(4,'0')}`;}
 /** Freezes seller, customer, lines and totals; the number is allocated in the same transaction, so numbers have no gaps. */
 issue(invoiceId:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const s=this.settings();if(!s)bad('invalid_state','Configure the seller details before issuing.');
   const r=this.row(invoiceId);if(r.state!=='draft')bad('invalid_state','This invoice was already issued.');if(Number(r.revision)!==expectedRevision)bad('stale_revision','The draft changed; reload before issuing.');
   const d=JSON.parse(String(r.draft_json)) as Draft,issueDate=d.issueDate??at.slice(0,10),dueDate=d.dueDate??addDays(issueDate,s!.seller.termsDays);
   if(dueDate<issueDate)bad('invalid_invoice','The due date is before the issue date.');
   const number=this.allocate(s!.seller.prefix,issueDate),t=totals(d.lines);
   const snapshot={kind:'invoice',number,issueDate,dueDate,seller:s!.seller,customer:d.customer,currency:d.currency,...t,notes:d.notes??null,sourceRef:d.sourceRef??null,issuedAt:at,issuedBy:who};
   this.run("UPDATE invoices SET state='issued',number=?,snapshot_json=?,total_minor=?,issue_date=?,due_date=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",number,JSON.stringify(snapshot),t.totalMinor,issueDate,dueDate,at,who,this.tenant,invoiceId);
   return {id:invoiceId,number,revision:expectedRevision+1};
  });
 }
 private outstanding(r:Row){return Math.abs(Number(r.total_minor))-Number(r.paid_minor)-Number(r.credited_minor);}
 private stateAfter(r:Row,paid:number,credited:number){const total=Math.abs(Number(r.total_minor));return paid+credited>=total?(credited>=total&&paid===0?'credited':'paid'):paid+credited>0?'partly_paid':'issued';}
 /** Manual payment record. A retry with the same key records once; over-payment is refused. */
 recordPayment(input:{invoiceId:string;amountMinor:number;method:string;reference?:string;receivedOn:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),amount=minor(input?.amountMinor,'The amount',1),method=oneOf(input.method,methods,'invalid_payment','Method'),reference=optionalText(input.reference,120,'invalid_payment');
  if(!isDate(input.receivedOn))bad('invalid_payment','The received date is invalid.');
  return this.command('invoicing:payment',input.requestKey,{...input},now,()=>{
   const r=this.row(input.invoiceId);if(r.kind!=='invoice'||!['issued','partly_paid'].includes(String(r.state)))bad('invalid_state','Payments can be recorded only on an open issued invoice.');
   if(amount>this.outstanding(r))bad('invalid_payment','The amount exceeds the outstanding balance.');
   this.run('INSERT INTO invoice_payments(tenant_id,id,invoice_id,amount_minor,method,reference,received_on,recorded_at,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)',this.tenant,newId(),input.invoiceId,amount,method,reference??null,input.receivedOn,at,who);
   const paid=Number(r.paid_minor)+amount,state=this.stateAfter(r,paid,Number(r.credited_minor));
   this.run('UPDATE invoices SET paid_minor=?,state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',paid,state,at,who,this.tenant,input.invoiceId);
   return {state,outstandingMinor:Math.abs(Number(r.total_minor))-paid-Number(r.credited_minor)};
  });
 }
 /** A credit note is its own numbered, immutable document that reduces the original's open balance. */
 credit(input:{invoiceId:string;lines?:LineInput[];reason:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),reason=text(input?.reason,500,'invalid_credit','A reason');
  return this.command('invoicing:credit',input.requestKey,{...input},now,()=>{
   const s=this.settings()!,r=this.row(input.invoiceId);if(r.kind!=='invoice'||!['issued','partly_paid','paid'].includes(String(r.state)))bad('invalid_state','Only an issued invoice can be credited.');
   const original=JSON.parse(String(r.snapshot_json)),creditLines=input.lines?lines(input.lines):original.lines.map((l:LineInput)=>({description:l.description,quantity:l.quantity,unitMinor:l.unitMinor,taxBasisPoints:l.taxBasisPoints}));
   const t=totals(creditLines),available=Math.abs(Number(r.total_minor))-Number(r.credited_minor);if(t.totalMinor>available)bad('invalid_credit','The credit exceeds what remains creditable.');
   const unpaid=this.outstanding(r);if(t.totalMinor>unpaid&&Number(r.paid_minor)>0)bad('invalid_credit','Part of this invoice is paid; record the refund outside this module and credit only the unpaid part.');
   const issueDate=at.slice(0,10),number=this.allocate(s.seller.prefix+'-CN',issueDate),creditId=newId();
   const snapshot={kind:'credit',number,issueDate,creditOf:original.number,reason,seller:s.seller,customer:original.customer,currency:original.currency,lines:t.lines,netMinor:-t.netMinor,taxMinor:-t.taxMinor,totalMinor:-t.totalMinor,issuedAt:at,issuedBy:who};
   this.run("INSERT INTO invoices(tenant_id,id,kind,credit_of,number,state,currency,snapshot_json,total_minor,issue_date,customer_email,revision,created_at,updated_at,updated_by) VALUES(?,?,'credit',?,?,'issued',?,?,?,?,?,1,?,?,?)",this.tenant,creditId,input.invoiceId,number,original.currency,JSON.stringify(snapshot),-t.totalMinor,issueDate,r.customer_email??null,at,at,who);
   const credited=Number(r.credited_minor)+t.totalMinor,state=this.stateAfter(r,Number(r.paid_minor),credited);
   this.run('UPDATE invoices SET credited_minor=?,state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',credited,state,at,who,this.tenant,input.invoiceId);
   return {creditId,number,originalState:state};
  });
 }
 /** Void keeps the number and snapshot (no gaps); only an issued invoice without payments or credits can be voided. */
 void(invoiceId:string,reason:string,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now);text(reason,500,'invalid_request','A reason');
  return this.tx(()=>{
   const r=this.row(invoiceId);if(Number(r.revision)!==expectedRevision)bad('stale_revision','The invoice changed; reload it.');
   if(r.state==='draft'){this.run('DELETE FROM invoices WHERE tenant_id=? AND id=?',this.tenant,invoiceId);return {deleted:true};}
   if(r.kind!=='invoice'||r.state!=='issued'||Number(r.paid_minor)||Number(r.credited_minor))bad('invalid_state','Only an unpaid, uncredited issued invoice can be voided; use a credit note.');
   this.run("UPDATE invoices SET state='void',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",at,who,this.tenant,invoiceId);
   return {state:'void',reason};
  });
 }
 private present(r:Row,today?:string){
  const snap=r.snapshot_json?JSON.parse(String(r.snapshot_json)):null,d=r.draft_json?JSON.parse(String(r.draft_json)):null,open=['issued','partly_paid'].includes(String(r.state))&&r.kind==='invoice';
  return {id:String(r.id),kind:String(r.kind),number:r.number?String(r.number):null,state:String(r.state),currency:String(r.currency),customer:(snap??d)?.customer?.name??null,totalMinor:Number(r.total_minor),paidMinor:Number(r.paid_minor),creditedMinor:Number(r.credited_minor),outstandingMinor:r.kind==='invoice'&&r.state!=='void'?this.outstanding(r):0,issueDate:r.issue_date?String(r.issue_date):null,dueDate:r.due_date?String(r.due_date):null,overdue:!!(today&&open&&r.due_date&&String(r.due_date)<today),revision:Number(r.revision)};
 }
 list(filter:{state?:string;overdue?:boolean}={},now?:string){
  if(filter.state)oneOf(filter.state,['draft','issued','partly_paid','paid','void','credited'] as const);
  const today=now?iso(now).slice(0,10):undefined;
  const rows=filter.state?this.all('SELECT * FROM invoices WHERE tenant_id=? AND state=? ORDER BY coalesce(issue_date,created_at) DESC,id LIMIT 500',this.tenant,filter.state):this.all('SELECT * FROM invoices WHERE tenant_id=? ORDER BY coalesce(issue_date,created_at) DESC,id LIMIT 500',this.tenant);
  return rows.map(r=>this.present(r,today)).filter(i=>!filter.overdue||i.overdue);
 }
 document(invoiceId:string){
  const r=this.row(invoiceId),payments=this.all('SELECT amount_minor,method,reference,received_on FROM invoice_payments WHERE tenant_id=? AND invoice_id=? ORDER BY received_on,rowid',this.tenant,invoiceId).map(p=>({amountMinor:Number(p.amount_minor),method:String(p.method),reference:p.reference?String(p.reference):null,receivedOn:String(p.received_on)}));
  const draftValue=r.draft_json?JSON.parse(String(r.draft_json)):null;
  return {...this.present(r),document:r.snapshot_json?JSON.parse(String(r.snapshot_json)):{kind:'draft',...draftValue,...totals(draftValue.lines),seller:this.settings()?.seller??null},payments};
 }
 /** Journal-style read model for accountants: one row per issued document and per payment. */
 journal(from:string,to:string){
  if(!isDate(from)||!isDate(to)||to<from)bad('invalid_request','Choose a valid date range.');
  const docs=this.all("SELECT * FROM invoices WHERE tenant_id=? AND state<>'draft' AND issue_date>=? AND issue_date<=? ORDER BY issue_date,number",this.tenant,from,to).map(r=>{const s=JSON.parse(String(r.snapshot_json));return {type:r.kind==='credit'?'credit-note':'invoice',date:String(r.issue_date),number:String(r.number),state:String(r.state),currency:String(r.currency),netMinor:s.netMinor,taxMinor:s.taxMinor,totalMinor:s.totalMinor,customer:s.customer.name};});
  const pays=this.all('SELECT p.*,i.number,i.currency FROM invoice_payments p JOIN invoices i ON i.tenant_id=p.tenant_id AND i.id=p.invoice_id WHERE p.tenant_id=? AND p.received_on>=? AND p.received_on<=? ORDER BY p.received_on,p.rowid',this.tenant,from,to).map(p=>({type:'payment',date:String(p.received_on),number:String(p.number),currency:String(p.currency),totalMinor:Number(p.amount_minor),method:String(p.method),reference:p.reference?String(p.reference):null}));
  return {documents:docs,payments:pays};
 }
 exportFor(email:string){const e=text(email,254).toLowerCase();return this.all('SELECT id FROM invoices WHERE tenant_id=? AND customer_email=? ORDER BY created_at',this.tenant,e).map(r=>this.document(String(r.id)));}
 /** Drafts are deleted on erasure; issued documents are retained under the business's accounting obligation and reported as such. */
 eraseCustomer(email:string,by:string,now:string){
  actor(by);iso(now);const e=text(email,254).toLowerCase();
  return this.tx(()=>{
   const drafts=Number(this.run("DELETE FROM invoices WHERE tenant_id=? AND customer_email=? AND state='draft'",this.tenant,e).changes);
   const retained=Number(this.get<{n:number}>("SELECT count(*) n FROM invoices WHERE tenant_id=? AND customer_email=? AND state<>'draft'",this.tenant,e)!.n);
   return {deletedDrafts:drafts,retainedIssued:retained,retentionReason:retained?'Issued invoices and credit notes are kept for the accounting retention period agreed with the business’s accountant.':null};
  });
 }
}
export {validId};
