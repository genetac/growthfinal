import {moduleDeliveryScopes,moduleDeliveryScope,bundledModuleSolutions} from '../lib/module-delivery-scopes.ts';
import {solutions} from '../lib/solution-catalog.ts';
import './helpers/alias-loader.mjs';
import {registerHooks,createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import {welcomeProposalOffers,validateWelcomeCart,toggleWelcomeCart,welcomeCoveredSolutions,recommendedWelcomeCart} from '../lib/welcome-catalog.ts';
import {selectedDemoScreen,demoMode} from '../presentation-demos/screens.mjs';
const reactUrl=pathToFileURL(createRequire(import.meta.url).resolve('react')).href;
registerHooks({
 resolve(specifier,context,next){if(specifier==='next/link')return {url:'test:welcome-link',shortCircuit:true};return next(specifier,context);},
 load(url,context,next){if(url==='test:welcome-link')return {format:'module',source:`import {createElement} from ${JSON.stringify(reactUrl)};export default function Link({children,...props}){return createElement('a',props,children);}`,shortCircuit:true};if(url.startsWith('file:')&&url.endsWith('.tsx'))return {format:'module',source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};return next(url,context);}
});
const {WelcomeExperience}=await import('../app/welcome/welcome-experience.tsx');
const {DeliveryTerms}=await import('../app/welcome/delivery-terms.tsx');
const {ModuleExplorer}=await import('../app/welcome/module-explorer.tsx');
const {ModuleAuditPanel}=await import('../app/admin/module-audit-panel.tsx');
const {ModuleScopeExplanation}=await import('../app/welcome/module-scope-explanation.tsx');
const {KitInclusion}=await import('../app/welcome/alma-kit-status.tsx');
const partner=welcomeProposalOffers.find(o=>o.key==='plan-partner');
const render=(Component,props)=>renderToStaticMarkup(React.createElement(Component,props));
test('the initial customer page explains delivery and keeps module previews closed',()=>{
 const html=render(WelcomeExperience,{offers:welcomeProposalOffers,catalogHash:'proposal',token:'',live:false});
 assert.match(html,/Delivery, handover and support/);assert.match(html,/A useful website/);assert.match(html,/See the 30-day agreement/);
 assert.match(html,/<details class="dg-exploration">/);assert.doesNotMatch(html,/<iframe|class="me-explorer"/);assert.doesNotMatch(html,/Alma\s*Chaab/i);
 assert.ok(html.indexOf('Delivery &amp; support')<html.indexOf('30-day agreement'));
});
test('both contract languages present the same four windows, split payments and support boundary',()=>{
 for(const language of ['en','lt']){
  const html=render(DeliveryTerms,{partner,chosen:[],onExplore:()=>{},initialLanguage:language});
  assert.match(html,new RegExp('lang="'+language+'"'));for(const days of ['1–5','6–15','16–23','24–30'])assert.ok(html.includes(days));
  assert.equal((html.match(/€1,249\.50 EUR/g)||[]).length,2);assert.match(html,/€2,499 EUR/);
  assert.match(html,language==='lt'?/nuo galutinio mokėjimo gavimo/:/from receipt of the final payment/);
  assert.match(html,language==='lt'?/dviejų kalendorinių mėnesių/:/two calendar months/);
 }
});
test('Broader kit explicitly includes partial foundations and prevents charging complete foundations twice',()=>{
 assert.equal(partner.amount,2499);assert.equal(partner.includedFoundationIds.length,23);assert.ok(partner.includedFoundationIds.includes('crm'));assert.ok(!partner.includedFoundationIds.includes('inventory'));
 const html=render(KitInclusion,{id:'crm',kit:partner});assert.match(html,/Existing foundation included in the €2,499 Broader kit/);assert.match(html,/extensions scoped separately/);
 assert.equal(render(KitInclusion,{id:'inventory',kit:partner}),'');
 assert.throws(()=>validateWelcomeCart(['plan-partner','restaurant-menu'],welcomeProposalOffers),/more than one/);
 assert.deepEqual(toggleWelcomeCart(['restaurant-menu'],'plan-partner',welcomeProposalOffers),['plan-partner']);
 assert.throws(()=>toggleWelcomeCart(['plan-partner'],'restaurant-menu',welcomeProposalOffers),/already included/);
 assert.equal(validateWelcomeCart(['plan-partner','pickup-delivery'],welcomeProposalOffers).length,2);
});
test('module preview screens cannot switch booking into pickup or expose the admin suite',()=>{
 assert.equal(selectedDemoScreen('#screen=editor'),'editor');assert.equal(selectedDemoScreen('#screen=admin'),'menu');
 for(const request of ['reserve-form','menu-reserve','menu-pickup','kitchen']){assert.equal(demoMode('pickup',request),'menu-pickup');assert.equal(demoMode('menu',request),'menu-reserve');assert.ok(['reserve-form','menu-reserve'].includes(demoMode('booking',request)));}
 const source=readFileSync(new URL('../presentation-demos/entry.jsx',import.meta.url),'utf8');assert.doesNotMatch(source,/setScreen|className="demo-nav"|<aside|<nav/);assert.match(source,/setSubmitted\(true\)/);assert.match(source,/addEventListener\('demo-order-created',done\)/);
 const explorer=readFileSync(new URL('../app/welcome/module-explorer.tsx',import.meta.url),'utf8');assert.doesNotMatch(explorer,/CRM demonstration view|almachaab1|Staff dashboard|Reservation \+ menu/);
});

test('a selected module starts with guidance and mounts no preview until requested',()=>{
 const html=render(ModuleExplorer,{offers:welcomeProposalOffers,chosen:[],selectedKey:'loyalty',onSelect:()=>{},onToggle:()=>{},disabled:false,choices:{voicePath:'managed',articleLanguages:['lt'],measurement:['ga4']},onChoices:()=>{}});
 assert.match(html,/DECIDE WHAT FITS BEFORE ADDING IT/);assert.match(html,/Preview this module/);assert.doesNotMatch(html,/<iframe/);
});

test('every module has finite inputs, completion work and traceable related services',()=>{
 assert.equal(moduleDeliveryScopes.length,61);assert.equal(new Set(moduleDeliveryScopes.map(s=>s.id)).size,61);
 for(const s of moduleDeliveryScopes){assert.ok(s.inputs.length>=3,s.id);assert.ok(s.willImplement.length>=4,s.id);assert.ok(s.checks.length>=3,s.id);assert.ok(s.existing.length>=2,s.id);assert.ok(s.scopeUnit.length>30,s.id);assert.ok(s.beyondUnit.length>20,s.id);assert.equal(new Set(s.relatedServices.map(r=>r.id)).size,s.relatedServices.length,s.id);for(const r of s.relatedServices){assert.ok(solutions.some(x=>x.id===r.id),r.id);assert.notEqual(r.id,s.id);assert.ok(r.when&&r.reason);}}
 const partial=moduleDeliveryScopes.filter(s=>s.coverage.presence==='partial');assert.equal(partial.length,16);
 for(const s of partial){assert.equal(s.willImplement.length,4,s.id);assert.equal(s.checks.length,4,s.id);assert.ok(s.relatedServices.length>=2,s.id);assert.match(s.completeWhen,/dependencies are satisfied/);}
});
test('all five module explanations and admin plans expose scope without mounting a preview',()=>{
 for(const s of moduleDeliveryScopes){for(const view of ['guide','preview','connections','coverage','acceptance','admin']){const html=render(ModuleScopeExplanation,{id:s.id,view,kit:partner,offers:welcomeProposalOffers,chosen:[partner]});assert.doesNotMatch(html,/<iframe|Alma\s*Chaab|1\$k|sourceSha256/);if(['guide','connections','coverage','admin'].includes(view))assert.ok(html.includes(render('p',{children:s.scopeUnit}).slice(3,-4)),s.id+':'+view);if(s.coverage.presence==='partial'&&view==='coverage'){assert.match(html,/Existing foundation included in the €2,499 Broader kit/);assert.match(html,/What we will add or finish/);assert.match(html,/Limits, extra work/);}}}
});
test('discovery is an included Core delivery service with dated research limits',()=>{
 const s=moduleDeliveryScope('public-research');assert.equal(s.coverage.presence,'service');const html=render(ModuleScopeExplanation,{id:s.id,view:'guide',kit:partner});assert.match(html,/five observed competitor profiles/);assert.match(html,/source links, observation dates and explicit unknowns/);assert.doesNotMatch(html,/Outside kit scope|Owner-approved scope<|Access to the selected existing systems/);assert.match(render(KitInclusion,{id:s.id,kit:partner}),/service is included in the €2,499 Broader kit/);
});
test('standard store, membership and care units cannot charge their bundled outputs twice',()=>{
 for(const [parent,children] of Object.entries(bundledModuleSolutions)){const offer=welcomeProposalOffers.find(o=>o.key===parent);for(const child of children){assert.ok(welcomeCoveredSolutions(offer).includes(child));assert.throws(()=>validateWelcomeCart([parent,child],welcomeProposalOffers),/more than one/);assert.deepEqual(toggleWelcomeCart([child],parent,welcomeProposalOffers),[parent]);assert.throws(()=>toggleWelcomeCart([parent],child,welcomeProposalOffers),/already included/);}}
 assert.throws(()=>toggleWelcomeCart(['plan-partner'],'restaurant-menu',welcomeProposalOffers),/already included/);
 for(const category of ['restaurant','gym','service business'])assert.ok(recommendedWelcomeCart(category,welcomeProposalOffers).length>0);
});

test('the full admin audit shows five stage assessments for every module without claiming executed acceptance',()=>{
 for(const s of moduleDeliveryScopes){const html=render(ModuleAuditPanel,{id:s.id});assert.equal((html.match(/class="ma-stage-status"/g)||[]).length,5,s.id);assert.match(html,/Target workflow/);assert.match(html,/executed module proof open/);assert.match(html,/Export all 61 module audits/);assert.doesNotMatch(html,/<iframe|Alma\s*Chaab/);}
});
test('connections show the selected module’s proposed workflow and authority',()=>{
 const html=render(ModuleScopeExplanation,{id:'appointments',view:'connections',kit:partner,offers:welcomeProposalOffers});assert.match(html,/Calendar availability/);assert.match(html,/Data authority/);assert.match(html,/daylight-saving/);assert.match(html,/Proposed workflow/);assert.doesNotMatch(html,/<iframe/);
});
