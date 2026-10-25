import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { dossierWorkspaceFixture } from './helpers/dossier-workspace-fixture.mjs';
import { dossierComparisonRows, dossierSections, dossierNextFocus, safeDossierUrl } from '../lib/dossier-workspace-model.ts';
import { browserRequestId } from '../lib/browser-request-id.ts';
import { integrationPresentation } from '../lib/settings-presentation.ts';

mkdirSync('node_modules/.cache',{recursive:true});
const directory=mkdtempSync(join(process.cwd(),'node_modules/.cache/dossier-design-')),entry=join(directory,'view.mjs');
await build({entryPoints:['app/dossier/dossier-view.tsx'],bundle:true,platform:'node',format:'esm',outfile:entry,external:['react','react/jsx-runtime']});
const {DossierView}=await import(pathToFileURL(entry).href),fixture=await dossierWorkspaceFixture(),data=fixture.data;
const render=(initialSection,custom=data)=>renderToStaticMarkup(createElement(DossierView,{data:custom,initialSection,onRefresh:()=>{},onRescan:()=>{},onAnalyze:()=>{}}));
test.after(()=>rmSync(directory,{recursive:true,force:true}));

test('the dossier opens with horizontal categories and one readable business panel',()=>{
  const html=render('identity'),sections=dossierSections(data);
  assert.equal(sections.length,11);assert.equal((html.match(/data-testid="dossier-section-/g)||[]).length,11);
  assert.equal((html.match(/role="tabpanel"/g)||[]).length,1);
  assert.equal((html.match(/aria-selected="true"/g)||[]).length,1);
  assert.match(html,/role="tablist"/);assert.ok(!html.includes('Filter competitor listings'));
  assert.match(html,/Google rating/);assert.match(html,/4\.5/);assert.match(html,/Export dossier/);
});
test('comparison rows retain distinct branches, mixed ratings and unknown values without inventing search ratings',()=>{
  const rows=dossierComparisonRows(data);assert.equal(rows.length,3);
  assert.ok(rows.some(row=>row.name==='Harbor Table'&&row.rating===4.9));assert.ok(rows.some(row=>row.rating===3.8));assert.ok(rows.some(row=>row.rating===null&&row.reviewCount===null));
  const copy=structuredClone(data);copy.areaObservations.push(copy.areaObservations[0]);assert.equal(dossierComparisonRows(copy).length,3);
  copy.presentation.competitors.push({name:'Search-only candidate',position:'Observed at result 1',url:'https://search.example/',sourceUrl:'https://search.example/',query:'restaurants',capturedAt:'2026-10-22T08:00:00Z',evidenceState:'observed'});
  const extra=dossierComparisonRows(copy).find(row=>row.name==='Search-only candidate');assert.equal(extra.rating,null);assert.equal(extra.reviewCount,null);
  const html=render('competitors');assert.match(html,/<table/);assert.match(html,/Garden Kitchen/);assert.match(html,/4\.9/);assert.match(html,/3\.8/);assert.match(html,/Selected business/);
});
test('keyword opportunities render as ideas with explicit unmeasured demand, while the full source plans remain available',()=>{
  const html=render('keywords');assert.ok(data.zeroBudgetPlan.keywords.length>1);assert.match(html,/Unmeasured/);assert.match(html,/planning heuristic/);assert.ok(html.includes(data.zeroBudgetPlan.keywords[0].keyword.replaceAll('&','&amp;')));
  const section=dossierSections(data).find(row=>row.id==='keywords');assert.equal(section.tone,'planned');assert.equal(section.status,'Ideas ready');
  assert.equal(dossierSections(data).find(row=>row.id==='website').tone,'observed');
});
test('every section renders from a real research/plan/dossier fixture without creating new jobs, scans or artifacts',()=>{
  const before=fixture.counts();for(const section of dossierSections(data)){const html=render(section.id);assert.match(html,/aria-selected="true"/);assert.ok(html.length>1000,section.id);}
  assert.deepEqual(fixture.counts(),before);
});
test('untrusted text and executable source URLs cannot become active content in the redesigned view',()=>{
  const copy=structuredClone(data);copy.presentation.identity.name='<img src=x onerror=alert(1)>';copy.presentation.identity.website='javascript:alert(1)';copy.presentation.identity.mapsUrl='https://user:secret@example.com/';
  const html=render('identity',copy);assert.ok(!html.includes('<img src=x'));assert.ok(!html.includes('href="javascript:'));assert.ok(!html.includes('href="https://user:secret@'));assert.match(html,/&lt;img/);
  for(const url of ['javascript:alert(1)','data:text/html,bad','https://user:secret@example.com/'])assert.equal(safeDossierUrl(url),'');
});
test('missing website evidence and stale compiler binding cannot appear as a completed audit or current compiled plan',()=>{
  const copy=structuredClone(data);copy.presentation.pages=[];copy.presentation.metadata.scanId='';copy.researchStatus='queued';copy.progress={...copy.progress,state:'queued',active:true,needsAttention:false};copy.compilerBinding.status='requires-refresh';
  const sections=dossierSections(copy);assert.equal(sections.find(row=>row.id==='website').status,'Collecting');assert.equal(sections.find(row=>row.id==='plan').tone,'attention');
  assert.equal(dossierNextFocus(copy).section,'research');copy.researchStatus='partial';copy.progress={...copy.progress,state:'partial',active:false,needsAttention:false};copy.presentation.identity.website='';assert.equal(dossierNextFocus(copy).section,'identity');
});
test('research can allocate valid request IDs when the HTTP browser has getRandomValues but no randomUUID',()=>{
  const source={getRandomValues:bytes=>{bytes.fill(255);return bytes;}};
  assert.equal(browserRequestId(source),'ffffffff-ffff-4fff-bfff-ffffffffffff');
  assert.equal(new Set(Array.from({length:100},()=>browserRequestId())).size,100);
});
test('settings never equates a built-in browser catalog entry with a configured or reachable collector',async()=>{
  const {integrationStates}=await import('../lib/providers.ts');
  const catalog=integrationStates(),browser=catalog.find(row=>row.id==='chrome-collector');
  assert.equal(browser.builtIn,true);
  assert.equal(integrationPresentation(browser,{configured:false,provider:'unconfigured',detail:''}).label,'Browser collector not configured');
  assert.equal(integrationPresentation(browser,{configured:true,provider:'growth-os-browser',reachable:false,detail:''}).ready,false);
  assert.equal(integrationPresentation(browser,{configured:true,provider:'growth-os-browser',reachable:true,detail:''}).label,'Collector reachable');
  assert.equal(integrationPresentation(catalog.find(row=>row.id==='website-scraper'),null).label,'Included');
  assert.equal(integrationPresentation({...browser,id:'external',builtIn:false,configured:false},null).label,'Not configured');
});
