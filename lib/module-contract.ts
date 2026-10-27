/** Shared, bounded delivery projection. Static scope is never proof of installation. */
import {compileSolutionScope,solutions} from './solution-catalog.ts';
import {moduleDeliveryScope} from './module-delivery-scopes.ts';
import {moduleReviewBlueprints} from './module-review-blueprints.ts';
export const moduleContractVersion='2026-10-27.1';
export const deferredModuleIds=['voice-receptionist','back-office-ai','campaign-ai','ai-budgets','workflow-automation','data-sync'];
export const presetRequiredModuleIds=['field-service','check-in','member-mobile'];
export function moduleContract(id:string){
 const s=moduleDeliveryScope(id),b=moduleReviewBlueprints[id];
 return {id,title:s.title,version:moduleContractVersion,scopeVersion:s.version,unit:s.scopeUnit,inputs:s.inputs,work:s.willImplement,existing:s.existing,exclusions:s.beyondUnit,dependencies:s.relatedServices,flow:b.flow,authority:b.authority,criticalCase:b.criticalCase,nextBuild:b.nextBuild,runtime:s.runtime,coverage:s.coverage,
  checks:[...new Set([...s.checks,b.criticalCase])].map((expected,i)=>({id:'check-'+String(i+1).padStart(2,'0'),expected})),
  recheckTriggers:['Scope or contract version changes','Build, configuration or runtime changes','Provider/API/permissions change','Dependency, source authority or recovery procedure changes'],
  requiresProviderEvidence:['advertising','esign','payments','invoicing','transactional-email','email-marketing','sms-marketing','whatsapp','point-of-sale','door-access','payroll','accounting'].includes(id),deferred:deferredModuleIds.includes(id),presetRequired:presetRequiredModuleIds.includes(id),
  quoteGate:presetRequiredModuleIds.includes(id)?'Working compatible preset and delivery capacity must be evidenced; otherwise new development requires a quote.':'Confirm compatible runtime, finite scope and delivery capacity before accepting the configuration price.',
  acceptanceBoundary:'Defined checks are planned work. Source availability, sample previews and an operator note do not prove live installation or client acceptance.'};
}
/** Enrich new presentations only. Retained immutable client shares are untouched. */
export function projectSolutionScope(...args:Parameters<typeof compileSolutionScope>){return compileSolutionScope(...args).map(row=>{const contract=moduleContract(row.id);return {...row,needs:contract.inputs,acceptance:contract.checks.map(c=>c.expected).join(' '),contract};});}
export function moduleTransferAssessment(id:string){const c=moduleContract(id),presence=c.coverage.presence,engine=solutions.find(s=>s.id===id)?.delivery==='engine';
 const kind=c.deferred?'Reference only':presence==='service'?'Delivery procedure':presence==='in-kit'?'Kit source foundation':presence==='partial'?'Partial kit foundation':engine?'Engine source · client adaptation':'Separate implementation';
 return {id,title:c.title,kind,contractVersion:c.version,existing:c.existing,sourceAvailable:engine||['in-kit','partial'].includes(presence),transferReady:false as const,
  next:c.deferred?'Excluded from the current AI OS rollout.':c.nextBuild,
  gates:[c.quoteGate,'Client identity, branding, data and permissions are configured independently.','Chosen runtime, actual task, denied/failure/recovery paths and handover require dated evidence.','Source/provider acceptance and client approval remain separate.'],
  scope:c.unit,presetRequired:c.presetRequired,runtime:c.runtime};}
