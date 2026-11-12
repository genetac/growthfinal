import {backboneModules,compileClientBackbone,type BackboneModuleId,type BackboneRuntime} from './client-backbone.ts';
import {clientRuntimePackage,clientSourceRelease,defaultDeliveryTarget} from './client-runtime-packages.ts';
import {moduleDeliveryScopes,moduleDeliveryScopeVersion} from './module-delivery-scopes.ts';
import {websiteFingerprint as sha256Hex} from './website-fingerprint.ts';
import {industryStarters,solutionCatalogVersion,solutionGroups,solutionProviders,solutions,suggestedIndustry,type Solution} from './solution-catalog.ts';
import {websiteSignals,type WebsiteObservation,type WebsiteSignal} from './website-plan-observation.ts';
import {buildBusinessGrowthPlan} from './business-growth-plan.ts';
import {connectionDeliveryModes,type ConnectionDeliveryMode} from './module-connections.ts';
import {summarizeWebsiteChecks} from './website-page-checks.ts';
import {compileWebsiteGrowthResearch,type WebsiteBusinessBrief,type WebsiteResearchContext} from './website-growth-research.ts';

export const websitePlanGoals=[
  {id:'enquiries',label:'Handle more enquiries',ids:['online-intake','crm','transactional-email']},
  {id:'bookings',label:'Make booking easier',ids:['appointments','transactional-email']},
  {id:'sales',label:'Sell online',ids:['product-catalog','ecommerce','payments','payment-security','transactional-email']},
  {id:'admin',label:'Reduce repetitive admin work',ids:['crm','workflow-automation']},
  {id:'marketing',label:'Build permission-based marketing',ids:['crm','consent','customer-retention','email-marketing','analytics']},
  {id:'repeat',label:'Bring customers back',ids:['customer-retention','reputation']},
  {id:'visibility',label:'Improve search visibility',ids:['local-seo','keyword-research','content-program']},
] as const;
export type WebsitePlanGoal=typeof websitePlanGoals[number]['id'];
export const websitePlanDirections=[
  {id:'visibility',title:'Improve website visibility',description:'Keep your website. Verify the Google Maps link first, then improve local search and measure visits.'},
  {id:'rebuild',title:'Rebuild the website with Growthfinal',description:'Create a new website with the modules the business needs. Stage it, test the customer journeys and plan the launch.'},
] as const;
export type WebsitePlanDirection=typeof websitePlanDirections[number]['id'];
export type WebsitePlanInput={
  businessName:string;
  category?:string;
  goals:WebsitePlanGoal[];
  existingModuleIds?:string[];
  connectionDelivery?:ConnectionDeliveryMode;
  runtime:'auto'|BackboneRuntime;
  projectSelection?:string[];
  direction?:WebsitePlanDirection;
  location?:string;
  mapsWebsiteReportedMissing?:boolean;
  featureEnrichment?:boolean;
  brief?:WebsiteBusinessBrief;
  research?:WebsiteResearchContext;
};
export const websitePlanPhases=[
  {id:'foundation',title:'1. Protect the site and establish a baseline',description:'Agree what to keep, confirm business and hosting details, and record the starting measurements and rollback plan.'},
  {id:'workflows',title:'2. Connect the customer and staff workflows',description:'Implement the agreed changes in staging. Test handoffs, permissions, failures and provider callbacks before launch.'},
  {id:'growth',title:'3. Measure and improve',description:'Review real outcomes after rollout. Use the baseline to decide which improvements and care checks to schedule next.'},
] as const;
type Phase=typeof websitePlanPhases[number]['id'];
const visibilityPhases=[
  {id:'foundation',title:'1. Verify the Google Maps website link',description:'Match the correct listing and confirm where its Website button leads. Record a dated baseline before changing it.'},
  {id:'workflows',title:'2. Improve visibility on the existing website',description:'Review indexability and improve the pages customers use to find the business.'},
  {id:'growth',title:'3. Measure discovery and visits',description:'Use comparable periods to review search impressions, website clicks and any agreed enquiries.'},
] as const;
const rebuildPhases=[
  {id:'foundation',title:'1. Define the new site and protect the current one',description:'Approve the new design and scope. Record URLs, data ownership, hosting, and the restore and rollback plan.'},
  {id:'workflows',title:'2. Build and test with Growthfinal',description:'Create the new site and configure approved modules in staging. Test the complete customer journeys and staff handoffs.'},
  {id:'growth',title:'3. Launch, verify links and monitor',description:'After approval, use the cutover plan. Check redirects, the public Maps destination and key customer actions.'},
] as const;
const visibilityScope:Record<string,string>={
  'local-seo':'Check whether the Google Maps listing sends customers to the correct website and remove avoidable barriers to finding the business.',
  'keyword-research':'Find the local searches that should lead to the existing service and location pages.',
  'content-program':'Improve existing pages so customers can find the right services, hours, menu and contact information.',
  analytics:'Measure search impressions and website clicks once the owner confirms access and the available metrics.',
  monitoring:'Catch broken entry pages and track the agreed search and website measures after changes.',
};
const rebuildScope:Record<string,string>={
  website:'Create a new website on the Growthfinal foundation for the agreed customer journeys.',
  'visual-editor':'Give staff a tested way to maintain the new site’s approved content.',
  hosting:'Prepare staging and a reversible cutover for the new site.',
  'access-security':'Set up roles and credential storage for the new Growthfinal installation.',
  'local-seo':'Protect the business’s existing search and Maps entry points during the move to the new site.',
};

