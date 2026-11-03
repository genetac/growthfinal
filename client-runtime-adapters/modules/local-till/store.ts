/** Local till: cash sessions with an opening float, gap-free receipts, voids, refunds against receipts, cash-up variance and a day report.
 * This is NOT a certified fiscal device. Where the law requires a registered fiscal cash register, that device remains the legal record. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,iso,actor,currency,minor,lines,inclusiveTotals,oneOf,newId,type Row,type LineInput} from '../../kernel/node/kernel.ts';

const methods=['cash','card-terminal','other'] as const;
export class LocalTillStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS till_sessions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, register TEXT NOT NULL, currency TEXT NOT NULL, float_minor INTEGER NOT NULL, opened_at TEXT NOT NULL, opened_by TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('open','closed')), counted_minor INTEGER, expected_minor INTEGER, closed_at TEXT, closed_by TEXT, close_note TEXT, PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS till_one_open ON till_sessions(tenant_id,register) WHERE state='open';
   CREATE TABLE IF NOT EXISTS till_receipts (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number INTEGER NOT NULL, session_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('sale','refund','void')), refers_to TEXT,
    method TEXT NOT NULL, lines_json TEXT NOT NULL, total_minor INTEGER NOT NULL, tendered_minor INTEGER, change_minor INTEGER, reason TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));`);
  appendOnly(this.db,'till_receipts');
 }
 open(register:string,cur:string,floatMinor:number,by:string,now:string){
  const who=actor(by),at=iso(now),reg=text(register,40,'invalid_request','Register'),c=currency(cur),fl=minor(floatMinor,'Float');
  return this.tx(()=>{if(this.get("SELECT 1 FROM till_sessions WHERE tenant_id=? AND register=? AND state='open'",this.tenant,reg))bad('conflict','This register already has an open session.');
   const id=newId();this.run("INSERT INTO till_sessions(tenant_id,id,register,currency,float_minor,opened_at,opened_by,state) VALUES(?,?,?,?,?,?,?,'open')",this.tenant,id,reg,c,fl,at,who);return {sessionId:id};});
 }
 private session(id:string,open=true){const r=this.get('SELECT * FROM till_sessions WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Session not found.');if(open&&r!.state!=='open')bad('invalid_state','The session is closed.');return r!;}
 private receipt(sessionId:string,kind:string,method:string,items:unknown,total:number,who:string,at:string,extra:{refersTo?:string;tendered?:number;change?:number;reason?:string}={}){
  const id=newId(),number=this.nextNumber('till:receipt');
  this.run('INSERT INTO till_receipts(tenant_id,id,number,session_id,kind,refers_to,method,lines_json,total_minor,tendered_minor,change_minor,reason,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',this.tenant,id,number,sessionId,kind,extra.refersTo??null,method,JSON.stringify(items),total,extra.tendered??null,extra.change??null,extra.reason??null,at,who);
  return {id,number};
 }
 /** Ring up a sale. Cash sales need the amount tendered; change is computed, never typed. */
 sale(input:{sessionId:string;lines:LineInput[];method:string;tenderedMinor?:number;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),items=lines(input?.lines,100),method=oneOf(input.method,methods,'invalid_sale','Method'),t=inclusiveTotals(items);
  return this.command('till:sale',input.requestKey,{...input},now,()=>{this.session(input.sessionId);
   let tendered:number|undefined,change:number|undefined;if(method==='cash'){tendered=minor(input.tenderedMinor,'Tendered');if(tendered<t.totalMinor)bad('invalid_sale','The cash tendered is less than the total.');change=tendered-t.totalMinor;}
   const r=this.receipt(input.sessionId,'sale',method,t.lines,t.totalMinor,who,at,{tendered,change});return {receiptId:r.id,number:r.number,totalMinor:t.totalMinor,changeMinor:change??0};});
 }
 private refunded(saleId:string){return this.all("SELECT lines_json FROM till_receipts WHERE tenant_id=? AND refers_to=? AND kind='refund'",this.tenant,saleId).flatMap(r=>JSON.parse(String(r.lines_json)) as {description:string;quantity:number}[]);}
 /** Void the latest sale of an open session (a mistake caught at the counter). Older sales are refunded instead. */
 void(saleId:string,reason:string,by:string,now:string){
  const who=actor(by),at=iso(now),why=text(reason,300,'invalid_request','A reason');
  return this.tx(()=>{const s=this.get("SELECT * FROM till_receipts WHERE tenant_id=? AND id=? AND kind='sale'",this.tenant,saleId);if(!s)bad('not_found','Sale not found.');this.session(String(s!.session_id));
   const last=this.get("SELECT id FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number DESC LIMIT 1",this.tenant,String(s!.session_id));if(String(last!.id)!==saleId)bad('invalid_state','Only the latest receipt can be voided; refund older sales.');
   const r=this.receipt(String(s!.session_id),'void',String(s!.method),JSON.parse(String(s!.lines_json)),-Number(s!.total_minor),who,at,{refersTo:saleId,reason:why});return {receiptId:r.id,number:r.number};});
 }
 /** Refund some or all lines of an earlier sale, never more than was sold, through an open session. */
 refund(input:{sessionId:string;saleId:string;lines:{description:string;quantity:number}[];method:string;reason:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),method=oneOf(input?.method,methods,'invalid_refund','Method'),why=text(input.reason,300,'invalid_refund','A reason');
  return this.command('till:refund',input.requestKey,{...input},now,()=>{this.session(input.sessionId);
   const s=this.get("SELECT * FROM till_receipts WHERE tenant_id=? AND id=? AND kind='sale'",this.tenant,input.saleId);if(!s)bad('not_found','Sale not found.');
   if(this.get("SELECT 1 FROM till_receipts WHERE tenant_id=? AND refers_to=? AND kind='void'",this.tenant,input.saleId))bad('invalid_state','That sale was voided.');
   const sold=JSON.parse(String(s!.lines_json)) as (LineInput&{totalMinor:number})[],done=this.refunded(input.saleId);
   if(!Array.isArray(input.lines)||!input.lines.length)bad('invalid_refund','Choose lines to refund.');
   const out=input.lines.map(l=>{const line=sold.find(x=>x.description===l.description);if(!line)bad('invalid_refund','That line is not on the sale.');const q=whole(l.quantity,1,1e6,'invalid_refund','Quantity');
    const already=done.filter(d=>d.description===l.description).reduce((a,d)=>a+d.quantity,0);if(already+q>line!.quantity)bad('invalid_refund','You cannot refund more than was sold.');
    return {description:line!.description,quantity:q,unitMinor:line!.unitMinor,taxBasisPoints:line!.taxBasisPoints};});
   const t=inclusiveTotals(out),r=this.receipt(input.sessionId,'refund',method,t.lines,-t.totalMinor,who,at,{refersTo:input.saleId,reason:why});return {receiptId:r.id,number:r.number,totalMinor:-t.totalMinor};});
 }
 private expectedCash(sessionId:string){const s=this.session(sessionId,false);return Number(s.float_minor)+Number(this.get<{n:number}>("SELECT coalesce(sum(total_minor),0) n FROM till_receipts WHERE tenant_id=? AND session_id=? AND method='cash'",this.tenant,sessionId)!.n);}
 /** Cash-up: the counted drawer against the float plus cash takings; the variance is recorded, never adjusted away. */
 close(sessionId:string,countedMinor:number,note:string|undefined,by:string,now:string){
  const who=actor(by),at=iso(now),counted=minor(countedMinor,'Counted cash');
  return this.tx(()=>{this.session(sessionId);const expected=this.expectedCash(sessionId),variance=counted-expected;if(variance!==0&&!note)bad('invalid_request','Explain the cash difference of '+variance+' before closing.');
   this.run("UPDATE till_sessions SET state='closed',counted_minor=?,expected_minor=?,closed_at=?,closed_by=?,close_note=? WHERE tenant_id=? AND id=?",counted,expected,at,who,optionalText(note,300)??null,this.tenant,sessionId);return {expectedMinor:expected,countedMinor:counted,varianceMinor:variance};});
 }
 /** Day/session report: totals by kind and method, tax, receipt number range and cash variance. */
 report(sessionId:string){
  const s=this.session(sessionId,false),rows=this.all('SELECT * FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number',this.tenant,sessionId);
  const by:Record<string,Record<string,number>>={};let tax=0;for(const r of rows){(by[String(r.kind)]??={})[String(r.method)]=(by[String(r.kind)]?.[String(r.method)]??0)+Number(r.total_minor);tax+=(JSON.parse(String(r.lines_json)) as {taxMinor:number}[]).reduce((a,l)=>a+l.taxMinor,0)*(Number(r.total_minor)<0?-1:1);}
  return {register:String(s.register),currency:String(s.currency),state:String(s.state),openedAt:String(s.opened_at),closedAt:s.closed_at?String(s.closed_at):null,receipts:rows.length,firstNumber:rows[0]?Number(rows[0].number):null,lastNumber:rows.at(-1)?Number(rows.at(-1)!.number):null,
   totals:by,taxMinor:tax,netTakingsMinor:rows.reduce((a,r)=>a+Number(r.total_minor),0),expectedCashMinor:this.expectedCash(sessionId),countedMinor:s.counted_minor===null?null:Number(s.counted_minor),varianceMinor:s.counted_minor===null?null:Number(s.counted_minor)-Number(s.expected_minor),note:s.close_note?String(s.close_note):null,
   fiscalNotice:'Not a certified fiscal register. Where a registered fiscal device is required, it remains the legal record.'};
 }
 sessions(){return this.all('SELECT * FROM till_sessions WHERE tenant_id=? ORDER BY opened_at DESC LIMIT 200',this.tenant).map((r:Row)=>({id:String(r.id),register:String(r.register),state:String(r.state),openedAt:String(r.opened_at),openedBy:String(r.opened_by),closedAt:r.closed_at?String(r.closed_at):null}));}
 receipts(sessionId:string){this.session(sessionId,false);return this.all('SELECT * FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number DESC',this.tenant,sessionId).map(r=>({id:String(r.id),number:Number(r.number),kind:String(r.kind),method:String(r.method),totalMinor:Number(r.total_minor),refersTo:r.refers_to?String(r.refers_to):null,reason:r.reason?String(r.reason):null,at:String(r.at),by:String(r.by_actor),lines:JSON.parse(String(r.lines_json))}));}
}
