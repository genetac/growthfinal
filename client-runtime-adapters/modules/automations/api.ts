import {safeFetch} from '../../kernel/node/transport.ts';
import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {moduleFailure,readRawBody,type ModuleApi} from '../../kernel/node/http.ts';
import {AutomationsStore,taskConfig,type Fetch} from './store.ts';

export const store=()=>moduleStore('automations',(db,tenant)=>new AutomationsStore(db,tenant));
type B=Record<string,unknown>;
let transport:Fetch=safeFetch;
/** Tests replace the outbound transport; production uses the kernel transport. */
export function setAutomationTransport(next:Fetch){transport=next;}
/** Signed inbound events: POST /api/automations/webhook?rule=<id> with X-Growth-Signature over the raw body. */
export async function webhook(req:Request,s:AutomationsStore,_env:unknown,nowMs=Date.now()):Promise<Response>{
 const raw=await readRawBody(req,65536);if(raw===null)return Response.json({error:'Too large.'},{status:413});
 try{return Response.json(s.inbound(String(new URL(req.url).searchParams.get('rule')||''),raw,req.headers.get('x-growth-signature'),req.headers.get('x-growth-hop'),new Date(nowMs).toISOString()),{headers:{'Cache-Control':'no-store'}});}
 catch(e){return moduleFailure(e);}
}
const base=queueModule('automations','settings',taskConfig,store,{title:'Automation tasks',itemLabel:'Task',intro:''});
export const api:ModuleApi<AutomationsStore>={...base,
 queries:{...base.queries,rules:{run:({store})=>({rules:store.rules()})},runs:{run:({store},p)=>({runs:store.runs(p.get('rule')||undefined)})},deliveries:{run:({store})=>({deliveries:store.deliveries()})}},
 commands:{...base.commands,
  'set-hosts':{owner:true,fields:['hosts'],run:({store},b:B)=>store.setHosts(b.hosts)},
  'save-rule':{owner:true,fields:['id','rule','revision'],run:({store},b:B)=>store.saveRule(String(b.id),b.rule,b.revision as number)},
  enable:{owner:true,fields:['id','enabled'],run:({store},b:B)=>store.enable(String(b.id),b.enabled as boolean)},
  'run-due':{fields:[],run:({store,now})=>store.runDue(now)},
  dispatch:{fields:[],run:({store,now})=>store.dispatch(transport,now)},
  'resolve-delivery':{owner:true,fields:['id','outcome'],run:({store},b:B)=>store.resolveDelivery(String(b.id),b.outcome as 'sent')}},
 ui:{title:'Automations',intro:'Each rule has one trigger (a schedule or a signed webhook), optional conditions and up to five actions: a staff task or a signed webhook to a host you approved. Saving a rule disables it until you enable it again. Every event runs once, chains stop after three hops, each rule has an hourly cap, and a webhook with an unknown result is marked uncertain for you to check.',
  views:[{query:'rules',title:'Rules',columns:[{key:'id',label:'ID'},{key:'name',label:'Name'},{key:'trigger.type',label:'Trigger'},{key:'enabled',label:'Enabled'},{key:'maxPerHour',label:'Per hour'}],rowActions:[{command:'enable',label:'Enable / disable',owner:true,fields:[{name:'enabled',label:'Enabled',kind:'checkbox'}],map:{id:'id'}}]},
   {query:'runs',title:'Runs',columns:[{key:'at',label:'When'},{key:'rule',label:'Rule'},{key:'outcome',label:'Outcome'},{key:'detail',label:'Detail'},{key:'hop',label:'Hop'}]},
   {query:'deliveries',title:'Webhook deliveries',columns:[{key:'at',label:'When'},{key:'rule',label:'Rule'},{key:'url',label:'To'},{key:'state',label:'State'},{key:'attempts',label:'Tries'},{key:'lastStatus',label:'HTTP'}],rowActions:[{command:'resolve-delivery',label:'Resolve',owner:true,fields:[{name:'outcome',label:'Receiving system shows',kind:'select',options:['sent','resend','failed'],required:true}],map:{id:'id'}}]},
   base.ui!.views[0]],
  forms:[{command:'save-rule',owner:true,title:'Rule (owner)',intro:'Trigger JSON: {"type":"schedule","weekdays":["mon"],"time":"08:00","zone":"Europe/Vilnius"} or {"type":"webhook"}. Actions JSON: [{"type":"task","title":"Call {{payload.name}}"}].',fields:[{name:'id',label:'Rule ID',kind:'text',required:true},{name:'rule.name',label:'Name',kind:'text',required:true},{name:'rule.trigger',label:'Trigger (JSON)',kind:'json',required:true},{name:'rule.conditions',label:'Conditions (JSON)',kind:'json',hint:'[{"path":"amount","op":"gt","value":100}]'},{name:'rule.actions',label:'Actions (JSON)',kind:'json',required:true},{name:'rule.maxPerHour',label:'Max runs per hour',kind:'number'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]},
   {command:'set-hosts',owner:true,title:'Approved webhook hosts (owner)',fields:[{name:'hosts',label:'Hosts',kind:'list',required:true,hint:'hooks.example.com'}]},
   {command:'run-due',title:'Run due schedules now',fields:[],submit:'Run'},{command:'dispatch',title:'Send queued webhooks',fields:[],submit:'Send'}]},
};
