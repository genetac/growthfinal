import {object,requiredText,text} from './project-operations-contract.ts';
/** Validate an adapter design; storing this contract never enables execution. */
export function normalizeModuleAdapterContract(value:unknown){
 const v=object(value);if(!Object.keys(v).length)return null;
 const mapping=Array.isArray(v.fields)?v.fields:[];if(!mapping.length||mapping.length>30)throw Error('Specify between one and thirty typed field mappings.');
 const fields=mapping.map(raw=>{const f=object(raw),type=String(f.type);if(!['string','number','boolean','date','datetime','record-id'].includes(type))throw Error('Use a supported field type.');return {source:requiredText(f.source,'Source field',120),target:requiredText(f.target,'Destination field',120),type,authority:requiredText(f.authority,'Field data authority',240),required:f.required===true};});
 if(new Set(fields.map(f=>f.target)).size!==fields.length)throw Error('Each destination field needs one authority mapping.');
 const maxAttempts=Number(v.maxAttempts),costLimit=Number(v.costLimit);if(!Number.isSafeInteger(maxAttempts)||maxAttempts<0||maxAttempts>8)throw Error('Use zero to eight bounded retry attempts.');if(!Number.isFinite(costLimit)||costLimit<0||costLimit>1000000)throw Error('Set an explicit finite provider cost limit.');
 if(!['EUR','USD'].includes(String(v.currency)))throw Error('Choose EUR or USD for the cost limit.');
 if(!Array.isArray(v.scopes)||!v.scopes.length||v.scopes.length>20||v.scopes.some(s=>typeof s!=='string'||!s.trim()||s.length>150))throw Error('List the exact provider permission scopes.');
 return {version:1,providerVersion:requiredText(v.providerVersion,'Provider/API version',120),scopes:v.scopes.map(s=>text(s,150)),fields,trigger:requiredText(v.trigger,'Trigger / permitted state transition',500),eventKey:requiredText(v.eventKey,'Stable event/deduplication key',300),maxAttempts,uncertainOutcome:requiredText(v.uncertainOutcome,'Uncertain outcome and reconciliation policy',700),recovery:requiredText(v.recovery,'Recovery / rollback procedure',700),costLimit,currency:String(v.currency),costWindow:requiredText(v.costWindow,'Cost window / reset rule',200),acceptanceReference:text(v.acceptanceReference,600),adapterImplemented:false,executionEnabled:false};
}
