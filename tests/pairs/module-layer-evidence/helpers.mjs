import {moduleLayerPlan} from '../../../lib/module-layer-review.ts';
import {normalizeModuleLayerCheck} from '../../../lib/module-layer-evidence.ts';
export const now='2026-11-03T12:00:00.000Z';
export function sample(overrides={}){
 const plan=moduleLayerPlan('crm');return {moduleId:plan.id,layerId:'data',layerPlanVersion:plan.layerPlanVersion,scopeVersion:plan.scopeVersion,contractVersion:plan.contractVersion,solutionCatalogVersion:plan.solutionCatalogVersion,runbookSourceSha256:plan.runbookSourceSha256,result:'passed',kind:'controlled',runtime:'node',build:'abc123',configuration:'config-1',system:'isolated fixture',observedAt:'2026-11-03T10:00:00.000Z',sourceReference:'test-run:123',providerReference:'',actual:'record saved',exceptions:'',failureOwner:'operator',recheckAfter:'',...overrides};
}
export function event(revision,overrides={}){return {id:'event-'+revision,type:'module-layer-check',revision,actor:'operator',at:now,payload:{...normalizeModuleLayerCheck(sample(overrides),now),businessId:'business-a'}};}
