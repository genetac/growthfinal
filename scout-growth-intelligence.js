/* RC34 compatibility shim — RC33 legacy compiler retained for one release; RC34 engines are canonical.
 * RC33 — zero-API keyword clustering, competitor matrix and opportunity scoring. */
(() => {
  'use strict';
  const text=v=>String(v??'').replace(/\s+/g,' ').trim();
  const arr=v=>Array.isArray(v)?v:[];
  const norm=v=>text(v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const unique=v=>[...new Set(arr(v).map(norm).filter(Boolean))];
  const score=(v)=>Math.max(0,Math.min(100,Math.round(Number(v)||0)));
  const intentOf=(q='')=>{const s=norm(q); if(/\b(price|cost|quote|book|buy|hire|near me|emergency|service|services|repair|appointment)\b/i.test(s)) return 'transactional'; if(/\b(best|compare|review|reviews|top|vs|versus)\b/i.test(s)) return 'commercial'; return 'informational';};
  const clusterKey=(q='')=>{const words=norm(q).split(' ').filter(Boolean); const stop=new Set(['the','a','an','in','near','for','of','to','and','with','how','what','where','when','is','are']); return words.filter(w=>!stop.has(w)).slice(0,5).sort().join(' ');};

  function compileGrowthIntelligenceV3300(target={},job={}) {
    const base=arr(job.keywordIntelligence); const language=[...(job?.marketLanguage?.target||[]),...(job?.marketLanguage?.competitors||[])];
    const rows=[...base,...language.map(x=>({query:x?.text||'',source:'market-language',truthClass:'OBSERVED',searchVolume:'not-measured',difficulty:'not-measured',targetGapScore:100,competitorPressureScore:Math.min(100,Number(x?.count||x?.observations||1)*15)}))].filter(x=>text(x?.query||x?.text).length>=3);
    const clusters=new Map();
    for(const row of rows){
      const query=text(row.query||row.text); const key=clusterKey(query)||norm(query); if(!key) continue;
      const current=clusters.get(key)||{id:`cluster_${key.replace(/[^a-z0-9]+/gi,'_').slice(0,70)}`,topic:key,queries:[],sources:new Set(),competitorPressure:0,targetGap:0,intentCounts:{transactional:0,commercial:0,informational:0},observations:0};
      if(!current.queries.some(q=>norm(q.query)===norm(query))) current.queries.push({query,source:row.source||'canonical-keyword-intelligence',truthClass:row.truthClass||'HYPOTHESIS'});
      if(row.source) current.sources.add(text(row.source));
      const intent=text(row.intent)||intentOf(query); if(current.intentCounts[intent]!==undefined) current.intentCounts[intent]+=1;
      current.competitorPressure=Math.max(current.competitorPressure,Number(row.competitorPressureScore||0)); current.targetGap=Math.max(current.targetGap,Number(row.targetGapScore||0)); current.observations+=Number(row.evidenceCount||row.observations||1)||1;
      clusters.set(key,current);
    }
    const keywordClusters=[...clusters.values()].map(c=>{const dominant=Object.entries(c.intentCounts).sort((a,b)=>b[1]-a[1])[0]?.[0]||'informational'; const demandEvidence=Math.min(100,20+c.observations*8); const winnability=score(100-c.competitorPressure*0.65+c.targetGap*0.35); const businessValue=dominant==='transactional'?90:dominant==='commercial'?72:52; const opportunity=score(winnability*0.35+demandEvidence*0.2+businessValue*0.25+c.targetGap*0.2); return {...c,sources:[...c.sources],dominantIntent:dominant,demandEvidence,winnability,businessValue,opportunityScore:opportunity,truthClass:'CALCULATED',measurementBoundary:'Search volume/rank/CPC remain NOT_MEASURED until a provider or first-party data supplies them.'};}).sort((a,b)=>b.opportunityScore-a.opportunityScore).slice(0,80);

    const competitors=arr(job.competitors).filter(c=>c?.class!=='NOT_RELEVANT');
    const targetTerms=new Set(unique([...(job?.marketLanguage?.target||[]).map(x=>x?.text),...(job?.targetWebsiteResearch?.languageSignals||[]).map(x=>x?.text)]));
    const competitorMatrix=competitors.map(c=>{const terms=unique([...(c?.websiteAudit?.marketLanguage||[]).map(x=>x?.text),...(c?.websiteAudit?.pages||[]).flatMap(p=>[p?.title,p?.h1,...arr(p?.h2),...arr(p?.h3)])]); const overlap=terms.filter(t=>targetTerms.has(t)); const gap=terms.filter(t=>!targetTerms.has(t)).slice(0,30); return {id:c.id,name:c.name,domain:c.domain||null,class:c.class,website:c.website||null,reviewCount:c?.reviewSignals?.baseline?.count??c.reviewCount??null,rating:c?.reviewSignals?.baseline?.rating??c.rating??null,websitePages:Number(c?.websiteAudit?.pages?.length||0),termCount:terms.length,targetOverlap:overlap.length,uniqueMarketTerms:gap.length,topGapTerms:gap.slice(0,15),truthClass:'CALCULATED'};}).sort((a,b)=>(b.uniqueMarketTerms||0)-(a.uniqueMarketTerms||0));

    const opportunityQueue=[];
    for(const cluster of keywordClusters.slice(0,30)) opportunityQueue.push({id:`keyword:${cluster.id}`,type:'keyword-cluster',priority:cluster.opportunityScore>=75?'P0':cluster.opportunityScore>=60?'P1':'P2',score:cluster.opportunityScore,title:`Build coverage for “${cluster.queries[0]?.query||cluster.topic}”`,reason:`Observed across ${cluster.observations} evidence signals with ${cluster.dominantIntent} intent and a calculated target-gap opportunity.`,apiEnhancements:['Google Search Console','DataForSEO'],evidenceRefs:[],truthClass:'HYPOTHESIS'});
    for(const c of competitorMatrix.slice(0,10).filter(x=>x.uniqueMarketTerms>0)) opportunityQueue.push({id:`competitor:${c.id}`,type:'competitor-gap',priority:c.uniqueMarketTerms>=10?'P1':'P2',score:score(50+c.uniqueMarketTerms*4),title:`Close ${c.uniqueMarketTerms} observed topic gaps versus ${c.name||c.domain}`,reason:`Competitor public-site language is present where the target site has fewer observed matching terms.`,apiEnhancements:['Semrush'],evidenceRefs:[],truthClass:'HYPOTHESIS'});
    opportunityQueue.sort((a,b)=>b.score-a.score);
    return {version:'rc33-growth-intelligence-v1',keywordClusters,competitorMatrix,opportunityQueue:opportunityQueue.slice(0,60),compiledAt:Date.now(),truthClass:'CALCULATED'};
  }
  globalThis.ScoutGrowthIntelligenceV3300=Object.freeze({compileGrowthIntelligenceV3300});
})();
