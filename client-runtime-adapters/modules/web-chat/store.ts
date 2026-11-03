/** Web chat grounded in owner-approved answers: a question is matched to published FAQ entries and the approved text is returned with its source.
 * Without a clear match the chat says so and offers a human follow-up. No AI provider is used, so nothing is invented. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,optionalText,id as validId,iso,isEmail,whole,plain,onlyKeys,newId,type Row} from '../../kernel/node/kernel.ts';

const stop=new Set('a an and are can do does for from have how i in is it me my of on or the to we what when where which who why will with you your ar kada kaip kur kas yra ir ar man jūs jus mano su be į i'.split(' '));
export const words=(s:string)=>s.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1&&!stop.has(w)).map(w=>w.length>5?w.slice(0,Math.max(5,w.length-2)):w);
export const escalationConfig:QueueConfig={kind:'chat-escalation',initial:'new',states:['new','answered','closed'],transitions:{new:['answered','closed'],answered:['closed','new'],closed:[]},closed:['closed'],publicCreate:true,
 fields:[{key:'question',label:'Question',kind:'textarea',required:true,max:2000,personal:true,publicInput:true},{key:'name',label:'Name',kind:'text',max:120,personal:true,publicInput:true},{key:'email',label:'Email',kind:'email',required:true,personal:true,publicInput:true},{key:'reply',label:'Reply sent',kind:'textarea',max:4000}]};

export class WebChatStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,escalationConfig);}
 migrate(){
  super.migrate();
  this.db.exec(`CREATE TABLE IF NOT EXISTS chat_entries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, keywords TEXT NOT NULL, language TEXT NOT NULL, published INTEGER NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS chat_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS chat_questions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, question TEXT, matched TEXT, score INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
 }
 saveSettings(input:unknown){
  const s=onlyKeys(plain(input,'invalid_settings'),['greeting','disclosure','noAnswer','enabled','retentionDays'],'invalid_settings');if(typeof s.enabled!=='boolean')bad('invalid_settings','Enabled must be true or false.');
  const v={greeting:text(s.greeting,300,'invalid_settings','Greeting'),disclosure:text(s.disclosure,500,'invalid_settings','A disclosure that answers come from approved information'),noAnswer:text(s.noAnswer,300,'invalid_settings','The no-answer message'),enabled:s.enabled,retentionDays:whole(s.retentionDays,1,365,'invalid_settings','Retention')};
  this.run('INSERT INTO chat_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',this.tenant,JSON.stringify(v));return v;
 }
 settings(){const r=this.get('SELECT settings_json FROM chat_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','Chat is not configured.');return JSON.parse(String(r!.settings_json)) as {greeting:string;disclosure:string;noAnswer:string;enabled:boolean;retentionDays:number};}
 saveEntry(entryId:string,input:unknown,expectedRevision:number,now:string){
  validId(entryId);const e=onlyKeys(plain(input,'invalid_entry'),['question','answer','keywords','language','published'],'invalid_entry');if(typeof e.published!=='boolean')bad('invalid_entry','Published must be true or false.');
  const v={question:text(e.question,300,'invalid_entry','Question'),answer:text(e.answer,2000,'invalid_entry','Approved answer'),keywords:(Array.isArray(e.keywords)?e.keywords:[]).map(k=>text(k,60,'invalid_entry','Keyword')).slice(0,30),language:text(e.language,10,'invalid_entry','Language')};
  return this.tx(()=>{const old=this.get('SELECT revision FROM chat_entries WHERE tenant_id=? AND id=?',this.tenant,entryId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The entry changed; reload.');
   if(old)this.run('UPDATE chat_entries SET question=?,answer=?,keywords=?,language=?,published=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',v.question,v.answer,JSON.stringify(v.keywords),v.language,e.published?1:0,iso(now),this.tenant,entryId);
   else this.run('INSERT INTO chat_entries(tenant_id,id,question,answer,keywords,language,published,revision,updated_at) VALUES(?,?,?,?,?,?,?,1,?)',this.tenant,entryId,v.question,v.answer,JSON.stringify(v.keywords),v.language,e.published?1:0,iso(now));
   return {id:entryId,revision:expectedRevision+1};});
 }
 entries(){return this.all('SELECT * FROM chat_entries WHERE tenant_id=? ORDER BY id',this.tenant).map(r=>({id:String(r.id),question:String(r.question),answer:String(r.answer),keywords:JSON.parse(String(r.keywords)) as string[],language:String(r.language),published:!!Number(r.published),revision:Number(r.revision)}));}
 /** Match a question to the best published entry; answer only when the match is clear and ahead of the runner-up. */
 ask(question:string,language:string|undefined,now:string){
  const s=this.settings();if(!s.enabled)bad('unavailable','Chat is not available.');const q=text(question,500,'invalid_question','A question'),at=iso(now),qw=new Set(words(q));
  const scored=this.entries().filter(e=>e.published&&(!language||e.language===language)).map(e=>{const kw=new Set(e.keywords.flatMap(words)),ew=new Set(words(e.question));let score=0;for(const w of qw){if(kw.has(w))score+=3;else if(ew.has(w))score+=2;}return {e,score};}).sort((a,b)=>b.score-a.score);
  const best=scored[0],second=scored[1]?.score??0,clear=!!best&&best.score>=3&&best.score>=second+2;
  this.run('INSERT INTO chat_questions(tenant_id,id,question,matched,score,at) VALUES(?,?,?,?,?,?)',this.tenant,newId(),q,clear?best.e.id:null,best?.score??0,at);
  return clear?{answered:true,answer:best.e.answer,source:{id:best.e.id,question:best.e.question},disclosure:s.disclosure}:{answered:false,answer:s.noAnswer,offerHuman:true,disclosure:s.disclosure};
 }
 /** Questions without a clear answer, to write new approved entries. */
 gaps(){return this.all("SELECT question,at FROM chat_questions WHERE tenant_id=? AND matched IS NULL AND question IS NOT NULL ORDER BY at DESC LIMIT 200",this.tenant).map(r=>({question:String(r.question),at:String(r.at)}));}
 /** Remove question text older than the retention period; counts stay. */
 prune(now:string){const days=this.settings().retentionDays,cut=new Date(Date.parse(iso(now))-days*86400000).toISOString();return {pruned:Number(this.run('UPDATE chat_questions SET question=NULL WHERE tenant_id=? AND at<? AND question IS NOT NULL',this.tenant,cut).changes)};}
 escalate(input:{question:string;name?:string;email:string;key:string},now:string){
  const email=text(input?.email,254,'invalid_request','Email');if(!isEmail(email))bad('invalid_request','The email is invalid.');
  return this.createPublic('Chat: '+text(input.question,2000,'invalid_request','Question').slice(0,80),{question:input.question,...(optionalText(input.name,120)?{name:input.name}:{}),email},input.key,now);
 }
 stats(){const r=this.get<{n:number;a:number}>('SELECT count(*) n,sum(matched IS NOT NULL) a FROM chat_questions WHERE tenant_id=?',this.tenant)!;return {questions:Number(r.n),answered:Number(r.a??0),unanswered:Number(r.n)-Number(r.a??0)};}
}
export type {Row};
