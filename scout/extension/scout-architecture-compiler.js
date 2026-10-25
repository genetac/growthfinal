/* RC34 — conservative service×location architecture and internal-link compiler. */
(() => {
  'use strict';
  const arr=v=>Array.isArray(v)?v:[];const t=v=>String(v??'').replace(/\s+/g,' ').trim();const n=v=>t(v).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');const uniq=a=>[...new Set(a.filter(Boolean))];
  function compileArchitecture(target={},job={},keywordEngine=job.keywordEngine||{},competitorMap=job.competitorMap||{}){
    const clusters=arr(keywordEngine.clusters), targetPages=arr(job?.siteObservation?.pages||job?.targetWebsiteResearch?.pages||job?.targetWebsiteResearch?.pageCrawl), services=uniq(arr(keywordEngine.serviceTerms).concat(arr(job?.entity?.serviceTermsObserved),[job?.researchSeed?.category].filter(Boolean)).map(t));
    const locations=uniq(arr(keywordEngine.locationTerms).concat([job?.researchSeed?.city].filter(Boolean)).map(t));
    const proposedPages=[],blockedProposals=[]; const top=clusters.filter(c=>c.signals?.targetGap>=70).slice(0,12);
    for(const cl of top){const service=services.find(s=>n(cl.headTerm).includes(n(s))||n(s).includes(n(cl.headTerm)))||cl.headTerm;if(!service)continue;const slug='/'+n(service).replace(/\s+/g,'-');const existing=targetPages.find(p=>n(p.url||'').replace(/\/$/,'')===n(slug));const uniqueFacts=['actual service scope','actual response-time commitment','actual pricing basis','truthful service-area coverage','genuine proof or credentials if available'];const evidenceRefs=arr(cl.queries).flatMap(q=>arr(q.evidenceRefs)).filter(Boolean);if(!evidenceRefs.length)evidenceRefs.push(`cluster:${cl.clusterId}`);if(existing)continue;proposedPages.push({id:`page_${cl.clusterId}`,type:'service',serviceTerm:service,slug,primaryCluster:cl.clusterId,supportingClusters:clusters.filter(x=>x.clusterId!==cl.clusterId&&x.headTerm===cl.headTerm).slice(0,4).map(x=>x.clusterId),requiredSections:['what is covered','response time','pricing basis','service area','proof','CTA'],requiredUniqueContent:uniqueFacts,internalLinksIn:['/'],internalLinksOut:['/kontaktai','/kainos'].filter(s=>targetPages.some(p=>n(p.url).includes(n(s.slice(1))))),schema:['Service','BreadcrumbList'],evidenceRefs,truthClass:'HYPOTHESIS'});}
    const maxPerService=3; const byService=new Map();for(const p of proposedPages){const key=n(p.serviceTerm||p.primaryCluster);byService.set(key,(byService.get(key)||0)+1);}
    // Location proposals require an observed query/competitor precedent and genuinely served area.
    for(const service of services.slice(0,10)){
      for(const loc of locations.slice(0,10)){
        const pair=clusters.find(c=>n(c.headTerm).includes(n(service)) && arr(c.locations).some(x=>n(x.term)===n(loc)));
        const competitorPrecedent=arr(competitorMap.matrix).some(m=>m.targetGapBand!=='NONE' && arr(m.competitors).some(x=>x.coverageScore>=50) && n(m.displayName).includes(n(loc)));
        if(!pair&&!competitorPrecedent) continue;
        const slug=`/${n(service).replace(/\s+/g,'-')}-${n(loc).replace(/\s+/g,'-')}`;
        if(targetPages.some(p=>n(p.url)===n(slug))) continue;
        const uniqueFacts=['genuinely served location','actual local response/travel detail','local proof or landmarks actually served','truthful local pricing/availability basis'];
        const sufficient=Boolean(pair&&arr(pair.locations).some(x=>Number(x.evidenceCount||0)>=2)) || Boolean(competitorPrecedent);
        if(!sufficient){ blockedProposals.push({slug,reason:'insufficient-unique-content',service,location:loc,requiredUniqueContent:uniqueFacts}); continue; }
        if((byService.get(n(service))||0)>=maxPerService){ blockedProposals.push({slug,reason:'per-service-location-cap',service,location:loc}); continue; }
        proposedPages.push({id:`page_${n(service)}_${n(loc)}`,type:'service-location',serviceTerm:service,slug,primaryCluster:pair?.clusterId||null,location:loc,requiredSections:['service scope','local coverage','response/travel','proof','CTA'],requiredUniqueContent:uniqueFacts,internalLinksIn:['/'],internalLinksOut:[],schema:['Service','BreadcrumbList'],truthClass:'HYPOTHESIS'});
        byService.set(n(service),(byService.get(n(service))||0)+1);
      }
    }
    const edges=[];const hubs=proposedPages.filter(p=>p.type==='service');for(const p of hubs){edges.push({from:'/',to:p.slug,anchorText:p.slug.slice(1).replace(/-/g,' '),reason:'service hub reachable from homepage',evidenceRefs:p.evidenceRefs||[]});for(const child of proposedPages.filter(x=>x.primaryCluster===p.primaryCluster&&x.slug!==p.slug)){edges.push({from:p.slug,to:child.slug,anchorText:child.location||child.slug.slice(1).replace(/-/g,' '),reason:'hub to evidenced child',evidenceRefs:child.evidenceRefs||[]});edges.push({from:child.slug,to:p.slug,anchorText:p.slug.slice(1).replace(/-/g,' '),reason:'child back to hub',evidenceRefs:child.evidenceRefs||[]});}}
    for(const orphan of arr(job?.siteObservation?.graph?.orphanPages)){const candidate=hubs[0];if(candidate)edges.push({from:candidate.slug,to:orphan,anchorText:t(orphan.split('/').pop()).replace(/[-_]/g,' '),reason:'resolve observed orphan',evidenceRefs:[`orphan:${orphan}`]});}
    for(const p of targetPages.filter(x=>Number(x.depth||0)>=4&&(x.role==='service'||x.role==='commercial'))){const hub=hubs[0];if(hub)edges.push({from:hub.slug,to:p.url,anchorText:t(p.h1?.[0]||p.title||p.url).slice(0,80),reason:'reduce commercial crawl depth',evidenceRefs:[`depth:${p.url}`]});}
    return {version:'rc34-architecture-v1',services:services.map((term,i)=>({id:`svc_${i}`,term,evidence:[]})),locations:locations.map((term,i)=>({id:`loc_${i}`,term,served:'evidence-required',evidence:[]})),proposedPages,blockedProposals,linkEdges:uniq(edges.map(JSON.stringify)).map(JSON.parse).slice(0,150),guardrails:{maxLocationPagesPerService:maxPerService,noMassTemplating:true,requiresUniqueContent:true},compiledAt:Date.now(),truthClass:'HYPOTHESIS'};
  }
  globalThis.ScoutArchitectureCompilerV3400=Object.freeze({compileArchitecture});
})();
