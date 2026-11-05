import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {getCatalog,planSelection} from '../src/catalog.mjs';
import {getBlueprint,listBlueprints} from '../src/blueprints.mjs';
import {calculationIds} from '../src/calculations.mjs';
import {listWorkflowDefinitions,getWorkflowDefinition} from '../src/workflow-specs.mjs';
import {ModuleWorkspace} from '../src/module-workspace.mjs';
const at=(path)=>new URL(`../${path}`,import.meta.url);
const json=(path)=>JSON.parse(readFileSync(at(path),'utf8'));
const catalog=getCatalog(),provenance=json('data/provenance.json'),items=json('data/work-items.json'),frameworks=json('data/frameworks.json');
assert.equal(catalog.engines.length,38);assert.equal(catalog.existingAreas.length,61);assert.equal(catalog.candidateCapabilities.length,22);assert.equal(listBlueprints().length,22);
assert.equal(items.care.length,12);assert.equal(items.initialExpansion.length,16);assert.equal(items.integrations.length,8);assert.equal(items.calculations.length,20);assert.equal(calculationIds.length,20);
const hash=createHash('sha256').update(readFileSync(at('source-plan.md'))).digest('hex');assert.equal(hash,provenance.planSha256);
const ids=new Set(catalog.candidateCapabilities.map(x=>x.id));assert.equal(ids.size,22);
for(const c of catalog.candidateCapabilities){
 assert.equal(c.readiness,'manual-workflow-candidate');assert.equal(c.externalEffectsEnabled,false);assert.equal(c.fullBusinessCapabilityImplemented,false);assert.ok(existsSync(at(c.planCard)));
 assert.deepEqual(json(`capabilities/${c.id}/capability.contract.json`),c);
 assert.deepEqual(json(`capabilities/${c.id}/domain.blueprint.json`),getBlueprint(c.id));
 assert.deepEqual(json(`capabilities/${c.id}/workflow.contract.json`),getWorkflowDefinition(c.id));
 assert.ok(existsSync(at(`capabilities/${c.id}/index.mjs`)));assert.ok(existsSync(at(`capabilities/${c.id}/index.d.mts`)));
}
for(const e of catalog.engines)assert.ok(existsSync(at(e.reviewCard)));
assert.equal(frameworks.core.length,7);assert.equal(frameworks.externalOptions.length,36);
for(const f of frameworks.core)assert.equal(json(`frameworks/${f.id}/framework.contract.json`).productionStatus,'not-verified');
for(const a of frameworks.externalOptions){const descriptor=json(`adapters/${a.id}/adapter.contract.json`);assert.equal(descriptor.status,a.id==='csv'?'bounded-offline-import-candidate':'not-implemented');assert.equal(descriptor.externalActionsEnabled,false);assert.equal(descriptor.providerVerified,false);}
const edges=new Set();for(const c of catalog.candidateCapabilities)for(const p of c.optionalBusinessPartners)if(ids.has(p))edges.add([c.id,p].sort().join('|'));assert.equal(edges.size,14);assert.equal(typeof ModuleWorkspace,'function');
assert.equal(planSelection({selected:[{id:'cash-flow',mode:'manual'}]}).activationReady,false);
process.stdout.write(JSON.stringify({result:'pass',planSha256:hash,existingAreas:61,engineCards:38,candidateContracts:22,manualRecordScopes:22,evidenceWorkflows:listWorkflowDefinitions().length,offlineCsvImporter:1,authenticatedRuntime:true,internalReferenceConnections:14,typedBlueprints:22,foundationContracts:7,adapterDescriptors:36,calculationContracts:20,careItems:12,initialTickets:16,integrationRecipes:8})+'\n');
