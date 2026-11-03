import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {WebChatStore,escalationConfig} from './store.ts';

export const store=()=>moduleStore('web-chat',(db,tenant)=>new WebChatStore(db,tenant));
type B=Record<string,unknown>;
const base=queueModule('web-chat','customers',escalationConfig,store,{title:'Chat follow-ups',itemLabel:'Follow-up',intro:''});
export const api:ModuleApi<WebChatStore>={...base,publicLimit:60,
 queries:{...base.queries,entries:{run:({store})=>({entries:store.entries()})},gaps:{run:({store})=>({questions:store.gaps(),stats:store.stats()})}},
 commands:{...base.commands,
  'save-settings':{owner:true,fields:['settings'],run:({store},b:B)=>store.saveSettings(b.settings)},
  'save-entry':{owner:true,fields:['id','entry','revision'],run:({store,now},b:B)=>store.saveEntry(String(b.id),b.entry,b.revision as number,now)},
  prune:{owner:true,fields:[],run:({store,now})=>store.prune(now)}},
 publicQueries:{intro:{run:({store})=>{const s=store.settings();if(!s.enabled)return {enabled:false};return {enabled:true,greeting:s.greeting,disclosure:s.disclosure};}}},
 publicCommands:{
  ask:{fields:['question','language'],run:({store,now},b:B)=>store.ask(String(b.question),b.language as string|undefined,now)},
  escalate:{fields:['question','name','email','key'],run:({store,now},b:B)=>store.escalate(b as never,now)}},
 publicUi:{title:'Ask us',intro:'Answers come only from information the business has approved. If there is no answer, leave your email and a person will reply.',views:[],
  forms:[{command:'ask',title:'Your question',fields:[{name:'question',label:'Question',kind:'textarea',required:true}],submit:'Ask',done:'Answered'},
   {command:'escalate',title:'Ask a person',fields:[{name:'question',label:'Question',kind:'textarea',required:true},{name:'name',label:'Name',kind:'text'},{name:'email',label:'Email',kind:'email',required:true},{name:'key',label:'',kind:'key'}],submit:'Send',done:'Sent to the team'}]},
 ui:{title:'Web chat',intro:'The chat answers only with approved entries and shows which entry it used. Unclear questions are logged as gaps so you can write new answers; people who need more leave a follow-up request. Question text is removed after the retention period.',
  views:[base.ui!.views[0],{query:'entries',title:'Approved answers',columns:[{key:'id',label:'ID'},{key:'question',label:'Question'},{key:'keywords',label:'Keywords'},{key:'language',label:'Lang'},{key:'published',label:'Published'}]},
   {query:'gaps',title:'Unanswered questions',columns:[{key:'at',label:'When'},{key:'question',label:'Question'}]}],
  forms:[{command:'save-entry',owner:true,title:'Approved answer (owner)',fields:[{name:'id',label:'Entry ID',kind:'text',required:true},{name:'entry.question',label:'Typical question',kind:'text',required:true},{name:'entry.answer',label:'Approved answer',kind:'textarea',required:true},{name:'entry.keywords',label:'Keywords',kind:'list',hint:'parking, car, park'},{name:'entry.language',label:'Language',kind:'text',required:true,hint:'en'},{name:'entry.published',label:'Published',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'save-settings',owner:true,title:'Chat settings (owner)',fields:[{name:'settings.greeting',label:'Greeting',kind:'text',required:true},{name:'settings.disclosure',label:'Disclosure',kind:'text',required:true,hint:'Answers come from information approved by the business.'},{name:'settings.noAnswer',label:'No-answer message',kind:'text',required:true},{name:'settings.retentionDays',label:'Keep questions (days)',kind:'number',required:true},{name:'settings.enabled',label:'Chat on',kind:'checkbox'}]},
   {command:'prune',owner:true,title:'Remove old question text (owner)',fields:[],submit:'Prune now'}]},
};
