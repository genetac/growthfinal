import './helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync}from'node:fs';import{createHash}from'node:crypto';
import {solutions}from'../lib/solution-catalog.ts';
import {moduleReviews,moduleReviewSummary,referenceOnlyModules}from'../lib/module-review.ts';
import {moduleViews,readModuleLocation,moduleLocationHref}from'../lib/module-navigation.ts';

test('all 61 modules have five distinct audited stages and explicit evidence boundaries',()=>{
 assert.equal(moduleReviews.length,61);assert.deepEqual(moduleReviews.map(r=>r.id),solutions.map(s=>s.id));assert.equal(moduleReviewSummary.stages,305);assert.equal(moduleReviewSummary.genericGuides,43);
 for(const r of moduleReviews){assert.deepEqual(r.stages.map(s=>s.id),moduleViews.map(v=>v[0]));assert.ok(r.blueprint.flow.length>=3,r.id);assert.ok(r.blueprint.authority.length>30,r.id);assert.ok(r.blueprint.criticalCase.length>50,r.id);assert.ok(r.blueprint.nextBuild.length>50,r.id);for(const s of r.stages)assert.ok(s.observed&&s.next&&s.doneWhen&&s.owner,r.id);assert.match(r.boundary,/do not certify/);assert.match(r.stages[4].status,/proof open/);}
 assert.equal(moduleReviews.filter(r=>r.presetEvidenceMissing).length,3);assert.equal(moduleReviews.filter(r=>r.previewKind==='Related foundation sample').length,3);assert.equal(moduleReviews.filter(r=>r.previewKind==='Text implementation walkthrough').length,47);
});
test('305 roadmap tickets form a complete acyclic plan without activating the deferred AI OS layer',()=>{
 const tickets=moduleReviews.flatMap(r=>r.roadmap),byId=new Map(tickets.map(t=>[t.id,t]));assert.equal(tickets.length,305);assert.equal(byId.size,305);const seen=new Set(),active=new Set();function visit(id){if(seen.has(id))return;assert.ok(!active.has(id),'Cycle at '+id);active.add(id);const t=byId.get(id);assert.ok(t,id);for(const dep of t.dependsOn)visit(dep);active.delete(id);seen.add(id);}for(const t of tickets){assert.ok(['planned','reference-only'].includes(t.status));visit(t.id);}for(const r of moduleReviews)if(referenceOnlyModules.includes(r.id))assert.ok(r.roadmap.every(t=>t.status==='reference-only'));assert.equal(seen.size,305);
});
test('module links preserve the offer query and restore only known modules/views',()=>{
 const href='https://example.test/welcome?offer=synthetic-offer&other=kept#old-section';for(const s of solutions)for(const [view]of moduleViews){const path=moduleLocationHref(href,s.id,view);assert.ok(path.startsWith('/welcome?offer=synthetic-offer&other=kept#'));assert.deepEqual(readModuleLocation('https://example.test'+path),{id:s.id,view});}
 assert.equal(readModuleLocation('https://example.test/welcome#module=unknown'),null);assert.equal(readModuleLocation('not a URL'),null);assert.deepEqual(readModuleLocation('https://example.test/welcome#module=crm&view=untrusted'),{id:'crm',view:'guide'});assert.throws(()=>moduleLocationHref(href,'unknown'));assert.throws(()=>moduleLocationHref(href,'crm','execute-provider'));
});
test('generated audit has every module and valid immutable-source entry hashes',()=>{
 const a=JSON.parse(readFileSync('docs/current/MODULE-AUDIT.json','utf8'));assert.equal(a.modules.length,61);assert.equal(a.summary.stages,305);assert.equal(a.summary.tickets,305);assert.equal(a.kitSourceIndex.length,71);for(const e of a.sourceIndex){assert.ok(existsSync(e.path),e.path);assert.equal(createHash('sha256').update(readFileSync(e.path)).digest('hex'),e.sha256,e.path);}for(const r of a.modules){assert.equal(r.stages.length,5);assert.equal(r.roadmap.length,5);for(const ref of r.sourceEvidence.repository)assert.ok(ref?.path&&ref?.sha256,r.id);for(const e of r.sourceEvidence.kit)assert.ok(['node','php'].includes(e.runtime)&&e.sha256&&e.archiveSha256);}
});
