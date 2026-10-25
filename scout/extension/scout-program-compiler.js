/* RC34 — capacity-aware 90-day program compiler. */
(() => {
  'use strict';
  const arr=v=>Array.isArray(v)?v:[];const clamp=x=>Math.max(0,Math.min(100,Number(x)||0));
  function compileProgram(target={},job={},capacity={}){const weekly=Number(capacity.contentItemsPerWeek||2),auth=Number(capacity.authorityItemsPerWeek||1);const q=arr(job?.opportunityQueue?.items);const findings=arr(job?.auditV2?.findings);const pages=arr(job?.architecture?.proposedPages).filter(p=>p.truthClass==='HYPOTHESIS');const weeks=Array.from({length:12},(_,i)=>({week:i+1,theme:i===0?'Technical foundation':i===1?'Service architecture':i===2?'Commercial keyword pages':i===3?'Local optimisation':i<=7?'Content + authority': 'Competitive expansion',items:[],measurementCheckpoint:{week:i+1,fields:['findingMovement','domainScores','keywordCoverage'],truthClass:'NOT_MEASURED'}}));
    const queue=[...q];const chosen=new Set();const push=(week,item,owner='operator')=>{if(!item||chosen.has(item.id))return false;weeks[week-1].items.push({opportunityId:item.id,findingIds:item.type==='technical-fix'?[item.id.replace(/^tech:/,'')]:[],effort:item.effort||'M',dependsOn:item.dependsOn||[],owner,acceptanceCriteria:item.type==='technical-fix'?`Finding ${item.id.replace(/^tech:/,'')} passes on re-crawl`:item.title,verificationExpectation:{method:'recrawl-field',findingId:item.id}});chosen.add(item.id);return true;};
    const tech=queue.filter(x=>x.type==='technical-fix').sort((a,b)=>b.score-a.score);for(const x of tech.slice(0,8)){const f=findings.find(y=>y.id===x.id.replace(/^tech:/,''));push(1,{...x,effort:f?.effort||'M'});}
    const pageIds=new Set();for(const p of pages.sort((a,b)=>Number(b.opportunityScore||0)-Number(a.opportunityScore||0).slice?.(0,3)||0)){if(pageIds.size>=3)break;const cl=q.find(x=>x.id===`kw:${p.primaryCluster}`);if(cl)push(2,cl);pageIds.add(p.id);}
    const content=queue.filter(x=>x.type==='keyword-cluster'||x.type==='content-gap').sort((a,b)=>b.score-a.score);for(let i=0;i<content.length&&i<weekly*8;i++)push(3+(i%6),content[i]);
    const authItems=queue.filter(x=>x.type==='authority').sort((a,b)=>b.score-a.score);for(let i=0;i<Math.min(authItems.length,auth*6);i++)push(6+(i%7),authItems[i]);
    for(const w of weeks)w.items=w.items.slice(0,1+weekly+auth);const deferred=queue.filter(x=>!chosen.has(x.id)).map(x=>({opportunityId:x.id,reason:'weekly capacity/dependency budget exceeded'}));const contentCalendar=weeks.flatMap(w=>w.items.filter(i=>String(i.opportunityId).startsWith('kw:')).map(i=>({week:w.week,opportunityId:i.opportunityId,briefId:`brief:${i.opportunityId}`,truthClass:'HYPOTHESIS'})));
    return {version:'rc34-program-v1',weeks,deferred,contentCalendar,capacity:{contentItemsPerWeek:weekly,authorityItemsPerWeek:auth},compiledAt:Date.now(),truthClass:'HYPOTHESIS'};
  }
  globalThis.ScoutProgramCompilerV3400=Object.freeze({compileProgram});
})();
