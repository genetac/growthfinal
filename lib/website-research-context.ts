import type {UnifiedDossier} from './unified-dossier';
import type {WebsitePageCheck,WebsitePageReview} from './website-page-checks.ts';
import type {WebsiteResearchContext} from './website-growth-research.ts';
import type {WebsiteSignal} from './website-plan-observation.ts';
import {exportableResearchEvidence} from './research-source-policy.ts';

/** A read-only, source-policy-filtered handoff. No collection, approval or scope mutation. */
export function websiteResearchContext(dossier:UnifiedDossier,now=Date.now()):WebsiteResearchContext{
  const identity=dossier.presentation.identity;
  const exported=exportableResearchEvidence(dossier.evidence,now);
  const permittedIds=new Set(exported.evidence.map(row=>row.id));
  const current=dossier.compilerBinding.status==='references-current-evidence';
  // Do not launder restricted or expired inputs through derived articles/keywords.
  const derivedAllowed=current&&exported.withheld.length===0;
  const signals=new Set<WebsiteSignal>();
  const pages:WebsitePageReview[]=dossier.presentation.pages.filter(page=>{
    if(page.httpStatus<200||page.httpStatus>=300)return false;
    try{if(new URL(page.finalUrl).hostname.replace(/^www\./,'')!==new URL(identity.website).hostname.replace(/^www\./,''))return false;}catch{return false;}
    return exportableResearchEvidence([{field:'website.page',provider:'public-website',observedAt:page.observedAt}],now).evidence.length>0;
  }).slice(0,24).map(page=>{
    const checks:WebsitePageCheck[]=[];
    const add=(id:string,label:string,pass:boolean,detail:string,modules=['website','local-seo'],known=true)=>checks.push({id,label,state:known?(pass?'pass':'fail'):'not-checked',detail,modules,source:page.finalUrl});
    add('title','Page title',Boolean(page.title),'Saved analyzer observation of the page title.');
    add('description','Search description',Boolean(page.metaDescription),'Saved analyzer observation of the search description.');
    add('canonical','Canonical URL',Boolean(page.canonical),'Presence observed; verify the intended destination.');
    add('heading','Main heading',page.h1Count===1,`${page.h1Count} H1 headings recorded.`,['website','content-program'],Number.isFinite(page.h1Count));
    add('viewport','Mobile viewport',page.mobileViewport,'Responsive viewport recorded by the analyzer.',['website','accessibility'],typeof page.mobileViewport==='boolean');
    add('language','Document language',Boolean(page.htmlLang),'Document language recorded by the analyzer.',['website','accessibility']);
    add('indexability','Page indexing directive',page.indexability==='indexable','Saved page directive observation; actual search indexing needs a separate source.',['website','local-seo'],page.indexability!=='unknown');
    add('structured-data','Structured data reference',page.schemaTypes.length>0,'Structured types observed; business facts still need review.');
    add('image-alt','Image text alternatives',page.missingAltImageCount===0,`${page.missingAltImageCount} images omit alt text.`,['accessibility'],page.imageCount>0);
    if(page.formCount>0)signals.add('forms');if(page.bookingLinkCount>0)signals.add('bookings');if(page.orderingLinkCount>0)signals.add('store');if(page.telLinkCount>0||page.mailtoLinkCount>0)signals.add('contact');if(/wordpress/i.test(page.cms))signals.add('wordpress');
    return {source:page.finalUrl,checks,links:[],counts:{images:page.imageCount,missingAlt:page.missingAltImageCount,forms:page.formCount,headings:page.h1Count},structure:{title:page.title,description:page.metaDescription,language:page.htmlLang,headings:page.h1?[{level:1,text:page.h1}]:[],navigation:[],wordCount:page.wordCount}};
  });
  const boundary=derivedAllowed?'Current saved research linked to this business. Findings and proposals retain their evidence references.':'Saved page observations are available where current. Derived research is withheld until the evidence/compiler is current and its source export terms are verified.';
  return {schemaVersion:1,businessId:dossier.businessId,name:identity.name,website:identity.website,category:dossier.planningCategory,city:dossier.researchTarget.city,country:dossier.researchTarget.country,evidenceHash:dossier.evidenceHash,generatedAt:dossier.generatedAt,confirmed:dossier.research.length>0,compilerStatus:dossier.compilerBinding.status,
    observation:{kind:'url',label:identity.website||identity.name,fingerprint:dossier.evidenceHash,runtime:signals.has('wordpress')?'php':'unknown',evidence:[...signals].map(id=>({id,basis:'markup'})),pages,collection:pages.length?'partial':'unavailable',scope:`Reused ${pages.length} current public page observations from the existing SEO/GEO analyzer. No new crawl was started.`,notices:[boundary]},
    keywords:derivedAllowed?dossier.zeroBudgetPlan.keywords.filter(row=>row.evidenceRefs.every(id=>permittedIds.has(id))):[],articles:derivedAllowed?dossier.masterPlan.articlePlan.filter(row=>row.evidenceRefs.every(id=>permittedIds.has(id))):[],technical:derivedAllowed?dossier.masterPlan.technicalPlan.filter(row=>row.evidenceRefs.every(id=>permittedIds.has(id))):[],local:derivedAllowed?dossier.masterPlan.localGeoPlan.filter(row=>row.evidenceRefs.every(id=>permittedIds.has(id))):[],
    sources:exported.evidence.map(row=>({id:row.id,field:row.field,sourceUrl:row.sourceUrl,observedAt:row.observedAt,provider:row.provider})).slice(0,200),withheld:exported.withheld.length,boundary};
}
