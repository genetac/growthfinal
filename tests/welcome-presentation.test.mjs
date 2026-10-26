import './helpers/alias-loader.mjs';
import {registerHooks,createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import {welcomeProposalOffers,validateWelcomeCart,toggleWelcomeCart} from '../lib/welcome-catalog.ts';
import {selectedDemoScreen,demoMode} from '../presentation-demos/screens.mjs';
const reactUrl=pathToFileURL(createRequire(import.meta.url).resolve('react')).href;
registerHooks({
 resolve(specifier,context,next){if(specifier==='next/link')return {url:'test:welcome-link',shortCircuit:true};return next(specifier,context);},
 load(url,context,next){if(url==='test:welcome-link')return {format:'module',source:`import {createElement} from ${JSON.stringify(reactUrl)};export default function Link({children,...props}){return createElement('a',props,children);}`,shortCircuit:true};if(url.startsWith('file:')&&url.endsWith('.tsx'))return {format:'module',source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};return next(url,context);}
});
const {WelcomeExperience}=await import('../app/welcome/welcome-experience.tsx');
const {DeliveryTerms}=await import('../app/welcome/delivery-terms.tsx');
const {ModuleExplorer}=await import('../app/welcome/module-explorer.tsx');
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
