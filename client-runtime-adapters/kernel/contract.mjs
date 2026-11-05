// The language-neutral contract of a module pack, taken from its Node API: permission, command field allow-lists, owner
// gating, public routes and UI schema, plus a queue configuration when the store is queue-backed. The PHP client reads it
// as contract.json, so both runtimes apply one declaration instead of two hand-kept copies.
export function moduleContract(api,storeModule={}){
 const pick=o=>Object.fromEntries(Object.entries(o??{}).map(([k,v])=>[k,{owner:!!v.owner,...(v.fields?{fields:v.fields}:{})}]));
 const workflows=Object.values(storeModule).filter(v=>v&&typeof v==='object'&&v.mode==='manual-evidence-workflow'&&Array.isArray(v.actions));
 if(workflows.length>1)throw Error(api.module+' exports more than one workflow contract');
 const records=Object.values(storeModule).filter(v=>v&&typeof v==='object'&&v.kind==='workflow-records');
 const queues=Object.values(storeModule).filter(v=>v&&typeof v==='object'&&typeof v.kind==='string'&&Array.isArray(v.states)&&v.transitions);
 if(queues.length>1)throw Error(api.module+' exports more than one queue configuration');
 return {module:api.module,permission:api.permission,queries:pick(api.queries),commands:pick(api.commands),publicQueries:pick(api.publicQueries),publicCommands:pick(api.publicCommands),publicLimit:api.publicLimit??30,ui:api.ui??null,publicUi:api.publicUi??null,...(queues[0]?{queue:queues[0]}:{}),...(workflows[0]?{workflow:workflows[0]}:{}),...(records[0]?{records:records[0]}:{})};
}
