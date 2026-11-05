/** Small read-only decision table: a rule can propose review, never execute an action. */
import {integer} from './calculations.mjs';
export function evaluateRule(rule,observation,nowMs=Date.now()){
 if(!rule||typeof rule!=='object'||Array.isArray(rule)||!['gt','gte','eq','lt','lte'].includes(rule.operator)||typeof rule.id!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(rule.id)||typeof rule.unit!=='string'||!rule.unit.trim())throw new Error('invalid rule');
 const threshold=integer(rule.threshold,'threshold');if(!Number.isSafeInteger(nowMs)||nowMs<0)throw new Error('invalid evaluation time');
 if(!observation||observation.quality!=='fresh'||!Number.isSafeInteger(observation.freshUntilMs)||observation.freshUntilMs<nowMs)return {ruleId:rule.id,status:'unknown',reason:'missing, unknown or stale observation',action:'none'};
 if(observation.unit!==rule.unit)return {ruleId:rule.id,status:'unknown',reason:'unit mismatch',action:'none'};
 const value=integer(observation.value,'observation value');const fired={gt:value>threshold,gte:value>=threshold,eq:value===threshold,lt:value<threshold,lte:value<=threshold}[rule.operator];
 return {ruleId:rule.id,status:fired?'triggered':'not-triggered',action:fired?'propose-review':'none',observedValue:String(value),unit:rule.unit};
}
