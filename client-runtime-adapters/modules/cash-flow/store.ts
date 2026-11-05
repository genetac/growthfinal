/** Cash flow: dated scenarios of expected money in and out, a projection that refuses to invent a balance from stale or
 * unknown inputs, an evidence workflow (review with a measurement, independent approval, close with a receipt and the
 * actual closing balance) and care checks for the reserve floor, a missed review date and an overdue close.
 * The calculation is the expansion kit's C04 cashScenario, ported to whole minor units; the workflow contract is the kit's
 * capabilities/cash-flow/workflow.contract.json. Nothing here moves money or connects to a bank. */
import type {DatabaseSync} from 'node:sqlite';
import {WorkflowStore,refId,type WorkflowContract,type ActionContext,type CareResult} from '../../kernel/node/workflow.ts';
import {bad,text,optionalText,whole,isDate,currency,actor,iso,plain,onlyKeys,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';

export const cashFlowWorkflow:WorkflowContract={id:'cash-flow',version:1,mode:'manual-evidence-workflow',initialState:'draft',evidenceReplacementStates:['draft','reviewed'],configFields:['minimumReserveMinor'],
 actions:[{action:'review',from:['draft'],to:'reviewed',inputFields:[],requiredEvidenceKinds:['measurement'],independentActor:false,startsEvidenceCycle:false},
  {action:'approve',from:['reviewed'],to:'approved',inputFields:[],requiredEvidenceKinds:['approval'],independentActor:true,startsEvidenceCycle:false},
  {action:'close',from:['approved'],to:'closed',inputFields:['actualClosingMinor','closingDate'],requiredEvidenceKinds:['receipt'],independentActor:false,startsEvidenceCycle:false}],
 externalEffectsEnabled:false,providerVerified:false};

export type Flow={id:string;economicEventId:string;date:string;direction:'in'|'out';kind:'actual'|'committed'|'forecast';quality:'fresh'|'stale'|'unknown';amountMinor:number};
const LIMIT=10_000_000_000_000;
const signed=(v:unknown,label:string)=>whole(v,-LIMIT,LIMIT,'invalid_amount',label);
const safe=(n:number)=>{if(!Number.isSafeInteger(n))bad('invalid_amount','The total is too large.');return n;};
/** C04: flows dated after asOf up to the horizon move the balance; any such flow that is not fresh makes the result
 * incomplete (no ending balance); a repeated economic event or another currency is refused. */
export function cashScenario(s:{currency:string;openingMinor:number;asOf:string;horizon:string;flows:(Flow&{currency?:string})[]}){
 const code=currency(s.currency);signed(s.openingMinor,'The opening balance');if(!isDate(s.asOf)||!isDate(s.horizon))bad('invalid_scenario','Use calendar dates.');if(s.horizon<s.asOf)bad('invalid_scenario','The horizon is before the opening date.');
 const seen=new Set<string>(),unknown:string[]=[],included:string[]=[];let balance=s.openingMinor;
 for(const f of s.flows){
  if(seen.has(f.economicEventId))bad('conflict','The same economic event is listed twice.');seen.add(f.economicEventId);
  if(f.currency!==undefined&&f.currency!==code)bad('invalid_currency','Every flow must be in the scenario currency.');
  if(f.date<=s.asOf||f.date>s.horizon)continue;
  if(f.quality!=='fresh'){unknown.push(f.id);continue;}
  balance=safe(balance+(f.direction==='in'?f.amountMinor:-f.amountMinor));included.push(f.id);
 }
 if(unknown.length)return {status:'incomplete' as const,currency:code,missingOrStale:unknown,included};
 return {status:'scenario' as const,currency:code,asOf:s.asOf,horizon:s.horizon,endingMinor:balance,included};
}

export class CashFlowStore extends WorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,cashFlowWorkflow);}
 migrate(){
  this.migrateWorkflow();
  this.db.exec(`CREATE TABLE IF NOT EXISTS cash_scenarios (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL, opening_minor INTEGER NOT NULL,
    as_of TEXT NOT NULL, horizon TEXT NOT NULL, review_by TEXT, created_at TEXT NOT NULL, created_by TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS cash_flows (tenant_id TEXT NOT NULL, scenario_id TEXT NOT NULL, id TEXT NOT NULL, economic_event_id TEXT NOT NULL, label TEXT NOT NULL, date TEXT NOT NULL,
    direction TEXT NOT NULL CHECK(direction IN ('in','out')), kind TEXT NOT NULL CHECK(kind IN ('actual','committed','forecast')), quality TEXT NOT NULL CHECK(quality IN ('fresh','stale','unknown')),
    amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), revision INTEGER NOT NULL, voided INTEGER NOT NULL DEFAULT 0, void_reason TEXT, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,scenario_id,id));
   CREATE INDEX IF NOT EXISTS cash_flows_date ON cash_flows(tenant_id,scenario_id,date,id);`);
 }
 private scenario(id:string){return this.get('SELECT * FROM cash_scenarios WHERE tenant_id=? AND id=?',this.tenant,id);}
 private live(id:string):Row{const r=this.scenario(refId(id,'The scenario'));if(!r||Number(r.erased))bad('not_found','Scenario not found.');return r!;}
 protected recordLive(id:string){const r=this.scenario(id);return !!r&&!Number(r.erased);}
 protected validateConfig(c:Record<string,unknown>){return {minimumReserveMinor:signed(c.minimumReserveMinor,'The minimum reserve')};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action!=='close')return i;
  if(!isDate(i.closingDate))bad('invalid_input','The closing date must be a date.');
  return {actualClosingMinor:signed(i.actualClosingMinor,'The actual closing balance'),closingDate:i.closingDate};
 }
 private flows(id:string):Flow[]{
  return this.all('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND voided=0 ORDER BY date,rowid',this.tenant,id).map(f=>({id:String(f.id),economicEventId:String(f.economic_event_id),date:String(f.date),direction:f.direction as Flow['direction'],kind:f.kind as Flow['kind'],quality:f.quality as Flow['quality'],amountMinor:Number(f.amount_minor)}));
 }
 preview(id:string){const s=this.live(id);return cashScenario({currency:String(s.currency),openingMinor:Number(s.opening_minor),asOf:String(s.as_of),horizon:String(s.horizon),flows:this.flows(String(s.id))});}
 protected onAction(c:ActionContext){
  const s=this.live(c.recordId);
  if(c.action==='review'){
   const p=this.preview(c.recordId);if(p.status!=='scenario')return bad('invalid_state','Some flows in the period are stale or unknown; refresh them before the review.');
   c.facts.projection=p;c.facts.reserveBreached=p.endingMinor<Number(c.config.minimumReserveMinor);
  }
  if(c.action==='close'){
   if(c.input.closingDate!==s.horizon)bad('invalid_input','The closing date must be the scenario horizon.');
   if(String(s.horizon)>c.now.slice(0,10))bad('invalid_state','A future horizon cannot be closed yet.');
   const p=c.facts.projection as {endingMinor:number};
   c.facts.actualClosingMinor=c.input.actualClosingMinor;c.facts.varianceMinor=safe(Number(c.input.actualClosingMinor)-p.endingMinor);
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const s=this.live(view.recordId),today=now.slice(0,10),reserve=Number(view.config.minimumReserveMinor),out:CareResult[]=[];
  if(view.state==='closed')out.push({rule:'cash_reserve',result:'pass',reason:'scenario_closed'});
  else{const p=this.preview(view.recordId);
   out.push(p.status==='incomplete'?{rule:'cash_reserve',result:'unknown',reason:'cash_inputs_incomplete',detail:{missingOrStale:p.missingOrStale}}:
    {rule:'cash_reserve',result:p.endingMinor<reserve?'fail':'pass',reason:'manual_amount_threshold',detail:{endingMinor:p.endingMinor,minimumReserveMinor:reserve,currency:p.currency}});}
  out.push(!s.review_by?{rule:'review_due',result:'unknown',reason:'no_review_date'}:{rule:'review_due',result:view.state==='draft'&&today>String(s.review_by)?'fail':'pass',reason:'explicit_review_deadline',detail:{reviewBy:String(s.review_by)}});
  out.push({rule:'close_due',result:view.state==='approved'&&today>String(s.horizon)?'fail':'pass',reason:'horizon_passed',detail:{horizon:String(s.horizon)}});
  return out;
 }
 createScenario(input:unknown,by:string,now:string,key?:unknown){
  const who=actor(by),at=iso(now),i=onlyKeys(plain(input,'invalid_scenario'),['name','currency','openingMinor','asOf','horizon','minimumReserveMinor','reviewBy'],'invalid_scenario');
  const name=text(i.name,120,'invalid_scenario','A name'),code=currency(i.currency),opening=signed(i.openingMinor,'The opening balance'),reserve=signed(i.minimumReserveMinor,'The minimum reserve');
  if(!isDate(i.asOf)||!isDate(i.horizon))bad('invalid_scenario','Use calendar dates for the opening date and horizon.');
  const asOf=String(i.asOf),horizon=String(i.horizon),reviewBy=optionalText(i.reviewBy,10,'invalid_scenario','The review date');
  if(horizon<=asOf)bad('invalid_scenario','The horizon must be after the opening date.');
  if(Date.parse(horizon)-Date.parse(asOf)>400*86_400_000)bad('invalid_scenario','A scenario covers at most 400 days.');
  if(reviewBy!==undefined&&!isDate(reviewBy))bad('invalid_scenario','The review date must be a date.');
  const make=()=>{const id=newId();
   this.run('INSERT INTO cash_scenarios(tenant_id,id,name,currency,opening_minor,as_of,horizon,review_by,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,id,name,code,opening,asOf,horizon,reviewBy??null,at,who);
   const w=this.startWorkflow(id,{minimumReserveMinor:reserve},who,at);return {id,state:w.state,revision:w.revision};};
  const payload={name,code,opening,asOf,horizon,reserve,reviewBy:reviewBy??null};
  return key!==undefined&&key!==null&&key!==''?this.command('cash-flow:scenario',key as string,payload,now,make):this.tx(make);
 }
 private mutable(id:string){const s=this.live(id);if(this.workflowState(String(s.id))!=='draft')bad('invalid_state','Flows are fixed once the scenario is reviewed.');return s;}
 /** New flow: revision 0 and no id. A change: the flow's id and current revision. */
 saveFlow(scenarioId:string,flow:unknown,expectedRevision:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),f=onlyKeys(plain(flow,'invalid_flow'),['id','economicEventId','label','date','direction','kind','quality','amountMinor','currency'],'invalid_flow');
  const economic=text(f.economicEventId,120,'invalid_flow','An economic event reference'),label=text(f.label,200,'invalid_flow','A label');
  if(!isDate(f.date))bad('invalid_flow','The flow date must be a date.');
  const direction=oneOf(f.direction,['in','out'] as const,'invalid_flow','The direction'),kind=oneOf(f.kind,['actual','committed','forecast'] as const,'invalid_flow','The kind'),quality=oneOf(f.quality,['fresh','stale','unknown'] as const,'invalid_flow','The quality');
  const amount=whole(f.amountMinor,0,LIMIT,'invalid_amount','The amount');
  return this.tx(()=>{
   const s=this.mutable(scenarioId);if(f.currency!==undefined&&f.currency!==s.currency)bad('invalid_currency','Every flow must be in the scenario currency.');
   const flowId=f.id===undefined?null:refId(f.id,'The flow'),old=flowId?this.get('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND id=?',this.tenant,s.id,flowId):undefined;
   if(flowId&&!old)bad('not_found','Flow not found.');
   if(Number(old?.revision??0)!==expectedRevision)bad('stale_revision','This flow changed; reload it.');
   if(old&&Number(old.voided))bad('invalid_state','A voided flow cannot be changed.');
   if(this.get('SELECT 1 FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND economic_event_id=? AND voided=0 AND id<>?',this.tenant,s.id,economic,flowId??''))bad('conflict','Another flow already records this economic event.');
   if(!old&&Number(this.get<{n:number}>('SELECT count(*) n FROM cash_flows WHERE tenant_id=? AND scenario_id=?',this.tenant,s.id)!.n)>=2000)bad('invalid_state','A scenario holds at most 2000 flows.');
   const id=flowId??newId(),revision=Number(old?.revision??0)+1;
   if(old)this.run('UPDATE cash_flows SET economic_event_id=?,label=?,date=?,direction=?,kind=?,quality=?,amount_minor=?,revision=?,updated_at=?,updated_by=? WHERE tenant_id=? AND scenario_id=? AND id=?',economic,label,f.date,direction,kind,quality,amount,revision,at,who,this.tenant,s.id,id);
   else this.run('INSERT INTO cash_flows(tenant_id,scenario_id,id,economic_event_id,label,date,direction,kind,quality,amount_minor,revision,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?)',this.tenant,s.id,id,economic,label,f.date,direction,kind,quality,amount,at,who);
   return {id,revision};
  });
 }
 voidFlow(scenarioId:string,flowId:unknown,expectedRevision:unknown,reason:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),id=refId(flowId,'The flow'),why=text(reason,300,'invalid_request','A reason');
  return this.tx(()=>{
   const s=this.mutable(scenarioId),old=this.get('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND id=?',this.tenant,s.id,id);
   if(!old)bad('not_found','Flow not found.');if(Number(old!.voided))bad('invalid_state','The flow is already voided.');
   if(Number(old!.revision)!==expectedRevision)bad('stale_revision','This flow changed; reload it.');
   this.run('UPDATE cash_flows SET voided=1,void_reason=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND scenario_id=? AND id=?',why,at,who,this.tenant,s.id,id);
   return {id,revision:Number(old!.revision)+1,voided:true};
  });
 }
 private summary(s:Row,now:string){
  const w=this.workflowView(String(s.id),now),p=this.preview(String(s.id)),reserve=Number(w.config.minimumReserveMinor);
  return {id:String(s.id),name:String(s.name),currency:String(s.currency),openingMinor:Number(s.opening_minor),asOf:String(s.as_of),horizon:String(s.horizon),reviewBy:s.review_by?String(s.review_by):null,
   state:w.state,revision:w.revision,minimumReserveMinor:reserve,preview:p.status,endingMinor:p.status==='scenario'?p.endingMinor:null,belowReserve:p.status==='scenario'?p.endingMinor<reserve:null,
   evidenceCurrent:w.assurance.evidenceCurrent,openFindings:this.findings({recordId:String(s.id),open:true}).length,createdBy:String(s.created_by),createdAt:String(s.created_at)};
 }
 list(now:string){return this.all('SELECT * FROM cash_scenarios WHERE tenant_id=? AND erased=0 ORDER BY horizon DESC,created_at DESC,rowid DESC LIMIT 200',this.tenant).map(s=>this.summary(s,now));}
 detail(id:string,now:string){
  const s=this.live(id),flows=this.all('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? ORDER BY date,rowid',this.tenant,s.id).map(f=>({id:String(f.id),economicEventId:String(f.economic_event_id),label:String(f.label),date:String(f.date),direction:String(f.direction),kind:String(f.kind),quality:String(f.quality),amountMinor:Number(f.amount_minor),revision:Number(f.revision),voided:!!Number(f.voided),voidReason:f.void_reason?String(f.void_reason):null,updatedAt:String(f.updated_at),updatedBy:String(f.updated_by)}));
  return {scenario:this.summary(s,now),flows,projection:this.preview(String(s.id)),workflow:this.workflowDetail(String(s.id),now)};
 }
 /** The owner's portable copy of one scenario: inputs, workflow, evidence, history and findings. */
 exportScenario(id:string,now:string){return {format:'growth-cash-flow-v1',exportedAt:iso(now),...this.detail(id,now)};}
 /** Erasure clears names, labels, reasons, evidence text and history detail; amounts, dates, states and hashes stay for audit. */
 erase(id:string,by:string,now:string){
  const who=actor(by);
  return this.tx(()=>{
   const s=this.scenario(refId(id,'The scenario'));if(!s)bad('not_found','Scenario not found.');if(Number(s!.erased))return {erased:false};
   this.run("UPDATE cash_scenarios SET name='[erased]',erased=1 WHERE tenant_id=? AND id=?",this.tenant,s!.id);
   this.run("UPDATE cash_flows SET label='[erased]',void_reason=NULL WHERE tenant_id=? AND scenario_id=?",this.tenant,s!.id);
   this.eraseWorkflow(String(s!.id),who,now);return {erased:true};
  });
 }
}
