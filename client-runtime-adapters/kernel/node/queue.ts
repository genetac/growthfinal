/** Work-queue primitive: typed items, a declared state machine, assignment, due dates, append-only notes and history, erasure.
 * A module supplies its kind, states, transitions and field schema; the invariants live here once. */
import type {DatabaseSync} from 'node:sqlite';
import type {ModuleApi,UiField} from './http.ts';
import {ScopedStore,bad,text,whole,iso,actor,isDate,isEmail,isBounded,plain,onlyKeys,minor,newId,type Row} from './kernel.ts';

export type QueueField={key:string;kind:'text'|'textarea'|'email'|'phone'|'number'|'date'|'select'|'money'|'checkbox'|'url';required?:boolean;max?:number;min?:number;options?:string[];personal?:boolean;publicInput?:boolean;label?:string;column?:boolean;hint?:string};
export type QueueConfig={kind:string;states:string[];initial:string;transitions:Record<string,string[]>;closed:string[];fields:QueueField[];titleMax?:number;publicCreate?:boolean;requireAssigneeFor?:string[];approvalRoles?:Record<string,'owner'>;separateApprover?:boolean};
export type QueueItemInput={title:string;data?:Record<string,unknown>;assignee?:string|null;dueDate?:string|null;priority?:number};

function validateData(fields:QueueField[],value:unknown,publicOnly=false):Record<string,unknown>{
 const raw=value===undefined?{}:plain(value,'invalid_item');
 const allowed=fields.filter(f=>!publicOnly||f.publicInput);onlyKeys(raw,allowed.map(f=>f.key),'invalid_item');
 const out:Record<string,unknown>={};
 for(const f of allowed){
  const v=raw[f.key];
  if(v===undefined||v===null||v===''){if(f.required)bad('required_field',`${f.key} is required.`);continue;}
  if(f.kind==='checkbox'){if(typeof v!=='boolean')bad('invalid_item',`${f.key} must be true or false.`);out[f.key]=v;continue;}
  if(f.kind==='number'){out[f.key]=whole(v,f.min??-1e9,f.max??1e9,'invalid_item',f.label??f.key);continue;}
  if(f.kind==='money'){out[f.key]=minor(v,f.key);continue;}
  const s=text(v,f.max??(f.kind==='textarea'?4000:300),'invalid_item',f.key);
  if(f.kind==='email'&&!isEmail(s))bad('invalid_item',`${f.key} must be an email address.`);
  if(f.kind==='phone'&&!/^[+0-9 ()-]{3,40}$/.test(s))bad('invalid_item',`${f.key} must be a phone number.`);
  if(f.kind==='date'&&!isDate(s))bad('invalid_item',`${f.key} must be a date.`);
  if(f.kind==='url'){let ok=false;try{ok=['https:','http:'].includes(new URL(s).protocol);}catch{}if(!ok)bad('invalid_item',`${f.key} must be a web address.`);}
  if(f.kind==='select'&&!f.options!.includes(s))bad('invalid_item',`${f.key} is not an allowed option.`);
  out[f.key]=s;
 }
 return out;
}