const baseline:Record<string,string>={
  website:'Review and preserve the site’s useful pages, URLs and customer journeys. Repair or rebuild only the approved areas.',
  accessibility:'Check the key customer journeys on mobile, with a keyboard and with assistive technology before changing them.',
  backups:'Prove there is a recoverable copy before changing the live site or moving customer records.',
  analytics:'Agree how enquiries, bookings or sales should be counted so later improvements can be measured from a dated baseline.',
  monitoring:'Set up agreed availability and error checks so staff know when a key journey needs attention.',
};
const signalModules:Partial<Record<WebsiteSignal,string[]>>={
  wordpress:['website','visual-editor'],
  next:['website'],
  seo:['website'],
  multilingual:['multilingual'],
  contact:['online-intake'],
  forms:['online-intake'],
  bookings:['appointments'],
  reservations:['table-reservations'],
  menu:['restaurant-menu'],
  store:['product-catalog','ecommerce'],
  accounts:['customer-portal'],
  loyalty:['loyalty'],
  reviews:['reputation'],
  analytics:['analytics'],
  stripe:['payments'],
  paypal:['payments'],
  calendly:['appointments'],
  whatsapp:['whatsapp'],
  shopify:['product-catalog','ecommerce'],
  woocommerce:['product-catalog','ecommerce'],
};
const sourceProviders:Partial<Record<WebsiteSignal,string>>={
  stripe:'Stripe',paypal:'PayPal',calendly:'Calendly',whatsapp:'WhatsApp',shopify:'Shopify',woocommerce:'WooCommerce',
};
const phaseFor=(solution:Solution):Phase=>{
  if(['website','accessibility','analytics','hosting','backups','access-security','consent','migration'].includes(solution.id))return 'foundation';
  if(solution.group==='visibility'||['customer-retention','email-marketing','sms-marketing','monitoring','engineering-support'].includes(solution.id))return 'growth';
  return 'workflows';
};
const plansById=new Map(moduleDeliveryScopes.map(scope=>[scope.id,scope]));
const namesById=new Map(solutions.map(solution=>[solution.id,solution.title]));

