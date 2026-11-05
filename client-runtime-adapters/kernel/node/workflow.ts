/** Evidence workflows: a declared state machine over a pack's own records, with human evidence that another person verifies,
 * validity windows, revocation, an independent-actor rule, append-only history and care findings that only a fresh passing
 * check closes. Ported from the expansion kit's workflow store and monitor service (operator-side
 * reference, never shipped in client kits) onto the module kernel: one business scope, the kernel's command ledger, the module database.
 * A pack supplies its language-neutral workflow contract (the kit's workflow.contract.json) and its record rules. Evidence
 * is a human attestation; it never stands for a provider result (providerVerified stays false). */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,bad,text,iso,stamp,actor,plain,onlyKeys,oneOf,sha,newId,whole,isDate,currency,type Row} from './kernel.ts';
import type {ModuleApi,UiField} from './http.ts';

export type WorkflowAction={action:string;from:string[];to:string;inputFields:string[];requiredEvidenceKinds:string[];independentActor:boolean;startsEvidenceCycle:boolean};
export type WorkflowContract={id:string;version:number;mode:'manual-evidence-workflow';initialState:string;evidenceReplacementStates:string[];configFields:string[];actions:WorkflowAction[];externalEffectsEnabled:false;providerVerified:false};
export const evidenceKinds=['document','measurement','checklist','execution','receipt','approval','recovery-test'] as const;
export type CareResult={rule:string;result:'pass'|'fail'|'unknown';reason:string;detail?:Record<string,unknown>};
export type ActionContext={recordId:string;action:string;state:string;actor:string;author:string;config:Record<string,unknown>;facts:Record<string,unknown>;input:Record<string,unknown>;now:string;transitionedAt:string;appliedEvidence:string[];restoreEvidenceIds?:string[];evidence:{id:string;kind:string;observedAt:string;submittedAt:string;verifiedAt:string}[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const refId=(v:unknown,label='An ID')=>{if(typeof v!=='string'||!uuid.test(v))bad('invalid_request',label+' is invalid.');return v as string;};

/** Checks a contract once, so a broken declaration fails at start-up rather than in a client's workflow. */
export function checkWorkflowContract(c:WorkflowContract):WorkflowContract{
 const states=new Set([c.initialState,...c.actions.flatMap(a=>[...a.from,a.to])]),names=c.actions.map(a=>a.action);
 if(c.mode!=='manual-evidence-workflow'||c.externalEffectsEnabled!==false||c.providerVerified!==false)throw Error('Workflow '+c.id+' must be a manual evidence workflow without external effects.');
 if(new Set(names).size!==names.length||names.includes('replace-evidence')||c.actions.some(a=>!/^[a-z][a-z0-9-]{0,40}$/.test(a.action)||!a.from.length||a.requiredEvidenceKinds.some(k=>!(evidenceKinds as readonly string[]).includes(k))))throw Error('Workflow '+c.id+' has invalid actions.');
 if(c.evidenceReplacementStates.some(s=>!states.has(s)))throw Error('Workflow '+c.id+' names an unknown replacement state.');
 return c;
}

export class WorkflowStore extends ScopedStore {
 readonly contract:WorkflowContract;
 constructor(db:DatabaseSync,tenant:string,contract:WorkflowContract){super(db,tenant);this.contract=checkWorkflowContract(contract);}
 protected get module(){return this.contract.id;}
 protected migrateWorkflow(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS growth_workflows (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL,
    created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, config_json TEXT NOT NULL, facts_json TEXT NOT NULL, applied_json TEXT NOT NULL, retired_json TEXT NOT NULL,
    PRIMARY KEY(tenant_id,module,record_id));
   CREATE TABLE IF NOT EXISTS growth_workflow_events (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, seq INTEGER NOT NULL, action TEXT NOT NULL,
    from_state TEXT, to_state TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL, detail_json TEXT, PRIMARY KEY(tenant_id,module,record_id,seq));
   CREATE TRIGGER IF NOT EXISTS growth_workflow_events_no_rewrite BEFORE UPDATE ON growth_workflow_events WHEN NEW.detail_json IS NOT NULL OR NEW.action<>OLD.action OR NEW.actor<>OLD.actor OR NEW.at<>OLD.at OR NEW.to_state<>OLD.to_state BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS growth_workflow_events_no_delete BEFORE DELETE ON growth_workflow_events BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TABLE IF NOT EXISTS growth_evidence (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL,
    content TEXT NOT NULL, sha256 TEXT NOT NULL, observed_at TEXT NOT NULL, valid_until TEXT NOT NULL, submitted_by TEXT NOT NULL, submitted_at TEXT NOT NULL,
    verified_by TEXT, verified_at TEXT, revoked INTEGER NOT NULL DEFAULT 0, revoked_by TEXT, revoked_at TEXT, revoke_reason TEXT, erased INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,module,id));
   CREATE INDEX IF NOT EXISTS growth_evidence_record ON growth_evidence(tenant_id,module,record_id,submitted_at);
   CREATE TABLE IF NOT EXISTS growth_care_findings (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, rule TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','closed')),
    opened_at TEXT NOT NULL, closed_at TEXT, last_result TEXT NOT NULL, last_reason TEXT NOT NULL, last_checked_at TEXT NOT NULL, detail_json TEXT, PRIMARY KEY(tenant_id,module,record_id,rule,opened_at));
   CREATE TABLE IF NOT EXISTS growth_care_checks (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, rule TEXT NOT NULL, result TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL,
    PRIMARY KEY(tenant_id,module,record_id,rule));`);
 }
 // Pack rules. A pack must say whether a record exists and is live, validate config and action input, and may run an action's calculation.
 protected recordLive(_recordId:string):boolean{return false;}
 protected validateConfig(config:Record<string,unknown>):Record<string,unknown>{return config;}
 protected validateInput(_action:string,input:Record<string,unknown>):Record<string,unknown>{return input;}
 /** Runs an action's rule or calculation; may change facts and may return the state to move to (a declared state). */
 protected onAction(_c:ActionContext):string|void{}
 protected careRules(_view:ReturnType<WorkflowStore['workflowView']>,_now:string):CareResult[]{return [];}

 /** End states an action may compute that the kit contract does not list as a target (declared by the pack). */
 protected extraStates():string[]{return [];}
 states(){return [...new Set([this.contract.initialState,...this.contract.actions.flatMap(a=>[...a.from,a.to]),...this.extraStates()])];}
 private requireLive(recordId:string){if(!this.recordLive(recordId))bad('not_found','Record not found.');}
 private raw(recordId:string){return this.get('SELECT * FROM growth_workflows WHERE tenant_id=? AND module=? AND record_id=?',this.tenant,this.module,recordId);}
 private evidenceRow(id:string){return this.get('SELECT * FROM growth_evidence WHERE tenant_id=? AND module=? AND id=?',this.tenant,this.module,id);}
 private history(recordId:string,action:string,from:string|null,to:string,revision:number,by:string,at:string,detail:unknown){
  const seq=Number(this.get<{n:number}>('SELECT coalesce(max(seq),0)+1 n FROM growth_workflow_events WHERE tenant_id=? AND module=? AND record_id=?',this.tenant,this.module,recordId)!.n);
  this.run('INSERT INTO growth_workflow_events(tenant_id,module,record_id,seq,action,from_state,to_state,revision,actor,at,detail_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)',this.tenant,this.module,recordId,seq,action,from,to,revision,by,at,detail===undefined?null:JSON.stringify(detail));
 }
 /** Current = intact, not revoked or erased, verified by someone other than the submitter, and inside its validity window now. */
 protected evidenceCurrent(r:Row|undefined,now:string){
  if(!r||Number(r.revoked)||Number(r.erased)||!r.verified_by||r.verified_by===r.submitted_by||sha(String(r.content))!==r.sha256)return false;
  const t=stamp(now);return stamp(r.observed_at)<=t&&stamp(r.valid_until)>=t;
 }
 protected evidenceView(r:Row,now:string,withContent=false){
  return {id:String(r.id),recordId:String(r.record_id),kind:String(r.kind),description:String(r.description),...(withContent?{content:String(r.content)}:{}),sha256:String(r.sha256),
   observedAt:String(r.observed_at),validUntil:String(r.valid_until),submittedBy:String(r.submitted_by),submittedAt:String(r.submitted_at),verifiedBy:r.verified_by?String(r.verified_by):null,verifiedAt:r.verified_at?String(r.verified_at):null,
   revoked:!!Number(r.revoked),revokedBy:r.revoked_by?String(r.revoked_by):null,revokeReason:r.revoke_reason?String(r.revoke_reason):null,erased:!!Number(r.erased),revision:Number(r.revision),current:this.evidenceCurrent(r,now)};
 }
 /** Opens the workflow for a new record, inside the pack's own transaction. */
 protected startWorkflow(recordId:string,config:Record<string,unknown>,by:string,now:string,facts:Record<string,unknown>={}){
  const who=actor(by),at=iso(now),clean=this.validateConfig(onlyKeys(plain(config,'invalid_config'),this.contract.configFields,'invalid_config'));
  if(this.contract.configFields.some(k=>clean[k]===undefined))bad('invalid_config','Every workflow setting is required.');
  return this.tx(()=>{
   if(this.raw(recordId))bad('conflict','This record already has a workflow.');
   this.run('INSERT INTO growth_workflows(tenant_id,module,record_id,state,revision,created_by,created_at,updated_at,config_json,facts_json,applied_json,retired_json) VALUES(?,?,?,?,1,?,?,?,?,?,?,?)',this.tenant,this.module,recordId,this.contract.initialState,who,at,at,JSON.stringify(clean),JSON.stringify(facts),'[]','[]');
   this.history(recordId,'created',null,this.contract.initialState,1,who,at,{config:clean});
   return {state:this.contract.initialState,revision:1};
  });
 }
 workflowState(recordId:string){return this.raw(recordId)?.state as string|undefined;}
 workflowView(recordId:string,now:string){
  const r=this.raw(recordId);if(!r)bad('not_found','Workflow not found.');
  const applied=JSON.parse(String(r!.applied_json)) as string[],invalid=applied.filter(id=>!this.evidenceCurrent(this.evidenceRow(id),now));
  const state=String(r!.state),actions=this.contract.actions.filter(a=>a.from.includes(state)).map(a=>({action:a.action,to:a.to,inputFields:a.inputFields,requiredEvidenceKinds:a.requiredEvidenceKinds,independentActor:a.independentActor}));
  return {recordId,state,revision:Number(r!.revision),createdBy:String(r!.created_by),createdAt:String(r!.created_at),updatedAt:String(r!.updated_at),config:JSON.parse(String(r!.config_json)) as Record<string,unknown>,
   facts:JSON.parse(String(r!.facts_json)) as Record<string,unknown>,appliedEvidence:applied,retiredEvidenceCycles:JSON.parse(String(r!.retired_json)) as unknown[],nextActions:actions,
   canReplaceEvidence:this.contract.evidenceReplacementStates.includes(state),
   assurance:{evidenceCurrent:invalid.length===0,invalidEvidenceIds:invalid,providerVerified:false,classification:'manual-human-attestation'}};
 }
 workflowDetail(recordId:string,now:string){
  const view=this.workflowView(recordId,now);
  const evidence=this.all('SELECT * FROM growth_evidence WHERE tenant_id=? AND module=? AND record_id=? ORDER BY submitted_at,rowid',this.tenant,this.module,recordId).map(e=>this.evidenceView(e,now,true));
  const history=this.all('SELECT seq,action,from_state,to_state,revision,actor,at,detail_json FROM growth_workflow_events WHERE tenant_id=? AND module=? AND record_id=? ORDER BY seq',this.tenant,this.module,recordId)
   .map(h=>({seq:Number(h.seq),action:String(h.action),from:h.from_state===null?null:String(h.from_state),to:String(h.to_state),revision:Number(h.revision),actor:String(h.actor),at:String(h.at),detail:h.detail_json===null?null:JSON.parse(String(h.detail_json))}));
  return {...view,evidence,history,findings:this.findings({recordId})};
 }
 addEvidence(recordId:string,input:unknown,by:string,now:string,key?:unknown){
  const who=actor(by),at=iso(now),e=onlyKeys(plain(input,'invalid_evidence'),['kind','description','content','observedAt','validUntil'],'invalid_evidence');
  const kind=oneOf(e.kind,evidenceKinds,'invalid_evidence','The evidence kind'),description=text(e.description,300,'invalid_evidence','A description'),content=text(e.content,16000,'invalid_evidence','The evidence');
  const observed=iso(e.observedAt),until=iso(e.validUntil),t=stamp(at);
  if(stamp(observed)>t||stamp(until)<t||stamp(until)<=stamp(observed))bad('invalid_evidence','Evidence must be observed already and still valid now.');
  const make=()=>{this.requireLive(recordId);if(!this.raw(recordId))bad('not_found','Workflow not found.');const id=newId();
   this.run('INSERT INTO growth_evidence(tenant_id,module,record_id,id,kind,description,content,sha256,observed_at,valid_until,submitted_by,submitted_at,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1)',this.tenant,this.module,recordId,id,kind,description,content,sha(content),observed,until,who,at);
   return this.evidenceView(this.evidenceRow(id)!,at);};
  if(key!==undefined&&key!==null&&key!=='')return this.command(this.module+':evidence',key as string,{recordId,kind,description,content,observed,until},now,make);
  return this.tx(make);
 }
 verifyEvidence(evidenceId:string,expectedRevision:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),id=refId(evidenceId,'The evidence');
  return this.tx(()=>{
   const r=this.evidenceRow(id);if(!r||Number(r.erased))bad('not_found','Evidence not found.');
   if(Number(r!.revoked)||r!.verified_by)bad('invalid_state','Only unverified evidence can be verified.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','This evidence changed; reload it.');
   if(r!.submitted_by===who)bad('forbidden','Another person must verify evidence they did not submit.');
   const t=stamp(at);if(sha(String(r!.content))!==r!.sha256||stamp(r!.valid_until)<t||stamp(r!.observed_at)>t)bad('invalid_state','The evidence is no longer intact or valid.');
   this.run('UPDATE growth_evidence SET verified_by=?,verified_at=?,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?',who,at,this.tenant,this.module,id);
   return this.evidenceView(this.evidenceRow(id)!,at);
  });
 }
 revokeEvidence(evidenceId:string,expectedRevision:unknown,reason:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),id=refId(evidenceId,'The evidence'),why=text(reason,500,'invalid_request','A reason');
  return this.tx(()=>{
   const r=this.evidenceRow(id);if(!r||Number(r.erased))bad('not_found','Evidence not found.');
   if(Number(r!.revoked))bad('invalid_state','The evidence is already revoked.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','This evidence changed; reload it.');
   this.run('UPDATE growth_evidence SET revoked=1,revoked_by=?,revoked_at=?,revoke_reason=?,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?',who,at,why,this.tenant,this.module,id);
   this.history(String(r!.record_id),'evidence-revoked',null,String(this.raw(String(r!.record_id))?.state??''),Number(this.raw(String(r!.record_id))?.revision??0),who,at,{evidenceId:id,reason:why});
   return this.evidenceView(this.evidenceRow(id)!,at);
  });
 }
 /** One declared action, or replace-evidence. The evidence given must be current; its kinds must cover the action's required kinds. */
 act(recordId:string,action:unknown,expectedRevision:unknown,evidenceIds:unknown,input:unknown,by:string,now:string){
  const who=actor(by),at=iso(now),name=text(action,60,'invalid_request','An action');
  const ids=evidenceIds===undefined?[]:(Array.isArray(evidenceIds)&&evidenceIds.length<=20?[...new Set(evidenceIds.map(x=>refId(x,'The evidence')))]:bad('invalid_request','Give up to 20 evidence IDs.'));
  const raw=input===undefined||input===null?{}:plain(input,'invalid_input');
  return this.tx(()=>{
   this.requireLive(recordId);const r=this.raw(recordId);if(!r)bad('not_found','Workflow not found.');
   if(Number(r!.revision)!==expectedRevision)bad('stale_revision','This workflow changed; reload it.');
   const view=this.workflowView(recordId,at),state=view.state;
   const evidence=ids.map(id=>{const e=this.evidenceRow(id);if(!e||e.record_id!==recordId||!this.evidenceCurrent(e,at))bad('invalid_evidence','Each piece of evidence must belong to this record, be verified by another person and be valid now.');return {id,kind:String(e!.kind),observedAt:String(e!.observed_at),submittedAt:String(e!.submitted_at),verifiedAt:String(e!.verified_at)};});
   let next:string,facts=view.facts,applied=view.appliedEvidence,retired=view.retiredEvidenceCycles,detail:Record<string,unknown>;
   if(name==='replace-evidence'){
    const v=onlyKeys(raw,['replacedEvidenceId','replacementEvidenceId'],'invalid_input'),old=refId(v.replacedEvidenceId,'The replaced evidence'),fresh=refId(v.replacementEvidenceId,'The replacement evidence');
    if(!view.canReplaceEvidence)bad('invalid_state','Evidence of an approved or closed workflow cannot be replaced.');
    if(who===view.createdBy)bad('forbidden','Another person must replace evidence on a workflow they did not start.');
    if(!applied.includes(old)||applied.includes(fresh)||!ids.includes(fresh))bad('invalid_evidence','Replace evidence in use with new, current evidence given here.');
    if(this.evidenceRow(old)!.kind!==evidence.find(e=>e.id===fresh)!.kind)bad('invalid_evidence','The replacement must be the same kind of evidence.');
    applied=applied.map(id=>id===old?fresh:id);next=state;detail={replacedEvidenceId:old,replacementEvidenceId:fresh};
   }else{
    const def=this.contract.actions.find(a=>a.action===name);if(!def)bad('invalid_request','Unknown workflow action.');
    if(!def!.from.includes(state))bad('invalid_state',`The action ${name} is not available in the state ${state}.`);
    const clean=this.validateInput(name,onlyKeys(raw,def!.inputFields,'invalid_input'));
    if(def!.inputFields.some(k=>clean[k]===undefined))bad('invalid_input','Every field of this action is required.');
    if(def!.independentActor&&who===view.createdBy)bad('forbidden','Another person must take this step on a workflow they started.');
    if(def!.independentActor&&!def!.startsEvidenceCycle&&!view.assurance.evidenceCurrent)bad('invalid_evidence','Earlier evidence must still be current before an independent step.');
    if(!def!.requiredEvidenceKinds.every(k=>evidence.some(e=>e.kind===k)))bad('invalid_evidence','This step needs verified evidence of kind: '+def!.requiredEvidenceKinds.join(', ')+'.');
    facts=structuredClone(view.facts);
    const ctx:ActionContext={recordId,action:name,state,actor:who,author:view.createdBy,config:view.config,facts,input:clean,now:at,transitionedAt:view.updatedAt,appliedEvidence:[...applied],evidence};
    const dynamic=this.onAction(ctx);
    if(dynamic!==undefined&&!this.states().includes(dynamic))throw Error('Workflow '+this.module+' returned an undeclared state.');
    if(def!.startsEvidenceCycle){retired=[...retired,{revision:view.revision,state,evidenceIds:applied}];applied=[];}
    if(ctx.restoreEvidenceIds)applied=[...ctx.restoreEvidenceIds];
    applied=[...new Set([...applied,...ids])];next=dynamic??def!.to;detail={input:clean,evidenceIds:ids};
   }
   const revision=view.revision+1;
   if(JSON.stringify(facts).length+JSON.stringify(retired).length>250_000)bad('invalid_state','This workflow is full; start a new reviewed record.');
   this.run('UPDATE growth_workflows SET state=?,revision=?,updated_at=?,facts_json=?,applied_json=?,retired_json=? WHERE tenant_id=? AND module=? AND record_id=?',next,revision,at,JSON.stringify(facts),JSON.stringify(applied),JSON.stringify(retired),this.tenant,this.module,recordId);
   this.history(recordId,name,state,next,revision,who,at,detail);
   return this.workflowView(recordId,at);
  });
 }
 /** Runs the kernel's evidence rule and the pack's rules for every live workflow. A failing result opens a finding; only a
  * passing result closes it; an unknown result leaves it as it is. Returns what changed. */
 careCheck(by:string,now:string,limit=200){
  const who=actor(by),at=iso(now);whole(limit,1,1000,'invalid_request','The limit');
  return this.tx(()=>{
   let checked=0,opened=0,closed=0;
   for(const w of this.all('SELECT record_id FROM growth_workflows WHERE tenant_id=? AND module=? ORDER BY updated_at,rowid LIMIT ?',this.tenant,this.module,limit)){
    const recordId=String(w.record_id);if(!this.recordLive(recordId))continue;
    const view=this.workflowView(recordId,at);checked++;
    const evidence:CareResult=view.appliedEvidence.length?{rule:'workflow_evidence',result:view.assurance.evidenceCurrent?'pass':'fail',reason:'manual_evidence_validity',...(view.assurance.evidenceCurrent?{}:{detail:{invalidEvidenceIds:view.assurance.invalidEvidenceIds}})}:{rule:'workflow_evidence',result:'unknown',reason:'no_workflow_evidence'};
    for(const res of [evidence,...this.careRules(view,at)]){
     this.run('INSERT INTO growth_care_checks(tenant_id,module,record_id,rule,result,reason,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant_id,module,record_id,rule) DO UPDATE SET result=excluded.result,reason=excluded.reason,at=excluded.at',this.tenant,this.module,recordId,res.rule,res.result,res.reason,at);
     const open=this.get("SELECT opened_at FROM growth_care_findings WHERE tenant_id=? AND module=? AND record_id=? AND rule=? AND state='open'",this.tenant,this.module,recordId,res.rule);
     if(res.result==='fail'&&!open){this.run("INSERT INTO growth_care_findings(tenant_id,module,record_id,rule,state,opened_at,last_result,last_reason,last_checked_at,detail_json) VALUES(?,?,?,?,'open',?,?,?,?,?)",this.tenant,this.module,recordId,res.rule,at,res.result,res.reason,at,res.detail?JSON.stringify(res.detail):null);opened++;this.history(recordId,'finding-opened',null,view.state,view.revision,who,at,{rule:res.rule,reason:res.reason});
      this.ueEmit('care.finding.opened',this.module,{type:'care-finding',id:recordId+':'+res.rule},{recordId,rule:res.rule,reason:res.reason,openedAt:at},at);}
     else if(open){
      const close=res.result==='pass';
      this.run(`UPDATE growth_care_findings SET last_result=?,last_reason=?,last_checked_at=?,detail_json=?${close?",state='closed',closed_at=?":''} WHERE tenant_id=? AND module=? AND record_id=? AND rule=? AND opened_at=?`,res.result,res.reason,at,res.detail?JSON.stringify(res.detail):null,...(close?[at]:[]),this.tenant,this.module,recordId,res.rule,open.opened_at);
      if(close){closed++;this.history(recordId,'finding-closed',null,view.state,view.revision,who,at,{rule:res.rule,reason:res.reason});
       this.ueEmit('care.finding.closed',this.module,{type:'care-finding',id:recordId+':'+res.rule},{recordId,rule:res.rule,reason:res.reason,openedAt:String(open.opened_at),closedAt:at},at);}
     }
    }
   }
   return {checked,opened,closed,open:Number(this.get<{n:number}>("SELECT count(*) n FROM growth_care_findings WHERE tenant_id=? AND module=? AND state='open'",this.tenant,this.module)!.n)};
  });
 }
 findings(filter:{recordId?:string;open?:boolean}={}){
  const where=['tenant_id=?','module=?'],p:unknown[]=[this.tenant,this.module];
  if(filter.recordId){where.push('record_id=?');p.push(filter.recordId);}if(filter.open)where.push("state='open'");
  return this.all(`SELECT * FROM growth_care_findings WHERE ${where.join(' AND ')} ORDER BY opened_at DESC,rowid DESC LIMIT 500`,...p).map(f=>({recordId:String(f.record_id),rule:String(f.rule),state:String(f.state),openedAt:String(f.opened_at),closedAt:f.closed_at?String(f.closed_at):null,
   lastResult:String(f.last_result),lastReason:String(f.last_reason),lastCheckedAt:String(f.last_checked_at),detail:f.detail_json===null?null:JSON.parse(String(f.detail_json))}));
 }
 /** Erasure keeps the workflow skeleton (states, actors, times, hashes) and clears evidence text and history detail. */
 protected eraseWorkflow(recordId:string,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const r=this.raw(recordId);if(!r)return {erased:false};
   this.run("UPDATE growth_evidence SET description='[erased]',content='[erased]',revoke_reason=NULL,erased=1,revision=revision+1 WHERE tenant_id=? AND module=? AND record_id=? AND erased=0",this.tenant,this.module,recordId);
   this.run('UPDATE growth_workflow_events SET detail_json=NULL WHERE tenant_id=? AND module=? AND record_id=?',this.tenant,this.module,recordId);
   this.run('UPDATE growth_care_findings SET detail_json=NULL WHERE tenant_id=? AND module=? AND record_id=?',this.tenant,this.module,recordId);
   this.run("UPDATE growth_workflows SET facts_json='{}',config_json='{}',updated_at=? WHERE tenant_id=? AND module=? AND record_id=?",at,this.tenant,this.module,recordId);
   this.history(recordId,'erased',null,String(r.state),Number(r.revision),who,at,undefined);
   return {erased:true};
  });
 }
}

/** Admin commands and queries every evidence-workflow pack shares; `record` is the pack's name for its record ID field. */
export function workflowCommands(record:string){
 type C={store:WorkflowStore;actor:string;now:string};
 return {
  'add-evidence':{fields:[record,'kind','description','content','observedAt','validUntil','requestKey'],run:(c:C,b:Record<string,unknown>)=>{const {[record]:id,requestKey,action:_action,...e}=b;return c.store.addEvidence(refId(id,'The record'),e,c.actor,c.now,requestKey);}},
  'verify-evidence':{fields:['evidenceId','revision'],run:(c:C,b:Record<string,unknown>)=>c.store.verifyEvidence(String(b.evidenceId),b.revision,c.actor,c.now)},
  'revoke-evidence':{fields:['evidenceId','revision','reason'],run:(c:C,b:Record<string,unknown>)=>c.store.revokeEvidence(String(b.evidenceId),b.revision,b.reason,c.actor,c.now)},
  act:{fields:[record,'workflowAction','revision','evidenceIds','input'],run:(c:C,b:Record<string,unknown>)=>c.store.act(refId(b[record],'The record'),b.workflowAction,b.revision,b.evidenceIds,b.input,c.actor,c.now)},
  'care-check':{fields:[],run:(c:C)=>c.store.careCheck(c.actor,c.now)},
 };
}

/** Record workflows: a pack whose records are one typed form (a tax obligation, a risk, a policy revision) declares its
 * fields and workflow settings once; the kernel stores, validates, lists, exports and erases them, and gives them the
 * standard admin API and console. Records can be changed only while the workflow is in its initial state. */
export type RecordField={key:string;label:string;kind:'text'|'textarea'|'date'|'instant'|'currency'|'signedMinor'|'whole'|'list'|'choice'|'rows';options?:string[];columns?:RecordField[];required?:boolean;max?:number;min?:number;money?:string;column?:boolean;hint?:string;personal?:boolean};
export type RecordSchema={kind:'workflow-records';record:string;fields:RecordField[];config:RecordField[]};
const LIMIT=10_000_000_000_000;
export function fieldValue(f:RecordField,v:unknown,code='invalid_record'):unknown{
 if(v===undefined||v===null||v===''){if(f.required!==false)bad(code,f.label+' is required.');return f.kind==='list'?[]:undefined;}
 switch(f.kind){
  case 'text':case 'textarea':return text(v,f.max??(f.kind==='textarea'?4000:200),code,f.label);
  case 'date':if(!isDate(v))bad(code,f.label+' must be a date.');return v;
  case 'instant':return iso(v);
  case 'currency':return currency(v);
  case 'signedMinor':return whole(v,-LIMIT,LIMIT,'invalid_amount',f.label);
  case 'whole':return whole(v,f.min??0,f.max??1_000_000_000,code,f.label);
  case 'choice':return oneOf(v,f.options??[],code,f.label);
  case 'rows':{const min=f.min??1,max=f.max??100,cols=f.columns??[];if(!Array.isArray(v)||v.length<min||v.length>max)bad(code,`${f.label} must have ${min}–${max} rows.`);
   const rows=(v as unknown[]).map(x=>fieldValues(cols,x,code)),first=cols[0]?.key;if(first&&new Set(rows.map(r=>r[first])).size!==rows.length)bad(code,`${f.label} lists the same ${cols[0].label.toLowerCase()} twice.`);return rows;}
  case 'list':{const min=f.min??1,max=f.max??50;if(!Array.isArray(v)||v.length<min||v.length>max)bad(code,`${f.label} must list ${min}–${max} names.`);
   const out=(v as unknown[]).map(x=>text(x,120,code,f.label));if(new Set(out).size!==out.length)bad(code,f.label+' lists a name twice.');return out;}
 }
 return undefined;
}
export function fieldValues(fields:RecordField[],raw:unknown,code='invalid_record'):Record<string,unknown>{
 const r=onlyKeys(plain(raw===undefined||raw===null?{}:raw,code),fields.map(f=>f.key),code),out:Record<string,unknown>={};
 for(const f of fields){const v=fieldValue(f,r[f.key],code);if(v!==undefined)out[f.key]=v;}
 return out;
}

export class RecordWorkflowStore extends WorkflowStore {
 readonly schema:RecordSchema;
 constructor(db:DatabaseSync,tenant:string,contract:WorkflowContract,schema:RecordSchema){
  super(db,tenant,contract);
  if(schema.config.map(f=>f.key).sort().join()!==[...contract.configFields].sort().join())throw Error('Record schema of '+contract.id+' must declare every workflow setting.');
  this.schema=schema;
 }
 migrate(){
  this.migrateWorkflow();
  this.db.exec(`CREATE TABLE IF NOT EXISTS growth_workflow_records (tenant_id TEXT NOT NULL, module TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, data_json TEXT NOT NULL,
   revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,module,id));`);
 }
 /** Pack rules on a new or changed record and its settings (for example: the reviewer in the settings is the record's reviewer). */
 protected checkRecord(_data:Record<string,unknown>,_config:Record<string,unknown>,_now:string):void{}
 /** Settings a pack derives from a linked source record (for example order lines from the online store). */
 protected completeConfig(_data:Record<string,unknown>,config:Record<string,unknown>,_now:string):Record<string,unknown>{return config;}
 /** Facts the workflow starts with (for example every candidate as applied). */
 protected initialFacts(_data:Record<string,unknown>,_config:Record<string,unknown>,_now:string):Record<string,unknown>{return {};}
 protected validateConfig(c:Record<string,unknown>){return fieldValues(this.schema.config,c,'invalid_config');}
 protected recordLive(id:string){const r=this.recordRow(id);return !!r&&!Number(r.erased);}
 private recordRow(id:string){return this.get('SELECT * FROM growth_workflow_records WHERE tenant_id=? AND module=? AND id=?',this.tenant,this.module,id);}
 protected record(id:string){const r=this.recordRow(refId(id,'The record'));if(!r||Number(r.erased))bad('not_found','Record not found.');return {id:String(r!.id),title:String(r!.title),data:JSON.parse(String(r!.data_json)) as Record<string,unknown>,revision:Number(r!.revision),createdAt:String(r!.created_at),createdBy:String(r!.created_by),updatedAt:String(r!.updated_at)};}
 createRecord(input:unknown,by:string,now:string,key?:unknown){
  const who=actor(by),at=iso(now),i=onlyKeys(plain(input,'invalid_record'),['title','data','config'],'invalid_record');
  const title=text(i.title,200,'invalid_record','A title'),data=fieldValues(this.schema.fields,i.data);let config=this.validateConfig(onlyKeys(plain(i.config===undefined||i.config===null?{}:i.config,'invalid_config'),this.contract.configFields,'invalid_config'));
  config=this.completeConfig(data,config,at);this.checkRecord(data,config,at);
  const make=()=>{const id=newId();
   this.run('INSERT INTO growth_workflow_records(tenant_id,module,id,title,data_json,revision,created_at,created_by,updated_at) VALUES(?,?,?,?,?,1,?,?,?)',this.tenant,this.module,id,title,JSON.stringify(data),at,who,at);
   const w=this.startWorkflow(id,config,who,at,this.initialFacts(data,config,at));return {id,state:w.state,revision:w.revision};};
  return key!==undefined&&key!==null&&key!==''?this.command(this.module+':record',key as string,{title,data,config},now,make):this.tx(make);
 }
 updateRecord(id:string,input:unknown,expectedRevision:unknown,by:string,now:string){
  actor(by);const at=iso(now),i=onlyKeys(plain(input,'invalid_record'),['title','data'],'invalid_record'),title=text(i.title,200,'invalid_record','A title'),data=fieldValues(this.schema.fields,i.data);
  return this.tx(()=>{
   const r=this.record(id);if(r.revision!==expectedRevision)bad('stale_revision','This record changed; reload it.');
   if(this.workflowState(r.id)!==this.contract.initialState)bad('invalid_state','The record is fixed once its workflow has started.');
   this.checkRecord(data,this.workflowView(r.id,at).config,at);
   this.run('UPDATE growth_workflow_records SET title=?,data_json=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND module=? AND id=?',title,JSON.stringify(data),at,this.tenant,this.module,r.id);
   return {id:r.id,revision:r.revision+1};
  });
 }
 private summary(id:string,now:string){
  const r=this.record(id),w=this.workflowView(id,now);
  return {id:r.id,title:r.title,...r.data,recordRevision:r.revision,state:w.state,revision:w.revision,evidenceCurrent:w.assurance.evidenceCurrent,nextActions:w.nextActions.map(a=>a.action),openFindings:this.findings({recordId:id,open:true}).length,createdBy:r.createdBy,updatedAt:w.updatedAt};
 }
 list(now:string){return this.all('SELECT id FROM growth_workflow_records WHERE tenant_id=? AND module=? AND erased=0 ORDER BY created_at DESC,rowid DESC LIMIT 200',this.tenant,this.module).map(r=>this.summary(String(r.id),now));}
 detail(id:string,now:string){const r=this.record(id);return {record:r,workflow:this.workflowDetail(r.id,now)};}
 exportRecord(id:string,now:string){return {format:'growth-'+this.module+'-v1',exportedAt:iso(now),...this.detail(id,now)};}
 /** Erasure clears the title, text fields and evidence text; dates, amounts, scores, states and hashes stay for audit. */
 erase(id:string,by:string,now:string){
  const who=actor(by);
  return this.tx(()=>{
   const r=this.recordRow(refId(id,'The record'));if(!r)bad('not_found','Record not found.');if(Number(r!.erased))return {erased:false};
   const data=JSON.parse(String(r!.data_json)) as Record<string,unknown>;
   for(const f of this.schema.fields)if(data[f.key]!==undefined&&(['text','textarea','list'].includes(f.kind)||f.personal))data[f.key]=f.kind==='list'?['[erased]']:'[erased]';
   this.run("UPDATE growth_workflow_records SET title='[erased]',data_json=?,erased=1,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?",JSON.stringify(data),this.tenant,this.module,r!.id);
   this.eraseWorkflow(String(r!.id),who,now);return {erased:true};
  });
 }
}

const uiKinds={text:'text',textarea:'textarea',date:'date',instant:'datetime',currency:'text',signedMinor:'money',whole:'number',list:'list',choice:'select',rows:'json'} as const;
const uiField=(prefix:string,f:RecordField):UiField=>({name:prefix+f.key,label:f.label,kind:uiKinds[f.kind],...(f.options?{options:f.options}:{}),...(f.required!==false?{required:true}:{}),...(f.hint?{hint:f.hint}:{})});
/** The standard admin module of a record-workflow pack: records, evidence, history, findings, export, erasure and the console. */
export function recordWorkflowModule<S extends RecordWorkflowStore>(module:string,permission:string,schema:RecordSchema,contract:WorkflowContract,store:()=>S,labels:{title:string;intro:string;itemLabel:string}):ModuleApi<S>{
 const id=(p:URLSearchParams)=>String(p.get('id')||'');
 const actionNames=[...contract.actions.map(a=>a.action),'replace-evidence'];
 const inputHint=contract.actions.filter(a=>a.inputFields.length).map(a=>a.action+': '+a.inputFields.join(', ')).join('; ');
 return {module,permission,
  queries:{
   records:{run:({store,now})=>({records:store.list(now)})},
   record:{run:({store,now},p)=>store.detail(id(p),now)},
   evidence:{run:({store,now},p)=>{const w=store.detail(id(p),now).workflow;return {state:w.state,revision:w.revision,evidenceCurrent:w.assurance.evidenceCurrent,evidence:w.evidence.map(e=>({...e,applied:w.appliedEvidence.includes(e.id)}))};}},
   history:{run:({store,now},p)=>({history:store.detail(id(p),now).workflow.history})},
   findings:{run:({store},p)=>({findings:store.findings({open:p.get('open')==='1'})})},
   export:{owner:true,run:({store,now},p)=>store.exportRecord(id(p),now)},
  },
  commands:{
   'create-record':{fields:['record','requestKey'],run:({store,actor,now},b)=>store.createRecord(b.record,actor,now,b.requestKey)},
   'update-record':{fields:['recordId','record','revision'],run:({store,actor,now},b)=>store.updateRecord(String(b.recordId),b.record,b.revision,actor,now)},
   ...workflowCommands('recordId'),
   erase:{owner:true,fields:['recordId'],run:({store,actor,now},b)=>store.erase(String(b.recordId),actor,now)},
  } as ModuleApi<S>['commands'],
  ui:{title:labels.title,intro:labels.intro,
   views:[
    {query:'records',title:labels.title,columns:[{key:'title',label:labels.itemLabel},{key:'state',label:'State'},...schema.fields.filter(f=>f.column).map(f=>({key:f.key,label:f.label,...(f.money?{money:f.money}:{})})),{key:'nextActions',label:'Next steps'},{key:'evidenceCurrent',label:'Evidence current'},{key:'openFindings',label:'Open findings'},{key:'id',label:'ID'}],
     rowActions:[{command:'act',label:'Workflow step',fields:[{name:'workflowAction',label:'Step',kind:'select',options:actionNames,required:true},{name:'evidenceIds',label:'Evidence IDs (comma separated)',kind:'list'},{name:'input',label:'Input (JSON)'+(inputHint?' — '+inputHint:''),kind:'json'}],map:{recordId:'id',revision:'revision'}},
      {command:'add-evidence',label:'Add evidence',fields:[{name:'kind',label:'Kind',kind:'select',options:[...evidenceKinds],required:true},{name:'description',label:'Description',kind:'text',required:true},{name:'content',label:'What was checked (no passwords or card numbers)',kind:'textarea',required:true},{name:'observedAt',label:'Observed at',kind:'datetime',required:true},{name:'validUntil',label:'Valid until',kind:'datetime',required:true},{name:'requestKey',label:'',kind:'key'}],map:{recordId:'id'}},
      {command:'erase',label:'Erase',owner:true,confirm:'Erase this record’s text and evidence text? Dates, amounts, states and hashes stay for audit.',map:{recordId:'id'}}]},
    {query:'evidence',title:'Evidence of a record',params:[{name:'id',label:labels.itemLabel+' ID',kind:'text',required:true}],columns:[{key:'kind',label:'Kind'},{key:'description',label:'Description'},{key:'submittedBy',label:'Submitted by'},{key:'verifiedBy',label:'Verified by'},{key:'validUntil',label:'Valid until'},{key:'current',label:'Current'},{key:'applied',label:'Used'},{key:'revoked',label:'Revoked'},{key:'id',label:'ID'}],
     rowActions:[{command:'verify-evidence',label:'Verify',confirm:'Confirm you checked this evidence yourself.',map:{evidenceId:'id',revision:'revision'}},{command:'revoke-evidence',label:'Revoke',fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{evidenceId:'id',revision:'revision'}}]},
    {query:'history',title:'Workflow history',params:[{name:'id',label:labels.itemLabel+' ID',kind:'text',required:true}],columns:[{key:'seq',label:'#'},{key:'at',label:'When'},{key:'actor',label:'Who'},{key:'action',label:'Step'},{key:'from',label:'From'},{key:'to',label:'To'},{key:'detail',label:'Detail'}]},
    {query:'findings',title:'Care findings',params:[{name:'open',label:'Open only',kind:'checkbox'}],columns:[{key:'recordId',label:labels.itemLabel},{key:'rule',label:'Rule'},{key:'state',label:'State'},{key:'openedAt',label:'Opened'},{key:'closedAt',label:'Closed'},{key:'lastResult',label:'Last check'},{key:'lastReason',label:'Reason'},{key:'detail',label:'Detail'}]}],
   forms:[{command:'create-record',title:'New '+labels.itemLabel.toLowerCase(),fields:[{name:'record.title',label:labels.itemLabel,kind:'text',required:true},...schema.fields.map(f=>uiField('record.data.',f)),...schema.config.map(f=>uiField('record.config.',f)),{name:'requestKey',label:'',kind:'key'}],submit:'Create',done:'Created'},
    {command:'care-check',title:'Run care checks now',intro:'Also runs on the schedule. A failing check opens a finding; only a later passing check closes it.',fields:[],submit:'Check',done:'Checked'}]},
 };
}
