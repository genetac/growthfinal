/* RC34 — pure registry evaluator with requirement gating, evidence refs and confidence-weighted scores. */
(() => {
  'use strict';
  const arr=v=>Array.isArray(v)?v:[]; const text=v=>String(v??'').replace(/\s+/g,' ').trim(); const clamp=(n,a=0,b=100)=>Math.max(a,Math.min(b,Number(n)||0));
  const path=(o,p)=>String(p).split('.').reduce((v,k)=>v==null?undefined:v[k],o); const has=(o,p)=>path(o,p)!==undefined;
  const weightOf=(c)=>Number(c.weight)||({low:1,medium:2,high:3,critical:5}[c.severityWhenFailed]||1);
  const priority=(s)=>s==='critical'?'P0':s==='high'?'P1':s==='medium'?'P2':'P3';
  function evidenceRef(runId,check,field){return `ev_rc34_${text(runId||'scan')}_${text(check.id).replace(/[^A-Za-z0-9_-]/g,'_')}_${text(field).replace(/[^A-Za-z0-9_-]/g,'_')}`;}
  function evaluate(registry,observation,{runId='scan',job={},providers={}}={}){
    const checks=arr(registry?.checks), predicates=registry?.predicates||{}, findings=[], states=[]; const evidenceRows=[];
    const covered=[];
    for(const check of checks){
      const missing=arr(check.requires).filter(f=>!has(observation,f)); const anyGroups=arr(check.requiresAny); const missingAny=anyGroups.length && !anyGroups.some(f=>has(observation,f));
      if(missing.length || missingAny){ states.push({id:check.id,category:check.category,domain:check.domain,state:'NOT_MEASURED',severity:check.severityWhenFailed,title:check.title,reason:`Required field(s) not collected: ${missing.join(', ')}${missingAny?` · any-of: ${anyGroups.join(', ')}`:''}`,provider:check.provider||null,truthClass:'NOT_MEASURED'}); continue; }
      let ok=false; try{ const values=check.requires.map(f=>path(observation,f)); const providerAware=check.provider?Boolean(path(providers,check.provider)||path(observation,`provider.${check.provider}`)):false; ok=Boolean(predicates[check.detect]?.(observation,values.length===1?values[0]:values,providerAware)); }catch(error){ states.push({id:check.id,category:check.category,domain:check.domain,state:'NOT_MEASURED',severity:check.severityWhenFailed,title:check.title,reason:`Predicate unavailable: ${String(error?.message||error)}`,truthClass:'NOT_MEASURED'}); continue; }
      if(ok){ states.push({id:check.id,category:check.category,domain:check.domain,state:'PASS',severity:check.severityWhenFailed,title:check.title,truthClass:'CALCULATED'}); }
      else {
        const refs=arr(check.evidenceFields).length?arr(check.evidenceFields).map(f=>evidenceRef(runId,check,f)):[evidenceRef(runId,check,check.requires[0])];
        const finding={id:check.id,runId,category:check.category,domain:check.domain,state:'FAIL',severity:check.severityWhenFailed,title:check.title,detail:check.failDetail,action:check.action,evidenceRefs:refs,affectedUrls:collectAffectedUrls(check,observation),affectedCount:collectAffectedUrls(check,observation).length||1,truthClass:check.truthClassOnFail||'CALCULATED',priority:priority(check.severityWhenFailed),effort:check.severityWhenFailed==='critical'?'M':check.severityWhenFailed==='high'?'S':'XS',impactHypothesis:check.action,verification:{verifiable:check.verifiable!==false,method:'recrawl-field',expected:check.verifyDetect},reference:check.reference||null};
        findings.push(finding); states.push(finding); refs.forEach(ref=>evidenceRows.push({id:ref,kind:'rc34-audit-observation',runId,checkId:check.id,capturedAt:observation.capturedAt,evidenceSource:observation.source,truthClass:'CALCULATED',fields:check.evidenceFields.map(f=>({field:f,value:path(observation,f)}))}));
      }
    }
    const domains=['technical','content','local','search','authority']; const domainScores={};
    for(const d of domains){const rows=states.filter(s=>s.domain===d);const measured=rows.filter(s=>s.state==='PASS'||s.state==='FAIL');const nm=rows.filter(s=>s.state==='NOT_MEASURED');const denom=measured.reduce((n,s)=>n+weightOf(checks.find(c=>c.id===s.id)||{}),0);const pass=measured.filter(s=>s.state==='PASS').reduce((n,s)=>n+weightOf(checks.find(c=>c.id===s.id)||{}),0);const score=denom?Number((100*pass/denom).toFixed(1)):null;const confidence=rows.length?Number((measured.length/rows.length).toFixed(2)):0;domainScores[d]={score,confidence,headline:score!=null&&confidence>=0.6};}
    const weights={technical:0.25,content:0.25,local:0.2,search:0.2,authority:0.1}; const measuredDomains=domains.filter(d=>domainScores[d].score!=null); const denom=measuredDomains.reduce((n,d)=>n+weights[d],0); const composite=denom?Number(measuredDomains.reduce((n,d)=>n+weights[d]*domainScores[d].confidence*domainScores[d].score,0)/denom,1):null;
    return {version:'rc34-audit-v1',runId,capturedAt:observation.capturedAt,findings,states,domainScores,composite,coverage:observation.coverage, evidenceRows,summary:{totalChecks:checks.length,pass:states.filter(s=>s.state==='PASS').length,fail:findings.length,notMeasured:states.filter(s=>s.state==='NOT_MEASURED').length,highPriority:findings.filter(f=>['critical','high'].includes(f.severity)).length},truthClass:'CALCULATED'};
  }
  function collectAffectedUrls(check,o){
    const pages=arr(o.pages); if(/broken|canonical|title|meta|H1|Heading|image|Commercial|Mobile|CTA|Contact|Form|schema|language|contrast|focus|response/i.test(check.title)) return pages.filter(p=>p.indexable!==false).map(p=>p.url).filter(Boolean).slice(0,100);
    if(check.id==='CRAWL-30'||check.id==='CRAWL-31') return [o.site?.notFound?.probeUrl].filter(Boolean); return [];
  }
  function compileEvidenceRowsForJob(audit){return arr(audit?.evidenceRows);}
  globalThis.ScoutAuditEngineV3400=Object.freeze({evaluate,compileEvidenceRowsForJob});
})();