export class QueueStore extends ScopedStore {
 readonly config:QueueConfig;
 constructor(db:DatabaseSync,tenant:string,config:QueueConfig){
  super(db,tenant);
  if(!config.states.includes(config.initial)||Object.entries(config.transitions).some(([a,b])=>!config.states.includes(a)||b.some(x=>!config.states.includes(x)))||config.closed.some(s=>!config.states.includes(s)))throw Error('Invalid queue configuration for '+config.kind);
  this.config=config;
 }
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS work_items (
    tenant_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL, title TEXT, data_json TEXT, assignee TEXT, due_date TEXT,
    priority INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(tenant_id,kind,id));
   CREATE INDEX IF NOT EXISTS work_items_queue ON work_items(tenant_id,kind,state,due_date);
   CREATE INDEX IF NOT EXISTS work_items_page ON work_items(tenant_id,kind,created_at DESC,id DESC);
   CREATE TABLE IF NOT EXISTS work_history (
    tenant_id TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, event TEXT NOT NULL, detail TEXT,
    PRIMARY KEY(tenant_id,kind,item_id,seq));
   CREATE TRIGGER IF NOT EXISTS work_history_no_rewrite BEFORE UPDATE ON work_history WHEN NEW.detail IS NOT NULL OR NEW.event<>OLD.event OR NEW.at<>OLD.at OR NEW.by_actor<>OLD.by_actor OR NEW.item_id<>OLD.item_id BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS work_history_no_delete BEFORE DELETE ON work_history BEGIN SELECT RAISE(ABORT,'append_only'); END;`);
 }
 private item(itemId:string):Row|undefined{return this.get('SELECT * FROM work_items WHERE tenant_id=? AND kind=? AND id=?',this.tenant,this.config.kind,itemId);}
 private live(itemId:string):Row{const r=this.item(itemId);if(!r||Number(r.erased))bad('not_found','Item not found.');return r!;}
 private history(itemId:string,by:string,at:string,event:string,detail?:string){
  const seq=Number(this.get<{n:number}>('SELECT coalesce(max(seq),0)+1 n FROM work_history WHERE tenant_id=? AND kind=? AND item_id=?',this.tenant,this.config.kind,itemId)!.n);
  this.run('INSERT INTO work_history(tenant_id,kind,item_id,seq,at,by_actor,event,detail) VALUES(?,?,?,?,?,?,?,?)',this.tenant,this.config.kind,itemId,seq,at,by,event,detail??null);
 }
 private checkRevision(r:Row,expected:unknown){if(Number(r.revision)!==expected)bad('stale_revision','This item changed; reload it before saving.');}
 private common(input:QueueItemInput){
  const titleMax=this.config.titleMax??200;
  return {title:text(input.title,titleMax,'invalid_item','A title'),assignee:input.assignee?text(input.assignee,120,'invalid_item','An assignee'):null,dueDate:input.dueDate?(isDate(input.dueDate)?input.dueDate:bad('invalid_item','The due date is invalid.')):null,priority:input.priority===undefined?0:whole(input.priority,0,3,'invalid_item','Priority')};
 }
 /** Module rules: refuse or annotate data before it is stored, and check a state change against the item's data. */
 protected beforeSave(_data:Record<string,unknown>,_existing:Row|null,_input:QueueItemInput,_now?:string):void {}
 protected beforeMove(_item:Row,_to:string,_data:Record<string,unknown>):void {}
 private insert(input:QueueItemInput,data:Record<string,unknown>,by:string,now:string){
  this.beforeSave(data,null,input,now);const c=this.common(input),itemId=newId(),at=iso(now);
  this.run('INSERT INTO work_items(tenant_id,kind,id,state,title,data_json,assignee,due_date,priority,revision,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,1,?,?,?,?)',this.tenant,this.config.kind,itemId,this.config.initial,c.title,JSON.stringify(data),c.assignee,c.dueDate,c.priority,at,by,at,by);
  this.history(itemId,by,at,'created',this.config.initial);
  return {id:itemId,state:this.config.initial,revision:1};
 }
 create(input:QueueItemInput,by:string,now:string,key?:string){
  const who=actor(by),data=validateData(this.config.fields,plain(input,'invalid_item').data);
  if(key)return this.command(this.config.kind+':create',key,{input,data},now,()=>this.insert(input,data,who,now));
  return this.tx(()=>this.insert(input,data,who,now));
 }
 /** Public intake for kinds that allow it; only fields marked publicInput are accepted, and a request key is mandatory. */
 createPublic(title:string,data:unknown,key:string,now:string){
  if(!this.config.publicCreate)bad('unavailable','Public requests are not enabled.');
  const clean=validateData(this.config.fields,data,true);
  return this.command(this.config.kind+':public',key,{title,clean},now,()=>{const r=this.insert({title},clean,'public',now);return {id:r.id,state:r.state};});
 }
 update(itemId:string,input:QueueItemInput,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now),data=validateData(this.config.fields,plain(input,'invalid_item').data),c=this.common(input);
  return this.tx(()=>{
   const r=this.live(itemId);this.checkRevision(r,expectedRevision);
   if(this.config.closed.includes(String(r.state)))bad('invalid_state','A closed item cannot be edited.');
   this.beforeSave(data,r,input,now);
   // Fields not sent keep their value; assignment has its own command and history entry.
   const keep=(k:keyof QueueItemInput,fresh:unknown,old:unknown)=>input[k]===undefined?old:fresh;
   this.run('UPDATE work_items SET title=?,data_json=?,assignee=?,due_date=?,priority=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',c.title,JSON.stringify(data),keep('assignee',c.assignee,r.assignee),keep('dueDate',c.dueDate,r.due_date),keep('priority',c.priority,r.priority),at,who,this.tenant,this.config.kind,itemId);
   this.history(itemId,who,at,'updated');return {revision:expectedRevision+1};
  });
 }
 move(itemId:string,state:string,expectedRevision:number,by:string,now:string,owner=false){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const r=this.live(itemId);this.checkRevision(r,expectedRevision);
   const from=String(r.state);if(from===state)return {revision:expectedRevision,changed:false};
   if(!(this.config.transitions[from]??[]).includes(state))bad('invalid_state',`An item cannot move from ${from} to ${state}.`);
   if(this.config.approvalRoles?.[state]==='owner'&&!owner)bad('forbidden','Owner approval is required for this step.');
   if(this.config.requireAssigneeFor?.includes(state)&&!r.assignee)bad('invalid_state','Assign the item before this step.');
   this.beforeMove(r,state,JSON.parse(String(r.data_json)));
   if(this.config.separateApprover&&this.config.approvalRoles?.[state]&&String(r.created_by)===who)bad('forbidden','Another person must approve an item they did not create.');
   this.run('UPDATE work_items SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',state,at,who,this.tenant,this.config.kind,itemId);
   this.history(itemId,who,at,'moved',from+'→'+state);return {revision:expectedRevision+1,changed:true};
  });
 }
 assign(itemId:string,assignee:string|null,expectedRevision:number,by:string,now:string){
  const who=actor(by),at=iso(now),to=assignee?text(assignee,120,'invalid_item','An assignee'):null;
  return this.tx(()=>{
   const r=this.live(itemId);this.checkRevision(r,expectedRevision);
   this.run('UPDATE work_items SET assignee=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',to,at,who,this.tenant,this.config.kind,itemId);
   this.history(itemId,who,at,'assigned',to??'unassigned');return {revision:expectedRevision+1};
  });
 }
 note(itemId:string,body:string,by:string,now:string){
  const who=actor(by),at=iso(now),clean=text(body,4000,'invalid_note','A note');
  return this.tx(()=>{this.live(itemId);this.history(itemId,who,at,'note',clean);return {ok:true};});
 }
 private present(r:Row,today?:string){
  const closed=this.config.closed.includes(String(r.state));
  return {id:String(r.id),state:String(r.state),title:String(r.title),data:JSON.parse(String(r.data_json)) as Record<string,unknown>,assignee:r.assignee?String(r.assignee):null,dueDate:r.due_date?String(r.due_date):null,priority:Number(r.priority),revision:Number(r.revision),createdAt:String(r.created_at),createdBy:String(r.created_by),updatedAt:String(r.updated_at),
   closed,overdue:!!(today&&!closed&&r.due_date&&String(r.due_date)<today),unassigned:!closed&&!r.assignee};
 }
 read(itemId:string,now?:string){
  const r=this.item(itemId);if(!r||Number(r.erased))return null;
  const history=this.all('SELECT seq,at,by_actor,event,detail FROM work_history WHERE tenant_id=? AND kind=? AND item_id=? ORDER BY seq',this.tenant,this.config.kind,itemId).map(h=>({seq:Number(h.seq),at:String(h.at),by:String(h.by_actor),event:String(h.event),detail:h.detail===null?null:String(h.detail)}));
  return {...this.present(r,now?iso(now).slice(0,10):undefined),history};
 }
 /** Open items first by priority and due date; unassigned and overdue stay visible until closed. */
 list(filter:{state?:string;assignee?:string;open?:boolean;limit?:number}={},now?:string){
  const limit=filter.limit===undefined?100:whole(filter.limit,1,500,'invalid_request','The page size');
  if(filter.state!==undefined&&!this.config.states.includes(filter.state))bad('invalid_request','Unknown state.');
  const where=['tenant_id=?','kind=?','erased=0'],params:unknown[]=[this.tenant,this.config.kind];
  if(filter.state){where.push('state=?');params.push(filter.state);}
  if(filter.assignee){where.push('assignee=?');params.push(filter.assignee);}
  if(filter.open&&this.config.closed.length){where.push(`state NOT IN (${this.config.closed.map(()=>'?').join(',')})`);params.push(...this.config.closed);}
  const today=now?iso(now).slice(0,10):undefined;
  return this.all(`SELECT * FROM work_items WHERE ${where.join(' AND ')} ORDER BY priority DESC,coalesce(due_date,'9999-12-31'),created_at,id LIMIT ?`,...params,limit).map(r=>this.present(r,today));
 }
 counts(){
  const out:Record<string,number>={};for(const s of this.config.states)out[s]=0;
  for(const r of this.all('SELECT state,count(*) n FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 GROUP BY state',this.tenant,this.config.kind))out[String(r.state)]=Number(r.n);
  return out;
 }
 /** Items whose personal email fields match, for an access request in this business only. */
 exportFor(email:string){
  if(!isBounded(email,254))bad('invalid_request','An email address is required.');
  const target=email.trim().toLowerCase(),keys=this.config.fields.filter(f=>f.kind==='email').map(f=>f.key);
  return this.all('SELECT * FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 ORDER BY created_at,id',this.tenant,this.config.kind).map(r=>this.present(r)).filter(i=>keys.some(k=>String(i.data[k]??'').toLowerCase()===target)).map(i=>({...i,history:this.read(i.id)!.history}));
 }
 /** Erasure clears the title, all data and note text; the state history skeleton stays for audit. */
 erase(itemId:string,by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   const r=this.item(itemId);if(!r)bad('not_found','Item not found.');if(Number(r!.erased))return {erased:false};
   this.run("UPDATE work_items SET title='[erased]',data_json='{}',assignee=NULL,erased=1,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?",at,who,this.tenant,this.config.kind,itemId);
   this.run("UPDATE work_history SET detail=NULL WHERE tenant_id=? AND kind=? AND item_id=? AND event='note'",this.tenant,this.config.kind,itemId);
   this.history(itemId,who,at,'erased');return {erased:true};
  });
 }
}
/** Standard admin commands and queries for a queue-backed module. */
export function queueApi(extra:{publicTitle?:(data:Record<string,unknown>)=>string}={}){
 const s=(ctx:{store:QueueStore})=>ctx.store;
 return {
  queries:{
   list:{run:(ctx:{store:QueueStore;now:string},p:URLSearchParams)=>({items:s(ctx).list({state:p.get('state')||undefined,assignee:p.get('assignee')||undefined,open:p.get('open')==='1'},ctx.now),counts:s(ctx).counts()})},
   item:{run:(ctx:{store:QueueStore;now:string},p:URLSearchParams)=>{const i=s(ctx).read(String(p.get('id')||''),ctx.now);return i?{item:i}:bad('not_found','Item not found.');}},
   export:{owner:true,run:(ctx:{store:QueueStore},p:URLSearchParams)=>({items:s(ctx).exportFor(String(p.get('email')||''))})},
  },
  commands:{
   create:{fields:['title','data','assignee','dueDate','priority','requestKey'],run:(ctx:{store:QueueStore;actor:string;now:string},b:Record<string,unknown>)=>s(ctx).create(b as QueueItemInput,ctx.actor,ctx.now,b.requestKey as string|undefined)},
   update:{fields:['id','title','data','assignee','dueDate','priority','revision'],run:(ctx:{store:QueueStore;actor:string;now:string},b:Record<string,unknown>)=>s(ctx).update(String(b.id),b as QueueItemInput,b.revision as number,ctx.actor,ctx.now)},
   move:{fields:['id','state','revision'],run:(ctx:{store:QueueStore;actor:string;now:string;owner:boolean},b:Record<string,unknown>)=>s(ctx).move(String(b.id),String(b.state),b.revision as number,ctx.actor,ctx.now,ctx.owner)},
   assign:{fields:['id','assignee','revision'],run:(ctx:{store:QueueStore;actor:string;now:string},b:Record<string,unknown>)=>s(ctx).assign(String(b.id),(b.assignee as string)||null,b.revision as number,ctx.actor,ctx.now)},
   note:{fields:['id','body'],run:(ctx:{store:QueueStore;actor:string;now:string},b:Record<string,unknown>)=>s(ctx).note(String(b.id),String(b.body),ctx.actor,ctx.now)},
   erase:{owner:true,fields:['id'],run:(ctx:{store:QueueStore;actor:string;now:string},b:Record<string,unknown>)=>s(ctx).erase(String(b.id),ctx.actor,ctx.now)},
  },
  publicCommands:{
   submit:{fields:['data','requestKey'],run:(ctx:{store:QueueStore;now:string},b:Record<string,unknown>)=>{const data=(b.data??{}) as Record<string,unknown>;return s(ctx).createPublic(extra.publicTitle?extra.publicTitle(data):'Public request',data,String(b.requestKey),ctx.now);}},
  },
 };
}

type Labels={title:string;intro:string;itemLabel?:string;publicForm?:{title:string;intro:string;submit:string;done:string};publicTitle?:(data:Record<string,unknown>)=>string;extraQueries?:ModuleApi<QueueStore>['queries'];extraCommands?:ModuleApi<QueueStore>['commands']};
const uiKind=(f:QueueField):UiField['kind']=>f.kind==='phone'||f.kind==='url'?'text':f.kind==='textarea'?'textarea':f.kind;
/** A complete admin (and optional public) module for one queue configuration: list, item, move, assign, note, export, erase. */
export function queueModule<S extends QueueStore>(module:string,permission:string,config:QueueConfig,store:()=>S,labels:Labels):ModuleApi<S>{
 const base=queueApi({publicTitle:labels.publicTitle});
 const dataFields:UiField[]=config.fields.map(f=>({name:'data.'+f.key,label:f.label??f.key,kind:uiKind(f),...(f.options?{options:f.options}:{}),...(f.required?{required:true}:{}),...(f.hint?{hint:f.hint}:{})}));
 const columns=[{key:'title',label:labels.itemLabel??'Item'},{key:'state',label:'State'},...config.fields.filter(f=>f.column).map(f=>({key:'data.'+f.key,label:f.label??f.key,...(f.kind==='money'?{money:'data.currency'}:{})})),{key:'assignee',label:'Assignee'},{key:'dueDate',label:'Due'},{key:'overdue',label:'Overdue'},{key:'unassigned',label:'Unassigned'}];
 const api:ModuleApi<S>={module,permission,
  queries:{...base.queries,...(labels.extraQueries??{})} as ModuleApi<S>['queries'],
  commands:{...base.commands,...(labels.extraCommands??{})} as ModuleApi<S>['commands'],
  ui:{title:labels.title,intro:labels.intro,
   views:[{query:'list',title:labels.title,params:[{name:'state',label:'State',kind:'select',options:config.states},{name:'open',label:'Open only',kind:'checkbox'},{name:'assignee',label:'Assignee',kind:'text'}],columns,
    rowActions:[{command:'move',label:'Move',fields:[{name:'state',label:'New state',kind:'select',options:config.states,required:true}],map:{id:'id',revision:'revision'}},
     {command:'assign',label:'Assign',fields:[{name:'assignee',label:'Assignee (blank to clear)',kind:'text'}],map:{id:'id',revision:'revision'}},
     {command:'note',label:'Note',fields:[{name:'body',label:'Note',kind:'textarea',required:true}],map:{id:'id'}},
     {command:'erase',label:'Erase',owner:true,confirm:'Erase this item’s details? History stays without its content.',map:{id:'id'}}]}],
   forms:[{command:'create',title:'New '+(labels.itemLabel??'item').toLowerCase(),fields:[{name:'title',label:labels.itemLabel??'Title',kind:'text',required:true},...dataFields,{name:'assignee',label:'Assignee',kind:'text'},{name:'dueDate',label:'Due date',kind:'date'},{name:'priority',label:'Priority 0–3',kind:'number'},{name:'requestKey',label:'',kind:'key'}],submit:'Create',done:'Created'}]},
 };
 if(config.publicCreate&&labels.publicForm){
  api.publicCommands=base.publicCommands as ModuleApi<S>['publicCommands'];api.publicLimit=20;
  api.publicUi={title:labels.publicForm.title,intro:labels.publicForm.intro,views:[],forms:[{command:'submit',title:labels.publicForm.title,fields:[...config.fields.filter(f=>f.publicInput).map(f=>({name:'data.'+f.key,label:f.label??f.key,kind:uiKind(f),...(f.options?{options:f.options}:{}),...(f.required?{required:true}:{})})),{name:'requestKey',label:'',kind:'key'}],submit:labels.publicForm.submit,done:labels.publicForm.done}]};
 }
 return api;
}
