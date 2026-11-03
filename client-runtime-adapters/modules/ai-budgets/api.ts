import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {AiBudgetsStore} from './store.ts';

export const store=()=>moduleStore('ai-budgets',(db,tenant)=>new AiBudgetsStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<AiBudgetsStore>={
 module:'ai-budgets',permission:'settings',
 queries:{status:{run:({store,now})=>({budgets:store.status(now)})},history:{run:({store},p)=>store.history(String(p.get('scope')||''))}},
 commands:{
  'set-budget':{owner:true,fields:['scope','budget','revision'],run:({store},b:B)=>store.setBudget(String(b.scope),b.budget as never,b.revision as number)},
  override:{owner:true,fields:['scope','extraMinor','reason'],run:({store,actor,now},b:B)=>store.override(String(b.scope),b.extraMinor as number,String(b.reason),actor,now)},
 },
 ui:{title:'Spending budgets',intro:'Every costly feature (AI answers, messages) must reserve against a monthly budget before it runs. With no budget, the feature stays off. Parallel requests cannot exceed the limit; extra allowance needs an owner reason and is kept on record.',
  views:[{query:'status',title:'This month',columns:[{key:'scope',label:'Feature'},{key:'usedMinor',label:'Used',money:'currency'},{key:'allowanceMinor',label:'Allowance',money:'currency'},{key:'remainingMinor',label:'Left',money:'currency'},{key:'alert',label:'Alert'},{key:'paused',label:'Paused'}],
   rowActions:[{command:'override',label:'Extra allowance',owner:true,fields:[{name:'extraMinor',label:'Extra amount',kind:'money',required:true},{name:'reason',label:'Reason',kind:'text',required:true}],map:{scope:'scope'}}]},
   {query:'history',title:'History',params:[{name:'scope',label:'Feature',kind:'text',required:true,hint:'web-chat:ai'}],columns:[{key:'at',label:'When'},{key:'reference',label:'For'},{key:'reservedMinor',label:'Reserved'},{key:'actualMinor',label:'Actual'},{key:'state',label:'State'}]}],
  forms:[{command:'set-budget',owner:true,title:'Set a budget (owner)',fields:[{name:'scope',label:'Feature scope',kind:'text',required:true,hint:'web-chat:ai'},{name:'budget.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'budget.monthlyLimitMinor',label:'Monthly limit',kind:'money',required:true},{name:'budget.alertBasisPoints',label:'Alert at (basis points, 8000 = 80%)',kind:'number',required:true},{name:'budget.paused',label:'Paused',kind:'checkbox'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}]}]},
};
