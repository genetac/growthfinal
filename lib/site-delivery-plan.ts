import {keywordPageIntent} from "./keyword-page-map.ts";
import type { UnifiedDossier } from './unified-dossier';
import {backboneRuntimes,compileClientBackbone,defaultBackboneModules,type BackboneModuleId,type BackboneRuntime,type ClientBackboneProfile} from './client-backbone.ts';
import {defaultDeliveryTarget} from './client-runtime-packages.ts';
import {selectedDeliveryPhases} from './selected-delivery-plan.ts';
import type {ClientPresentationSelection} from './client-presentation.ts';
export type SiteRuntime = BackboneRuntime;
export function sitePageBriefs(data:UnifiedDossier) {
  const groups=new Map<string,{page:UnifiedDossier['masterPlan']['websiteArchitecture'][number];intents:string[];sourceIds:string[]}>();
  const market={category:data.presentation.identity.category||'Business',city:data.researchTarget.city,country:data.researchTarget.country,name:data.presentation.identity.name};
  for(const original of data.masterPlan.websiteArchitecture){
    const mapped=keywordPageIntent(original.targetIntent||original.title,market);
    const destination=original.authority==='proposal'?mapped.destination:original.destination;
    const page={...original,destination},key=destination,existing=groups.get(key);
    if(existing){existing.intents.push(page.targetIntent);existing.sourceIds.push(page.id);existing.page.requiredSections=[...new Set([...existing.page.requiredSections,...page.requiredSections])];existing.page.verification=[...new Set([...existing.page.verification,...page.verification])];}
    else groups.set(key,{page,intents:[page.targetIntent],sourceIds:[page.id]});
  }

  const category=data.presentation.identity.category||'Business',city=data.researchTarget?.city||'',lt=/^(lt|lietuva|lithuania)$/i.test(data.researchTarget.country),food=/restaurant|restoran|cafe|kavin/i.test(category),local=lt&&food?`Restoranas ${city}`:[category,city?'in '+city:''].filter(Boolean).join(' ');
  return [...groups.values()].map(({page,intents,sourceIds})=>{const title=/^decision-support guide/i.test(page.title)?`Decision guide: ${local}`:/^local landing page/i.test(page.title)?local:/^dedicated intent page/i.test(page.title)?`${category}: offers and useful details`:page.title;return {...page,title,targetIntents:[...new Set(intents)],sourceIds,draftTitle:`${title} | ${data.presentation.identity.name}`,draftH1:title};});
}
export const siteRuntimeOptions = backboneRuntimes;
export function siteBackboneProfile(data:UnifiedDossier,runtime:SiteRuntime=data.clientIntegrationSelection?.selection.runtime||'node',modules?:BackboneModuleId[],choices?:ClientPresentationSelection):ClientBackboneProfile {
  const vertical=/(restaurant|restoran|cafe|café|pizzeria|kebab)/i.test(data.planningCategory||data.presentation.identity.category||'')?'restaurant':'general';
  let origin='';try{const url=new URL(data.presentation.identity.website||'');if(url.protocol==='https:'&&!url.username&&!url.password)origin=url.origin;}catch{}
  const saved=choices||(data.clientIntegrationSelection?.selection.runtime===runtime?data.clientIntegrationSelection.selection:undefined);
  return {schemaVersion:1,deliveryTarget:saved?.deliveryTarget||defaultDeliveryTarget(runtime),...(saved?.previewOrigin!==undefined?{previewOrigin:saved.previewOrigin}:{}),clientId:data.businessId.toLowerCase().replace(/[^a-z0-9_-]/g,'-').slice(0,80)||'client',displayName:data.presentation.identity.name||'Business',runtime,vertical,origin,designId:'pending-design',market:{city:data.researchTarget?.city||'',country:data.researchTarget?.country||'',locale:'',timeZone:'',currency:''},modules:modules??data.clientIntegrationSelection?.selection.modules??defaultBackboneModules(vertical)};
}
export function siteDeliveryPlan(data:UnifiedDossier,runtime:SiteRuntime=data.clientIntegrationSelection?.selection.runtime||'node',modules?:BackboneModuleId[],choices?:ClientPresentationSelection) {
  const p=data.presentation, keywords=data.zeroBudgetPlan.keywords.slice(0,12), market=data.researchTarget?[data.researchTarget.city,data.researchTarget.country].filter(Boolean).join(', '):p.identity.market;
  const title=[p.identity.category,market].filter(Boolean).join(' in ');
  const pages=sitePageBriefs(data).slice(0,12);
  return {version:1,business:p.identity.name,market,runtime,status:'reviewable-proposal',evidenceHash:data.evidenceHash,compilerRunId:data.compilerRunId,
    backend:compileClientBackbone(siteBackboneProfile(data,runtime,modules,choices)),
    searchScope:market||'Confirm the target city before local keyword or GEO research.',
    homepage:{title:`${p.identity.name}${title?' | '+title:''}`,h1:title||p.identity.name,description:`Discover ${p.identity.name}${market?' in '+market:''}. Add approved offer details, opening hours and a clear contact, booking or ordering action.`,status:'Draft metadata — review business facts and wording before publishing'},
    keywords:keywords.map(row=>({keyword:row.keyword,intent:row.intent,destination:row.destination,demand:'Unmeasured unless a measured provider dataset says otherwise'})),
    pages:pages.map(row=>({title:row.title,draftTitle:row.draftTitle,draftH1:row.draftH1,path:row.destination,intents:row.targetIntents,sections:row.requiredSections,links:row.internalLinks,schema:row.structuredData,checks:row.verification,sourceProposalIds:row.sourceIds})),
    articles:data.masterPlan.articlePlan.slice(0,12),
    technical:[{label:'Page titles and headings',instruction:'Use one distinct intent per page, a useful title, a clear primary H1 and supporting headings. Verify against the rendered page.'},{label:'Sitemap',instruction:'Generate XML from approved, indexable canonical pages. Use the confirmed production origin; exclude admin, customer and checkout URLs.'},{label:'Robots',instruction:'Publish robots.txt at the confirmed origin with the sitemap URL. Review crawl directives before launch; protect private pages through authentication.'},{label:'Canonical URLs and redirects',instruction:'Use one confirmed production origin and consistent canonical paths. Review redirects and verify final HTTP responses.'},{label:'Structured data',instruction:'Generate entity and page schema only from approved visible facts. Review addresses, hours, menus and ordering links; omit unverified claims.'},{label:'Conversion and measurement',instruction:'Verify contact, booking and ordering flows. Add consent-aware analytics and owner-authorized Search Console where applicable.'}],
    phases:selectedDeliveryPhases(siteBackboneProfile(data,runtime,modules,choices)),
    missingInputs:[...(!p.identity.website?['Confirmed production website / domain']:[]),...(!market?['Target city and country']:[]),'Approved business offers and conversion goals','Hosting access and deployment target','Design selection and owner review'],
    automation:{available:['Public research and saved planning','Optional AI keyword ideas and full-plan review','Downloadable implementation brief and sanitized client runtime kits','Client-specific source generation and guarded module selection','Package selection and responsive reference preview','Existing approval-gated implementation tools'],pending:['Sandboxed ZIP source audit and diff generation','Provider-specific code changes and independent build certification','Provider-specific deployment adapters and rollback verification']},
    boundary:'This is a 90-day proposal and implementation handoff, not a record of deployed changes. Runtime selection does not convert source code or connect services. Template capabilities require source and hosting validation.'};
}
