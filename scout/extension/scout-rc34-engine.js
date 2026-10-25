/* RC34 — orchestration compiler. Pure compilation over stored observations; no external writes. */
(() => {
  'use strict';
  const arr=v=>Array.isArray(v)?v:[]; const text=v=>String(v??'').replace(/\s+/g,' ').trim();
  function appendEvidence(job,rows){const existing=new Map(arr(job.evidenceLog).map(x=>[String(x.id),x]));for(const r of rows)if(r?.id&&!existing.has(String(r.id)))existing.set(String(r.id),r);return {...job,evidenceLog:[...existing.values()].slice(-Number(job?.limits?.maxEvidenceLogEntries||2500))};}
  function normalizeAndAudit(target,raw,job,{source='hybrid',maxPages=25,timeoutMs=120000}={}){const obs=globalThis.ScoutSiteObservationV3400.normalizeObservation(raw||{}, {source,maxPages,timeoutMs,targetIdentity:target?.name});obs.targetIdentity=target?.name||null;obs.searchIntelligence=job.searchIntelligence||{};obs.competitors=job.competitors||[];obs.contentBriefs=job.contentBriefs||[];obs.architecture=job.architecture||{};obs.authorityModel=job.authorityModel||{};obs.keywordEngine=job.keywordEngine||{};obs.provider=job.providerState?.fields||{};obs.coverage=globalThis.ScoutSiteObservationV3400.declareCoverage(obs,globalThis.ScoutCheckRegistryV3400);const audit=globalThis.ScoutAuditEngineV3400.evaluate(globalThis.ScoutCheckRegistryV3400,obs,{runId:job.runId||'scan',job,providers:obs.provider});return {observation:obs,audit};}
  function compileAll(target,job,rawCrawl=null,{source='hybrid'}={}){
    let next={...job};
    if(rawCrawl){ const oa=normalizeAndAudit(target,rawCrawl,next,{source,maxPages:25,timeoutMs:120000}); next.siteObservation=oa.observation; }
    const evidenceByQuery=new Map(); for(const ev of arr(next.evidenceLog)){ const qid=text(ev?.queryId); if(qid){ const list=evidenceByQuery.get(qid)||[]; list.push(ev.id); evidenceByQuery.set(qid,list); } }
    const keywordRows=arr(next.keywordIntelligence).map(row=>{ const qid=text(row?.queryId); const refs=[...arr(row?.evidenceRefs),...(qid?arr(evidenceByQuery.get(qid)):[])]; return {...row,evidenceRefs:[...new Set(refs)]}; });
    next.keywordEngine=globalThis.ScoutKeywordEngineV3400.compileKeywordEngine(target,{...next,keywordIntelligence:keywordRows},next.providerState?.fields||{});
    next.competitorMap=globalThis.ScoutCompetitorMapV3400.compileCompetitorMap(target,next,next.keywordEngine);
    next.architecture=globalThis.ScoutArchitectureCompilerV3400.compileArchitecture(target,next,next.keywordEngine,next.competitorMap);
    next.authorityModel=globalThis.ScoutAuthorityModelV3400.compileAuthorityModel(target,next);
    next.contentBriefs=next.architecture.proposedPages.map(p=>({id:`brief:${p.id}`,pageSlug:p.slug,primaryCluster:p.primaryCluster,intent:next.keywordEngine.clusters.find(c=>c.clusterId===p.primaryCluster)?.dominantIntent||'transactional',requiredSections:p.requiredSections||[],questionsToAnswer:next.keywordEngine.clusters.find(c=>c.clusterId===p.primaryCluster)?.queries?.filter(q=>/[?]|\bhow\b|\bwhat\b|\bwhy\b|\bkaip\b|\bkodėl\b/i.test(q.query)).map(q=>q.query).slice(0,12)||[],termsToCoverNaturally:[next.keywordEngine.clusters.find(c=>c.clusterId===p.primaryCluster)?.headTerm].filter(Boolean),factsToConfirmWithOwner:p.requiredUniqueContent||['owner-confirmed service facts'],internalLinks:{in:p.internalLinksIn||[],out:p.internalLinksOut||[]},schema:p.schema||[],wordCountBand:'400-1000',truthClass:'HYPOTHESIS'}));
    if(next.siteObservation){ next.siteObservation.keywordEngine=next.keywordEngine; next.siteObservation.searchIntelligence=next.searchIntelligence||{}; next.siteObservation.contentBriefs=next.contentBriefs; next.siteObservation.architecture=next.architecture; next.siteObservation.authorityModel=next.authorityModel; next.siteObservation.competitors=next.competitors||[]; next.siteObservation.provider=next.providerState?.fields||{}; next.siteObservation.coverage=globalThis.ScoutSiteObservationV3400.declareCoverage(next.siteObservation,globalThis.ScoutCheckRegistryV3400); next.auditV2=globalThis.ScoutAuditEngineV3400.evaluate(globalThis.ScoutCheckRegistryV3400,next.siteObservation,{runId:next.runId||'scan',job:next,providers:next.providerState?.fields||{}}); next=appendEvidence(next,next.auditV2.evidenceRows); }
    next.opportunityQueue=globalThis.ScoutOpportunityQueueV3400.compileOpportunityQueue(target,next,globalThis.ScoutProviderCatalogV3400.catalog);
    next.program=globalThis.ScoutProgramCompilerV3400.compileProgram(target,next);
    next.implementationPackage=globalThis.ScoutImplementationCompilerV3400.compileImplementationPackage(target,next,next.auditV2,next.architecture);
    next.implementationPrompt=next.implementationPackage.text;
    return next;
  }
  function verify(baseline,current,opts={}){return globalThis.ScoutVerificationEngineV3400.compileVerification(baseline,current,opts);}
  globalThis.ScoutRc34EngineV3400=Object.freeze({appendEvidence,normalizeAndAudit,compileAll,verify});
})();
