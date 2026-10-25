import {compileSolutionScope} from './solution-catalog.ts';
type Phase={days:string;title:string;tasks:string[];gate:string;deliverable:string};
export function solutionDeliveryPhases(base:Phase[],scope:ReturnType<typeof compileSolutionScope>){
 if(!scope.length)return base;
 return base.map((row,index)=>({...row,tasks:[...row.tasks,...(index===0?[`Review proposed solution scope: ${scope.map(item=>item.title).join(', ')}.`,`Confirm subscriptions, hardware, AI/message usage, implementation and support costs separately.`]:index===1?scope.map(item=>`Scope and test ${item.title.toLowerCase()}: ${item.needs.join('; ')}.`):index===2?scope.map(item=>item.acceptance):['Review agreed service reliability, provider usage and the next approved improvement.'])],gate:row.gate+(index===2?' · Proposed integrations pass their specific acceptance checks':'')}));
}
