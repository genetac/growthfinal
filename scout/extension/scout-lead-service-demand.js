/* CSI-11 — evidence-bounded lead/service-demand projection for Scout scan lists.
   This is intentionally presentation/prioritization logic: UNKNOWN never becomes zero need. */
(() => {
  'use strict';
  const VERSION = 'csi11-scout-service-demand-v1';
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v))));
  const finite = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim()) || !Number.isFinite(Number(v)) ? null : clamp(v);
  const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const score = (key,label,service,need,confidence,coverage,why) => {
    need = finite(need); confidence = finite(confidence); coverage = finite(coverage) ?? 0;
    return { key,label,service,needScore:need,confidence,evidenceCoveragePercent:coverage,sellabilityScore:need===null?null:clamp(need*.58+(confidence??50)*.22+85*.20),why,truthClass:need===null?'NOT_MEASURED':'CALCULATED' };
  };
  function websiteDetectionCompleted(item={}) {
    const research=item.companyResearch||{};
    return ['review-ready','complete'].includes(String(research.status||'')) && (research.queries||[]).some(q=>q?.queryGroup==='website-detection'&&Number(q?.pagesRead||0)>0);
  }
  function websiteUrl(item={}) { return text(item.mapsWebsite||item.suggestedWebsite||item?.seoAudit?.url||item?.companyResearch?.suggestions?.website?.value||''); }
  function compile(item={}) {
    const services=[];
    const url=websiteUrl(item);
    const seo=finite(item?.seoAudit?.score);
    const mobile=finite(item?.pageSpeed?.mobileScore);
    const gbp5=finite(item?.gbpAudit?.score);
    const evidence=finite(item?.opportunityScore?.evidenceConfidence) ?? finite(item?.companyResearch?.identityScore) ?? null;
    if (!url && websiteDetectionCompleted(item)) services.push(score('website-build','Website build / rebuild','Create a conversion-ready website',100,evidence??75,80,'Canonical Maps + top-3 website detection did not confirm an owned website.'));
    else if (url && seo!==null) services.push(score('website-build','Website build / rebuild','Improve or rebuild the existing website',100-seo,evidence,75,`Observed website checklist ${seo}/100.`));
    else services.push(score('website-build','Website build / rebuild','Create or improve the website',null,evidence,0,'Website readiness not measured.'));
    const technicalSignals=[seo===null?null:100-seo,mobile===null?null:100-mobile].filter(v=>v!==null);
    services.push(score('technical-seo','Technical SEO','Fix crawlability, metadata, mobile and performance issues',technicalSignals.length?technicalSignals.reduce((a,b)=>a+b,0)/technicalSignals.length:null,evidence,technicalSignals.length===2?80:technicalSignals.length?45:0,technicalSignals.length?`Measured ${technicalSignals.length} technical website signal(s).`:'Technical SEO not measured.'));
    services.push(score('local-search','Local search / GBP','Improve Google Business Profile and local SEO',gbp5===null?null:100-clamp((gbp5/5)*100),evidence,gbp5===null?0:70,gbp5===null?'GBP completeness not measured.':`GBP checklist ${gbp5}/5.`));
    const rc = item?.reviewAudit?.count; const rr=item?.reviewAudit?.rating;
    const hasCount=rc!==null&&rc!==undefined&&rc!==''&&Number.isFinite(Number(rc));
    const hasRating=rr!==null&&rr!==undefined&&rr!==''&&Number.isFinite(Number(rr));
    let rep=null; if(hasCount||hasRating){rep=0; const count=Number(rc); const rating=Number(rr); if(hasCount)rep+=count===0?60:count<10?48:count<30?32:count<100?18:0; if(hasRating)rep+=rating<4?40:rating<4.3?25:rating<4.6?12:0;}
    services.push(score('reviews-reputation','Reviews / reputation','Build ethical review acquisition/respond/monitoring',rep,evidence,(hasCount||hasRating)?100:0,(hasCount||hasRating)?`${hasRating?Number(rr).toFixed(1)+'★ ':''}${hasCount?Number(rc)+' reviews':''}`:'Review baseline not measured.'));
    const conversionFindings=[...(item?.auditV2?.findings||[]),...(item?.siteAudit?.findings||[])].filter(f=>/(cta|conversion|form|booking|order|contact)/i.test(`${f?.id||''} ${f?.title||''} ${f?.detail||''}`));
    services.push(score('conversion','Conversion / CTA','Improve calls, bookings, forms or orders',conversionFindings.length?Math.min(100,45+conversionFindings.length*10):null,evidence,conversionFindings.length?65:0,conversionFindings.length?`${conversionFindings.length} conversion-related finding(s).`:'Conversion path not measured.'));
    const gaps=Array.isArray(item?.contentGaps)?item.contentGaps:[]; const clusters=Array.isArray(item?.keywordEngine?.clusters)?item.keywordEngine.clusters:[];
    services.push(score('content-keywords','Content / keywords','Build keyword-to-page/content plan',gaps.length?Math.min(100,40+gaps.length*8):null,evidence,(gaps.length||clusters.length)?70:0,gaps.length?`${gaps.length} content/search gap(s) observed.`:'Keyword opportunity not measured.'));
    const candidates=Array.isArray(item?.authorityModel?.candidates)?item.authorityModel.candidates:[];
    services.push(score('authority-backlinks','Authority / backlinks','Research and earn relevant authority links/citations',candidates.length?Math.min(90,35+candidates.length*6):null,evidence,candidates.length?65:0,candidates.length?`${candidates.length} earned-authority candidate(s) observed.`:'Authority opportunity not measured.'));
    const analyticsObserved=Boolean(item?.analytics?.connected||item?.ga4?.connected||item?.googleClientData?.ga4);
    services.push(score('analytics-measurement','Analytics / measurement','Install and verify outcome measurement',analyticsObserved?10:null,evidence,analyticsObserved?100:0,analyticsObserved?'Analytics connection observed.':'Analytics state not measured.'));
    const known=services.filter(s=>s.needScore!==null); const top=[...known].sort((a,b)=>(b.sellabilityScore??-1)-(a.sellabilityScore??-1)).slice(0,4);
    const coverage=clamp(services.reduce((s,r)=>s+r.evidenceCoveragePercent,0)/services.length);
    return { version:VERSION, services, topServices:top, evidenceCoveragePercent:coverage, researchReady:known.length>=4&&coverage>=60, boundary:'Scout lead demand is an evidence-bounded prioritization aid. Unknown service areas remain NOT_MEASURED and are not treated as poor performance.' };
  }
  globalThis.ScoutLeadServiceDemandV4110=Object.freeze({ VERSION, compile });
})();
