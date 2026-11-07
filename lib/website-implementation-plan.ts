import {backboneModules,compileClientBackbone,type BackboneModuleId,type BackboneRuntime} from './client-backbone.ts';
import {clientRuntimePackage,clientSourceRelease,defaultDeliveryTarget} from './client-runtime-packages.ts';
import {moduleDeliveryScopes,moduleDeliveryScopeVersion} from './module-delivery-scopes.ts';
import {sha256Hex} from './public-api-contract.ts';
import {industryStarters,solutionCatalogVersion,solutionGroups,solutionProviders,solutions,suggestedIndustry,type Solution} from './solution-catalog.ts';
import {websiteSignals,type WebsiteObservation,type WebsiteSignal} from './website-plan-observation.ts';

export const websitePlanGoals=[
  {id:'enquiries',label:'Handle more enquiries',ids:['online-intake','crm','transactional-email']},
  {id:'bookings',label:'Make booking easier',ids:['appointments','transactional-email']},
  {id:'sales',label:'Sell online',ids:['product-catalog','ecommerce','payments','payment-security','transactional-email']},
  {id:'repeat',label:'Bring customers back',ids:['customer-retention','reputation']},
  {id:'visibility',label:'Improve search visibility',ids:['local-seo','keyword-research','content-program']},
] as const;
export type WebsitePlanGoal=typeof websitePlanGoals[number]['id'];
export type WebsitePlanInput={
  businessName:string;
  category?:string;
  goals:WebsitePlanGoal[];
  runtime:'auto'|BackboneRuntime;
  projectSelection?:string[];
};
export const websitePlanPhases=[
  {id:'foundation',title:'1. Protect the site and establish a baseline',description:'Agree what to keep, confirm business and hosting details, and record the starting measurements and rollback plan.'},
  {id:'workflows',title:'2. Connect the customer and staff workflows',description:'Implement the agreed changes in staging. Test handoffs, permissions, failures and provider callbacks before launch.'},
  {id:'growth',title:'3. Measure and improve',description:'Review real outcomes after rollout. Use the baseline to decide which improvements and care checks to schedule next.'},
] as const;
type Phase=typeof websitePlanPhases[number]['id'];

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
  const has=(id:WebsiteSignal)=>observation.evidence.some(row=>row.id===id);
  const explicitIndustry=category?suggestedIndustry(category):'general';
  const requested=new Set(input.projectSelection?.filter(id=>namesById.has(id)).sort());
  const industry=industryStarters.find(row=>row.id===explicitIndustry&&explicitIndustry!=='general')||
    industryStarters.find(row=>row.id===((has('reservations')||requested.has('table-reservations')||requested.has('restaurant-menu'))?'restaurant':has('store')?'retail':'general'))!;
  const restaurant=industry.id==='restaurant';
  const goals=websitePlanGoals.filter(goal=>input.goals.includes(goal.id));
  const signalsFor=(id:string)=>observation.evidence.filter(item=>signalModules[item.id]?.includes(id)&&
    !(restaurant&&id==='appointments'&&item.id==='bookings'&&!has('calendly')))
    .sort((a,b)=>a.id.localeCompare(b.id)||a.basis.localeCompare(b.basis));
  const selected=new Map<string,string[]>();
  const add=(id:string,reason:string)=>{
    const reasons=selected.get(id)??[];
    if(!reasons.includes(reason))selected.set(id,[...reasons,reason]);
  };
  for(const [id,reason] of Object.entries(baseline))add(id,reason);
  for(const id of requested)add(id,'This capability is already in the project’s recorded selection. Review its agreed scope and acceptance criteria.');
  for(const goal of goals){
    const ids=goal.id==='bookings'&&restaurant?['table-reservations','transactional-email']:goal.ids;
    for(const id of ids)add(id,`Supports the selected goal “${goal.label}”.`);
  }
  if(restaurant&&has('bookings'))add('table-reservations','A booking reference was visible. Confirm whether it handles table requests and staff acknowledgement.');
  for(const solution of solutions){
    const evidence=signalsFor(solution.id);
    if(evidence.length)add(solution.id,'Review the existing references and retain or connect the current workflow if it passes the agreed checks.');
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
    runtimeReason='This target was selected for the proposal. Confirm hosting compatibility and the existing site’s integration points.';
  }else if(observation.runtime==='php'||observation.runtime==='node'){
    runtime=observation.runtime;
    runtimeReason=runtime==='php'?'PHP or WordPress indicators were found. Review a PHP-compatible integration before proposing a migration.':'A Node package manifest was found. Confirm whether it builds static files or requires a Node server.';
  }else{
    const nodeBlockers=makeBackbone('node').blockers.filter(row=>row.code==='runtime-adapter-required').length;
    const phpBlockers=makeBackbone('php').blockers.filter(row=>row.code==='runtime-adapter-required').length;
    runtime=phpBlockers<nodeBlockers?'php':'node';
    runtimeReason='The current server runtime is uncertain. This candidate has the fewest known runtime adapter requirements for the selected scope, with Node preferred on a tie. Confirm the host before choosing.';
  }
  const backbone=makeBackbone(runtime);
  const catalogBackbone=makeBackbone(runtime,[...new Set(solutions.flatMap(solution=>solution.modules))]);
  const target=clientRuntimePackage(defaultDeliveryTarget(runtime));
  const phases=new Map(solutions.map(solution=>[solution.id,phaseFor(solution)]));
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
    const gatewayNote=runtime==='php'
      ?'Confirm the existing gateway or scope a PHP-compatible checkout integration. The PHP reference kit does not implement Stripe or PayPal checkout.'
      :'Confirm the existing gateway or scope the checkout integration. Node gateway source requires client-specific setup and staged payment tests.';
    return {
      id:solution.id,title:solution.title,group:solution.group,
      decision:requested.has(solution.id)?'Project selection':evidence.length?'Review existing':!isSelected?'Optional review':selected.get(solution.id)?.length?'Proposed':'Prerequisite',
      selected:isSelected,phase:phases.get(solution.id)!,
      why:reason,outcome:scope.outcome,scope:scope.scopeUnit,
      evidence:evidence.map(row=>`${websiteSignals[row.id]} · ${row.basis}`),
      how:[
        ...(evidence.length?['Confirm what already works with staff. Keep it where it meets the agreed scope, and test the connection before considering replacement.']:[]),
        ...(solution.id==='website'?['Map live pages and customer journeys. Agree which pages, URLs and functions to keep and which changes to stage.']:scope.willImplement),
      ],
      inputs:[...new Set([...scope.inputs,...solution.needs])],
      dependencies:scope.relatedServices.map(row=>({title:namesById.get(row.id)??row.id,kind:row.kind,when:row.when,reason:row.reason})),
      providers:{observed:observedProviders,options:chosenProviders},
      delivery,
      adapterWork:[...unsupported,...(['payments','ecommerce'].includes(solution.id)?[gatewayNote]:[])],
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
    runtime,runtimeReason,target:target.title,requirements:target.requirements,sourceRelease:clientSourceRelease,
    industry:industry.label,goals:goals.map(goal=>goal.label),catalogVersion:solutionCatalogVersion,scopeVersion:moduleDeliveryScopeVersion,
    solutions:[...ordered],
    modules:backbone.modules.map(row=>({id:row.id,title:row.title,status:row.support.status,note:row.support.note})),
    blockers:[...backbone.blockers.map(row=>row.message),...(runtime==='php'&&(selected.has('payments')||selected.has('ecommerce'))
      ?['Confirm the existing payment gateway or scope a PHP-compatible checkout integration before accepting the online payment scope.']:[])],
    confirmations:[...backbone.missingInputs,'Current integrations and data ownership','Launch and rollback approval'],
  };
  const evidence=observation.evidence.map(row=>({label:websiteSignals[row.id],basis:row.basis})).sort((a,b)=>a.label.localeCompare(b.label)||a.basis.localeCompare(b.basis));
  const draft={
    businessName,category,source:{kind:observation.kind,label:observation.label,scope:observation.scope,evidence,notices:observation.notices},
    recipe,features,
  };
  const fingerprint=await sha256Hex(JSON.stringify([observation.fingerprint,draft]));
  return {...draft,version:`GF-${clientSourceRelease}-${fingerprint.slice(0,16)}`};
}
export type WebsiteImplementationPlan=Awaited<ReturnType<typeof buildWebsiteImplementationPlan>>;
export const websitePlanGroups=solutionGroups;
