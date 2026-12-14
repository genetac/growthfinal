import {compileLocalKeywordOpportunities} from './zero-budget-growth.ts';
import {compileKeywordPageMap} from './keyword-page-map.ts';
import type {WebsiteObservation} from './website-plan-observation.ts';
import type {WebsitePageReview} from './website-page-checks.ts';
import type {SeoGeoMasterPlan,ZeroBudgetKeywordOpportunity} from './types';

export type WebsiteResearchContext={
  schemaVersion:1;businessId:string;name:string;website:string;category:string;city:string;country:string;
  evidenceHash:string;generatedAt:string;confirmed:boolean;compilerStatus:string;
  observation:WebsiteObservation;
  keywords:ZeroBudgetKeywordOpportunity[];
  articles:SeoGeoMasterPlan['articlePlan'];technical:SeoGeoMasterPlan['technicalPlan'];local:SeoGeoMasterPlan['localGeoPlan'];
  sources:Array<{id:string;field:string;sourceUrl:string;observedAt:string;provider:string}>;
  withheld:number;boundary:string;
};
export type WebsiteBusinessBrief={
  country?:string;services?:string;audience?:string;priorities?:string;constraints?:string;
  suppliedBy?:'business'|'creator'|'worker';
};
const clean=(value:string|undefined,max=1200)=>(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
export function normalizedWebsiteBrief(brief:WebsiteBusinessBrief={}){
  return {country:clean(brief.country,100),services:clean(brief.services),audience:clean(brief.audience,500),priorities:clean(brief.priorities),constraints:clean(brief.constraints),suppliedBy:brief.suppliedBy==='worker'?'worker' as const:brief.suppliedBy==='creator'?'creator' as const:'business' as const};
}
const pathOf=(source:string)=>{try{return new URL(source).pathname;}catch{return '/'+source.replace(/^\/+/, '');}};
export function compileWebsiteGrowthResearch(observation:WebsiteObservation,input:{businessName:string;category:string;location:string;brief?:WebsiteBusinessBrief;research?:WebsiteResearchContext}){
  const brief=normalizedWebsiteBrief(input.brief),research=input.research;
  const market={name:input.businessName,category:input.category,city:input.location,country:brief.country||research?.country||''};
  const pages=observation.pages||[];
  const evidence=pages.flatMap((page,index)=>[...(page.structure?.title?[{claimId:`page-${index}-title`,field:'website.title',value:page.structure.title,provider:'static-website-review',sourceUrl:page.source,observedAt:''}]:[]),...(page.structure?.headings||[]).map((heading,n)=>({claimId:`page-${index}-heading-${n}`,field:'website.heading',value:heading.text,provider:'static-website-review',sourceUrl:page.source,observedAt:''}))]);
  // Reported services can guide ideas, but do not become observed website claims.
  const reported=brief.services.split(/[;,|]+/).map(value=>value.trim()).filter(Boolean).slice(0,12).map((keyword,index)=>({keyword,source:'business-input',evidenceState:'calculated' as const,evidenceRefs:[`brief-service-${index}`]}));
  const keywords=compileLocalKeywordOpportunities({business:market,evidence,blueprint:{keywords:[...(research?.keywords||[]),...reported]}}).map(row=>!research&&row.source==='business-brand'?{...row,evidenceState:'calculated' as const,source:'business-input'}:row);
  const map=compileKeywordPageMap(keywords.map(row=>row.keyword),market);
  const architecture=map.pages.map(row=>{
    const existing=pages.find(page=>pathOf(page.source).replace(/\/$/,'')===row.destination.replace(/\/$/,''));
    return {...row,existingSource:existing?.source||'',status:existing?'Review existing page':'Not found in inspected pages',modules:row.cluster==='booking'?[/restaur|restoran|cafe|kavin/i.test(input.category)?'table-reservations':'appointments']:row.cluster==='menu'?['restaurant-menu']:row.cluster==='contact'?['online-intake','crm']:['local-seo','content-program']};
  });
  const articles=(research?.articles.length?research.articles:architecture.filter(row=>row.cluster==='local-guide'||row.cluster==='service').map((row,index)=>({id:`local-brief-${index}`,priority:'P2' as const,title:row.cluster==='local-guide'?row.queries[0]:`Questions to answer about ${input.category||'your services'}${input.location?' in '+input.location:''}`,targetIntent:row.cluster,destination:row.destination,why:'A proposed supporting page based on supplied business context and the inspected page topics. Validate the need before creating another URL.',evidenceRefs:[],proofNeeded:[row.proof,'Confirm the actual service and reader questions with the business'],internalLinks:[row.destination,'/'],cta:row.goal,measurement:'Search Console impressions/clicks and the agreed conversion after publication; currently unmeasured.',authority:'proposal' as const}))).slice(0,16);
  return {market,brief,keywords,architecture,articles,technical:research?.technical||[],local:research?.local||[],
    pages:pages.map((page:WebsitePageReview)=>({source:page.source,structure:page.structure??null,gaps:page.checks.filter(row=>row.state==='fail')})),
    linkedResearch:research?{businessId:research.businessId,evidenceHash:research.evidenceHash,generatedAt:research.generatedAt,confirmed:research.confirmed,compilerStatus:research.compilerStatus,sources:research.sources,withheld:research.withheld}:null,
    boundary:'Keyword priorities and article/page ideas are proposals from inspected content, supplied business facts and any linked current research. Search volume, rankings, traffic and revenue remain unmeasured. Not found in sampled pages does not mean absent from the whole website.'};
}
