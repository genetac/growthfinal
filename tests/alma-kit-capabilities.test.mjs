import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {solutions} from '../lib/solution-catalog.ts';
import {moduleCategories} from '../lib/module-presentation.ts';
import {backboneModules} from '../lib/client-backbone.ts';
import {almaCapability,almaCatalogCoverage,almaReferenceModules} from '../lib/alma-kit-capabilities.ts';
import {almaReviewReference} from '../lib/alma-review-reference.ts';

test('Alma coverage preserves all categories and distinguishes code, services, missing work and excluded scope',()=>{
 assert.deepEqual(moduleCategories.map(c=>c.id),['visibility','website','sales','messaging','commerce','members','team','automation','care']);
 // Revision 2026-12-09: the furniture-workshop solution (workshop pack) makes 62 catalog areas.
 assert.equal(almaCatalogCoverage.length,62);assert.deepEqual(almaCatalogCoverage.map(c=>c.id),solutions.map(s=>s.id));
 assert.equal(new Set(almaCatalogCoverage.map(c=>c.id)).size,62);assert.ok(almaCatalogCoverage.every(c=>c.liveVerified===false));
 assert.equal(almaCapability('restaurant-menu').presence,'in-kit');assert.equal(almaCapability('inventory').presence,'not-in-kit');
 assert.equal(almaCapability('hosting').presence,'service');assert.equal(almaCapability('voice-receptionist').presence,'outside-scope');
 assert.match(almaCapability('inventory').note,/sold-out flag/);assert.throws(()=>almaCapability('fabricated-feature'));
});
test('Node/PHP differences and bounded restaurant features cannot become full generic integrations',()=>{
 const payment=almaCapability('payments');assert.equal(payment.presence,'partial');assert.equal(payment.node,'source-present');assert.equal(payment.php,'adapter-required');
 assert.equal(almaCapability('crm').presence,'partial');assert.match(almaCapability('crm').remaining.join(' '),/blocked.*consent/);
 assert.match(almaCapability('table-reservations').remaining.join(' '),/no automatic table-capacity/);
 assert.equal(almaCapability('member-mobile').presence,'not-in-kit');assert.match(almaCapability('member-mobile').note,/not native/);
 assert.match(almaCapability('loyalty').note,/disabled by default/);
});
test('all 13 reference modules map to known foundations without inventing extra orderable catalog items',()=>{
 assert.equal(almaReferenceModules.length,13);assert.equal(new Set(almaReferenceModules.map(c=>c.id)).size,13);
 for(const row of almaReferenceModules){assert.ok(moduleCategories.some(c=>c.id===row.group));for(const id of row.moduleIds)assert.ok(backboneModules.some(m=>m.id===id));for(const id of row.solutionIds)assert.ok(solutions.some(s=>s.id===id));}
 assert.equal(almaReferenceModules.find(r=>r.id==='ai-assist').catalog,'not-listed');
 assert.equal(almaReferenceModules.find(r=>r.id==='kitchen').catalog,'bundled');
 assert.equal(almaReferenceModules.find(r=>r.id==='tracking').catalog,'bundled');
 assert.equal(almaReferenceModules.find(r=>r.id==='messaging').catalog,'bundled');
});
test('the complete review keeps all four supplied sources, explicit exclusions and unsupported valuations',()=>{
 assert.deepEqual(almaReviewReference.reviews.map(r=>r.name),['Grok','Google Gemini','Lovable','Base44']);
 assert.equal(almaReviewReference.aiOsAutomationIncluded,false);assert.equal(almaReviewReference.pricingChanged,false);assert.equal(almaReviewReference.liveVerified,false);
 assert.equal(almaReviewReference.claims.length,11);assert.equal(almaReviewReference.provenance.length,2);
 assert.ok(almaReviewReference.provenance.every(r=>/^[a-f0-9]{64}$/.test(r.sha256)));
 for(const row of almaReviewReference.claims)assert.ok(row.evidence.length>0);
 for(const file of ['app/welcome/module-explorer.tsx','app/welcome/alma-kit-status.tsx','lib/alma-kit-capabilities.ts'])assert.doesNotMatch(readFileSync(new URL('../'+file,import.meta.url),'utf8'),/almaReviewReference|from ['"].*alma-review-reference/);
 assert.match(readFileSync(new URL('../app/admin/alma-kit-readiness.tsx',import.meta.url),'utf8'),/import type \{AlmaReviewReference\}/);
});
