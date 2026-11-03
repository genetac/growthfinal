import test from 'node:test';
import assert from 'node:assert/strict';
import {KeywordResearchStore} from '../../../client-runtime-adapters/modules/keyword-research/store.ts';
import {api as kwApi} from '../../../client-runtime-adapters/modules/keyword-research/api.ts';
import {AdCampaignsStore} from '../../../client-runtime-adapters/modules/ad-campaigns/store.ts';
import {api as adApi} from '../../../client-runtime-adapters/modules/ad-campaigns/api.ts';
import {SiteAnalyticsStore} from '../../../client-runtime-adapters/modules/site-analytics/store.ts';
import {api as anApi} from '../../../client-runtime-adapters/modules/site-analytics/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';

test('keyword observations keep their method; measured values are never replaced by newer estimates; no data is unknown',async t=>{
 const f=packFixture(t,(db,x)=>new KeywordResearchStore(db,x),kwApi),staff=f.admin({owner:false});
 await f.ok(staff,{action:'save-keyword',id:'kirpykla',keyword:{phrase:'Kirpykla Kaune',locale:'lt-LT',intent:'local',cluster:'haircut',priority:3},revision:0});
 await f.ok(staff,{action:'observe',keywordId:'kirpykla',metric:'monthly-volume',value:880,method:'measured',source:'Search Console impressions Oct',observedOn:'2026-10-31'});
 await f.ok(staff,{action:'observe',keywordId:'kirpykla',metric:'monthly-volume',value:1300,method:'estimated',source:'Keyword tool',observedOn:'2026-11-02'});
 const k=(await f.query(staff,'report')).body.keywords[0];
 assert.equal(k.phrase,'kirpykla kaune');assert.deepEqual([k['monthly-volume'].value,k['monthly-volume'].label,k['monthly-volume:measured']],[1300,'estimate',880],'the estimate is labelled; the measured value is kept separately');
 assert.deepEqual(k.position,{value:null,label:'unknown'});assert.deepEqual((await f.query(staff,'clusters')).body.clusters,{haircut:{keywords:1,intents:{local:1}}});
});

test('a campaign goes live only after owner approval and with the platform ID; spend is compared with the budget',async t=>{
 const f=packFixture(t,(db,x)=>new AdCampaignsStore(db,x),adApi),owner=f.admin(),staff=f.admin({owner:false});
 await f.ok(staff,{action:'save-draft',id:'nov',campaign:{name:'November bookings',platform:'google-ads',objective:'Bookings',currency:'EUR',monthlyBudgetMinor:30000,startsOn:'2026-11-01',endsOn:'2026-11-30'},revision:0});
 assert.equal((await f.call(staff,{action:'move',id:'nov',state:'approved',revision:1})).status,403);
 await f.ok(owner,{action:'move',id:'nov',state:'approved',revision:1});
 assert.equal((await f.call(owner,{action:'move',id:'nov',state:'live',revision:2})).status,409,'live needs the platform campaign ID');
 await f.ok(owner,{action:'move',id:'nov',state:'live',revision:2,providerCampaignId:'1234567890'});
 await f.ok(staff,{action:'record-spend',campaignId:'nov',onDate:'2026-11-02',spendMinor:1200,clicks:40,conversions:3,source:'Google Ads daily report'});
 let c=(await f.query(staff,'list',{month:'2026-11'})).body.campaigns[0];assert.deepEqual([c.spendMinor,c.conversions,c.costPerConversionMinor,c.overBudget],[1200,3,400,false]);
 await f.ok(staff,{action:'record-spend',campaignId:'nov',onDate:'2026-11-03',spendMinor:29000,source:'Google Ads daily report'});
 c=(await f.query(staff,'list',{month:'2026-11'})).body.campaigns[0];assert.deepEqual([c.overBudget,c.conversions,c.costPerConversionMinor],[true,null,null],'one day without measured conversions makes the month unknown');
 assert.deepEqual((await f.query(staff,'history',{id:'nov'})).body.events.map(e=>e.event),['drafted','approved','live']);
});

test('analytics counts consented, allow-listed events once per ID and reports uncollected days as unknown',async t=>{
 let clock='2026-11-02T10:00:00.000Z';const f=packFixture(t,(db,x)=>new SiteAnalyticsStore(db,x),anApi,{clock:()=>clock}),owner=f.admin(),pub=f.pub();
 await f.ok(owner,{action:'configure',settings:{events:['pageview','booking_done'],goals:{Bookings:'booking_done'},collecting:true}});
 const ev=(id,extra={})=>({action:'track',event:'pageview',path:'/services?ref=x',consent:true,eventId:id,source:'Google',medium:'cpc',campaign:'nov',...extra});
 assert.deepEqual(await f.ok(pub,ev('e1')),{recorded:true});assert.deepEqual(await f.ok(pub,ev('e1')),{recorded:false,reason:'duplicate'});
 assert.deepEqual(await f.ok(pub,ev('e2',{consent:false})),{recorded:false,reason:'no-consent'});assert.deepEqual(await f.ok(pub,ev('e3',{event:'scroll'})),{recorded:false,reason:'not-allowed'});
 await f.ok(pub,ev('e4',{event:'booking_done'}));
 clock='2026-11-03T10:00:00.000Z';await f.ok(owner,{action:'configure',settings:{events:['pageview','booking_done'],goals:{Bookings:'booking_done'},collecting:false}});
 const r=(await f.query(owner,'report',{from:'2026-11-01',to:'2026-11-03'})).body;
 assert.deepEqual(r.days.map(d=>[d.day,d.covered,d.events.pageview,d.goals.Bookings]),[['2026-11-01',false,null,null],['2026-11-02',true,1,1],['2026-11-03',false,null,null]]);
 assert.equal(r.unknownDays,2);assert.deepEqual(r.sources,[{source:'google',medium:'cpc',campaign:'nov',events:2}]);
 assert.deepEqual((await f.query(owner,'pages',{from:'2026-11-01',to:'2026-11-03'})).body.pages,[{path:'/services',events:2}],'query strings are not stored');
 assert.match((await f.query(owner,'snippet',{origin:'https://client.test'})).body.snippet,/growthAnalyticsConsent/);
});