export async function buildWebsiteImplementationPlan(observation:WebsiteObservation,input:WebsitePlanInput) {
  const businessName=input.businessName.trim().slice(0,160)||'Your business';
  const category=input.category?.trim().slice(0,120)||'';
  const direction=observation.kind==='url'?websitePlanDirections.find(option=>option.id===input.direction):undefined;
  const visibility=direction?.id==='visibility'&&input.featureEnrichment!==true;
  const rebuild=direction?.id==='rebuild';
  const location=input.location?.trim().slice(0,160)||'';
  const maps=direction?{
    status:input.mapsWebsiteReportedMissing?'reported-missing':'unverified',
    finding:input.mapsWebsiteReportedMissing
      ?'The operator reported that the Website link appeared missing. The exact listing and link still need verification.'
      :'The Website link on the exact Google Maps listing awaits verification.',
    searchUrl:businessName==='Your business'?'':'https://www.google.com/maps/search/?'+new URLSearchParams({
      api:'1',query:[businessName,location].filter(Boolean).join(' '),
    }).toString(),
  } as const:null;
  const planPhases=visibility?visibilityPhases:rebuild?rebuildPhases:websitePlanPhases;
  const has=(id:WebsiteSignal)=>observation.evidence.some(row=>row.id===id);
  const pageChecks=(observation.pages??[]).flatMap(page=>page.checks);
  const explicitIndustry=category?suggestedIndustry(category):'general';
  const requested=new Set(input.projectSelection?.filter(id=>namesById.has(id)).sort());
  const industry=industryStarters.find(row=>row.id===explicitIndustry&&explicitIndustry!=='general')||
    industryStarters.find(row=>row.id===((has('reservations')||requested.has('table-reservations')||requested.has('restaurant-menu'))?'restaurant':has('store')?'retail':'general'))!;
  const restaurant=industry.id==='restaurant';
  const goals=websitePlanGoals.filter(goal=>!visibility&&input.goals.includes(goal.id));
  const signalsFor=(id:string)=>observation.evidence.filter(item=>signalModules[item.id]?.includes(id)&&
    !(restaurant&&id==='appointments'&&item.id==='bookings'&&!has('calendly')))
    .sort((a,b)=>a.id.localeCompare(b.id)||a.basis.localeCompare(b.basis));
  const selected=new Map<string,string[]>();
  const add=(id:string,reason:string)=>{
    const reasons=selected.get(id)??[];
    if(!reasons.includes(reason))selected.set(id,[...reasons,reason]);
  };
  const initialScope=direction?.id==='visibility'?{...visibilityScope,...(input.featureEnrichment?baseline:{})}:rebuild?{...baseline,...rebuildScope}:baseline;
  for(const [id,reason] of Object.entries(initialScope))add(id,reason);
  for(const id of requested){
    if(!visibility||selected.has(id))add(id,'This capability is already in the project’s recorded selection. Review its agreed scope and acceptance criteria.');
  }
  for(const goal of goals){
    const ids=goal.id==='bookings'&&restaurant?['table-reservations','transactional-email']:goal.ids;
    for(const id of ids)add(id,`Supports the selected goal “${goal.label}”.`);
  }
  if(rebuild&&restaurant)add('restaurant-menu','Make the restaurant’s current menu easy to find and maintain on the new site.');
  if(!visibility&&restaurant&&has('bookings'))add('table-reservations','A booking reference was visible. Confirm whether it handles table requests and staff acknowledgement.');
  for(const solution of solutions){
    const evidence=signalsFor(solution.id);
    const source=observation.moduleEvidence?.some(row=>row.id===solution.id);
    const gaps=pageChecks.filter(check=>check.state==='fail'&&check.modules.includes(solution.id));
    if((evidence.length||source||gaps.length)&&(!visibility||selected.has(solution.id)))add(solution.id,
      rebuild?'Use the existing reference to confirm which customer workflow or provider the new site needs to support.'
        :gaps.length?`Address ${gaps.length} observed static-check ${gaps.length===1?'gap':'gaps'}: ${[...new Set(gaps.map(row=>row.label))].join(', ')}.`
        :'Retain the detected source or workflow. Verify it before proposing replacement or additional installation.');
  }
  // Resolve only hard catalog requirements. Suggested partners remain separate choices.
  const prerequisites=new Map<string,string[]>();
  for(const id of selected.keys()){
    const solution=solutions.find(row=>row.id===id)!;
    for(const required of solution.requires){
      const parents=prerequisites.get(required)??[];
      if(!parents.includes(id))prerequisites.set(required,[...parents,id]);
      if(!selected.has(required))selected.set(required,[]);
    }
  }
  const solutionsInPlan=solutions.filter(solution=>selected.has(solution.id));
  const plannedModules=[...new Set(solutionsInPlan.flatMap(solution=>solution.modules))];
  const makeBackbone=(runtime:BackboneRuntime,modules=plannedModules)=>compileClientBackbone({
    schemaVersion:1,clientId:'website-proposal',displayName:'Website proposal',runtime,
    vertical:restaurant?'restaurant':'general',origin:'',designId:'website-proposal',
    market:{city:'',country:'',locale:'',timeZone:'',currency:''},
    modules,
    deliveryTarget:defaultDeliveryTarget(runtime),
  });
  let runtime:BackboneRuntime;
  let runtimeReason:string;
  if(input.runtime==='node'||input.runtime==='php'){
    runtime=input.runtime;
    runtimeReason=rebuild?'This target was selected for the new Growthfinal site. Confirm hosting and module compatibility before build.'
      :'This target was selected for the proposal. Confirm hosting compatibility and the existing site’s integration points.';
  }else if(!rebuild&&(observation.runtime==='php'||observation.runtime==='node')){
    runtime=observation.runtime;
    runtimeReason=runtime==='php'?'PHP or WordPress indicators were found. Review a PHP-compatible integration before proposing a migration.':'A Node package manifest was found. Confirm whether it builds static files or requires a Node server.';
  }else{
    const nodeBlockers=makeBackbone('node').blockers.filter(row=>row.code==='runtime-adapter-required').length;
    const phpBlockers=makeBackbone('php').blockers.filter(row=>row.code==='runtime-adapter-required').length;
    runtime=phpBlockers<nodeBlockers?'php':'node';
    runtimeReason=rebuild
      ?'The new Growthfinal site’s target follows the proposed modules and their runtime support, with Node preferred on a tie. Confirm the host and any checkout adapter before choosing.'
      :'The current server runtime is uncertain. This candidate has the fewest known runtime adapter requirements for the selected scope, with Node preferred on a tie. Confirm the host before choosing.';
  }
  const backbone=makeBackbone(runtime);
  const catalogBackbone=makeBackbone(runtime,[...new Set(solutions.flatMap(solution=>solution.modules))]);
  const target=clientRuntimePackage(defaultDeliveryTarget(runtime));
  const phases=new Map(solutions.map(solution=>{
    const phase:Phase=visibility&&solution.id==='local-seo'?'foundation'
      :visibility&&['keyword-research','content-program'].includes(solution.id)?'workflows'
      :visibility&&solution.id==='analytics'?'growth'
      :rebuild&&solution.id==='local-seo'?'growth'
      :rebuild&&['website','accessibility'].includes(solution.id)?'workflows':phaseFor(solution);
    return [solution.id,phase];
  }));
  const phaseRank=(phase:Phase)=>websitePlanPhases.findIndex(row=>row.id===phase);
  function moveDependencies(id:string,phase:Phase){
    for(const dependency of solutions.find(row=>row.id===id)!.requires){
      if(phaseRank(phases.get(dependency)!)<=phaseRank(phase))continue;
      phases.set(dependency,phase);
      moveDependencies(dependency,phase);
    }
  }
  for(const solution of solutionsInPlan)moveDependencies(solution.id,phases.get(solution.id)!);

  const features=solutions.map(solution=>{
    const scope=plansById.get(solution.id)!;
    const evidence=signalsFor(solution.id);
    const sourceEvidence=(observation.moduleEvidence??[]).filter(row=>row.id===solution.id);
    const gaps=pageChecks.filter(check=>check.state==='fail'&&check.modules.includes(solution.id));
    const assessedChecks=pageChecks.filter(check=>check.modules.includes(solution.id));
    const assessment={
      state:gaps.length?'needs-improvement':sourceEvidence.some(row=>row.basis==='module manifest')?'declared':evidence.length||sourceEvidence.length?'detected':assessedChecks.some(row=>row.state==='pass')?'checked':'not-checked',
      label:gaps.length?'Needs improvement':sourceEvidence.some(row=>row.basis==='module manifest')?'Declared in build':evidence.length||sourceEvidence.length?'Evidence found':assessedChecks.some(row=>row.state==='pass')?'Page checks passed':'Not checked',
      summary:gaps.length?`${gaps.length} static checks need review. Fix the specific gaps and retain working features.`
        :sourceEvidence.length?'Source or build declarations exist. This does not establish a live installation, configured provider or successful workflow.'
        :evidence.length?'References were found. Confirm the complete customer journey before changing or replacing this capability.'
        :assessedChecks.some(row=>row.state==='pass')?'Applicable static checks passed on the inspected pages. Live behavior remains to be tested.'
        :'No reliable evidence for this capability was collected. It may be private, on another page, or unnecessary for this business.',
      gaps,checks:assessedChecks,
    };
    const isSelected=selected.has(solution.id);
    const needs=prerequisites.get(solution.id)??[];
    const chosenProviders=solution.providers.map(id=>solutionProviders.find(provider=>provider.id===id)!.name);
    const observedProviders=[...new Set(evidence.flatMap(item=>sourceProviders[item.id]?[sourceProviders[item.id]!]:[]))];
    const packs=new Set<BackboneModuleId>(solution.modules);
    for(const id of packs){
      for(const dependency of backboneModules.find(module=>module.id===id)!.dependencies)packs.add(dependency);
    }
    const unsupported=catalogBackbone.blockers.filter(blocker=>blocker.moduleId&&packs.has(blocker.moduleId)).map(blocker=>blocker.message);
    const reason=[
      ...selected.get(solution.id)??[],
      ...(needs.length?[`Supports ${needs.map(id=>namesById.get(id)).join(', ')}. A compatible existing system can satisfy this dependency after review.`]:[]),
      ...(!isSelected?[solution.bestFor.includes('all')||solution.bestFor.includes(industry.id)
        ?'Review when the owner confirms a need for this workflow and the required inputs.'
        :'Review when this workflow fits the business and the required inputs are available.']:[]),
    ].join(' ');
    const delivery=solution.delivery==='client-kit'?'Client module source can support this workflow. Confirm the agreed behavior on the chosen host.'
      :solution.delivery==='engine'?'Growthfinal workflow source available. Confirm the client setup and scope.'
      :solution.delivery==='managed-service'?'Agree service ownership, scope and acceptance.'
      :'Review the integration and implementation work with the existing system.';
    const mapsWork=maps&&solution.id==='local-seo'?[
      'Match the public listing to the owner-confirmed name and street address. Record whether the Website button is present, missing, incorrect or still unverified.',
      rebuild
        ?'Review the link to the current live site before the build. After cutover, check the rebuilt site’s approved address and update the listing only if the destination needs changing.'
        :'With approval and profile access, add or correct the Website link using the canonical address of the existing site.',
      'Review the destination’s canonical URL, crawl access, sitemap and key local pages. Confirm published hours, address and contact details with the owner.',
      'Record the date, listing and destination after opening the public Website button on mobile and desktop.',
    ]:[];
    const websiteWork=rebuild?[
      'Inventory the pages, URLs and customer journeys used today. Agree which content, data and integrations can be carried over and which need replacement.',
      'Design and build new pages and navigation on the Growthfinal foundation in staging. Configure the approved modules with separate test accounts.',
      'Keep existing URLs where practical and map moved pages to their new destinations. Test redirects, indexability, forms, bookings and rollback before launch.',
    ]:['Map live pages and customer journeys. Agree which pages, URLs and functions to keep and which changes to stage.'];
    const gatewayNote=runtime==='php'
      ?'Confirm the existing gateway or scope a PHP-compatible checkout integration. The PHP reference kit does not implement Stripe or PayPal checkout.'
      :'Confirm the existing gateway or scope the checkout integration. Node gateway source requires client-specific setup and staged payment tests.';
    return {
      id:solution.id,title:solution.title,group:solution.group,
      decision:requested.has(solution.id)?(isSelected?'Project selection':'Recorded project scope')
        :!isSelected?'Optional review':evidence.length||sourceEvidence.length?'Review existing':selected.get(solution.id)?.length?'Proposed':'Prerequisite',
      selected:isSelected,phase:phases.get(solution.id)!,assessment,
      why:reason,outcome:scope.outcome,
      scope:mapsWork.length?'One owner-confirmed business listing and the public website pages it should lead customers to.':scope.scopeUnit,
      evidence:[...evidence.map(row=>`${websiteSignals[row.id]} · ${row.basis}`),...sourceEvidence.map(row=>`${row.basis}: ${row.source}`)],
      how:[
        ...gaps.map(row=>`${row.label}: ${row.detail} Recheck ${row.source} after the approved change.`),
        ...(evidence.length||sourceEvidence.length?[rebuild
          ?'Confirm which existing workflow, account or data needs to be carried over. Test the approved connection on the new site in staging.'
          :'Confirm what already works with staff. Keep it where it meets the agreed scope, and test the connection before considering replacement.']:[]),
        ...(mapsWork.length?mapsWork:solution.id==='website'?websiteWork:scope.willImplement),
      ],
      inputs:[...new Set([...scope.inputs,...solution.needs])],
      dependencies:scope.relatedServices.map(row=>({title:namesById.get(row.id)??row.id,kind:row.kind,when:row.when,reason:row.reason})),
      providers:{observed:observedProviders,options:chosenProviders},
      delivery:visibility&&isSelected?'Work within the current website and the business’s approved accounts.':delivery,
      adapterWork:visibility?[]:[...unsupported,...(['payments','ecommerce'].includes(solution.id)?[gatewayNote]:[])],
      checks:[...new Set([solution.acceptance,...scope.checks])],
    };
  });
  // Order every selected feature after its hard prerequisites within a phase.
  const ordered=new Set<string>();
  function order(id:string){
    if(ordered.has(id))return;
    for(const dependency of solutions.find(row=>row.id===id)!.requires)order(dependency);
    ordered.add(id);
  }
  for(const solution of solutionsInPlan)order(solution.id);
  const recipe={
    runtime:visibility?null:runtime,
    runtimeReason:visibility?'The existing website remains the destination while the listing and visibility improvements are reviewed.':runtimeReason,
    target:visibility?'Keep your existing website':target.title,
    requirements:visibility?'Owner-approved access to the website and the correct business profile.':target.requirements,
    sourceRelease:clientSourceRelease,
    industry:industry.label,goals:goals.map(goal=>goal.label),catalogVersion:solutionCatalogVersion,scopeVersion:moduleDeliveryScopeVersion,
    solutions:[...ordered],
    modules:visibility?[]:backbone.modules.map(row=>({id:row.id,title:row.title,status:row.support.status,note:row.support.note})),
    blockers:visibility?[]:[...backbone.blockers.map(row=>row.message),...(runtime==='php'&&(selected.has('payments')||selected.has('ecommerce'))
      ?['Confirm the existing payment gateway or scope a PHP-compatible checkout integration before accepting the online payment scope.']:[])],
    confirmations:visibility?['Exact business listing and canonical website address','Owner access and edit approval','Available search and website measurement baseline']
      :[...backbone.missingInputs,'Current integrations and data ownership','Launch and rollback approval'],
  };
  const evidence=observation.evidence.map(row=>({label:websiteSignals[row.id],basis:row.basis})).sort((a,b)=>a.label.localeCompare(b.label)||a.basis.localeCompare(b.basis));
  const existing=solutions.filter(row=>input.existingModuleIds?.includes(row.id)).map(row=>row.id);
  const growth=buildBusinessGrowthPlan({category,goals:input.goals,signals:observation.evidence.map(row=>row.id),selected:recipe.solutions,existing,delivery:connectionDeliveryModes.some(row=>row.id===input.connectionDelivery)?input.connectionDelivery!:'guide'});
  const draft={
    growth,
    implementationMode:rebuild?'rebuild':direction?.id==='visibility'&&input.featureEnrichment?'enrich-existing':visibility?'visibility-only':'review-existing',
    research:compileWebsiteGrowthResearch(observation,{businessName,category,location,brief:input.brief,research:input.research}),
    businessName,category,location,direction,maps,phases:planPhases,
    review:{...summarizeWebsiteChecks(observation.pages??[]),collection:observation.collection??'complete',checks:pageChecks},
    source:{kind:observation.kind,label:observation.label,scope:observation.scope,evidence,notices:observation.notices},
    recipe,features,
  };
  const fingerprint=await sha256Hex(JSON.stringify([observation.fingerprint,draft]));
  return {...draft,version:`GF-${clientSourceRelease}-${fingerprint.slice(0,16)}`};
}
export type WebsiteImplementationPlan=Awaited<ReturnType<typeof buildWebsiteImplementationPlan>>;
export const websitePlanGroups=solutionGroups;
