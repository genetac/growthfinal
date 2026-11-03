import test from 'node:test';
import assert from 'node:assert/strict';
import {KeywordResearchStore} from '../../../client-runtime-adapters/modules/keyword-research/store.ts';
import {api as kwApi} from '../../../client-runtime-adapters/modules/keyword-research/api.ts';
import {AdCampaignsStore} from '../../../client-runtime-adapters/modules/ad-campaigns/store.ts';
import {api as adApi} from '../../../client-runtime-adapters/modules/ad-campaigns/api.ts';
import {SiteAnalyticsStore} from '../../../client-runtime-adapters/modules/site-analytics/store.ts';
import {api as anApi} from '../../../client-runtime-adapters/modules/site-analytics/api.ts';
import {packFixture} from '../../helpers/module-pack.mjs';

test('unlabelled, future and duplicate data, unapproved edits and identifying analytics fields are refused',async t=>{
 const k=packFixture(t,(db,x)=>new KeywordResearchStore(db,x),kwApi),ks=k.admin({owner:false});
 await k.ok(ks,{action:'save-keyword',id:'a',keyword:{phrase:'Hair salon',locale:'en',intent:'local'},revision:0});
 assert.equal((await k.call(ks,{action:'save-keyword',id:'b',keyword:{phrase:'hair salon',locale:'en',intent:'local'},revision:0})).status,409);
 for(const b of [{method:'guessed'},{method:undefined},{source:''},{observedOn:'2027-01-01'},{value:-1},{metric:'traffic'}])
  assert.equal((await k.call(ks,{action:'observe',keywordId:'a',metric:'clicks',value:1,method:'measured',source:'GSC',observedOn:'2026-11-01',...b})).status,400,JSON.stringify(b));
 await k.ok(ks,{action:'observe',keywordId:'a',metric:'clicks',value:4,method:'measured',source:'GSC',observedOn:'2026-11-01'});
 assert.throws(()=>k.db.exec('UPDATE kw_observations SET value=1'),/append_only/,'observations are history');
 const a=packFixture(t,(db,x)=>new AdCampaignsStore(db,x),adApi),ao=a.admin();
 await a.ok(ao,{action:'save-draft',id:'c',campaign:{name:'C',platform:'meta-ads',objective:'Leads',currency:'EUR',monthlyBudgetMinor:1000},revision:0});
 assert.equal((await a.call(ao,{action:'record-spend',campaignId:'c',onDate:'2026-11-02',spendMinor:1,source:'x'})).body.code,'invalid_state','no spend before it ran');
 await a.ok(ao,{action:'move',id:'c',state:'approved',revision:1});
 assert.equal((await a.call(ao,{action:'save-draft',id:'c',campaign:{name:'C',platform:'meta-ads',objective:'Leads',currency:'EUR',monthlyBudgetMinor:99999},revision:2})).body.code,'invalid_state','an approved budget cannot be edited without re-approval');
 await a.ok(ao,{action:'move',id:'c',state:'live',revision:2,providerCampaignId:'m-1'});await a.ok(ao,{action:'record-spend',campaignId:'c',onDate:'2026-11-02',spendMinor:100,source:'Meta report'});
 assert.equal((await a.call(ao,{action:'record-spend',campaignId:'c',onDate:'2026-11-02',spendMinor:100,source:'Meta report'})).status,409,'a report line is recorded once');
 assert.equal((await a.call(ao,{action:'move',id:'c',state:'draft',revision:3})).body.code,'invalid_state','a live campaign must be paused or ended');
 const n=packFixture(t,(db,x)=>new SiteAnalyticsStore(db,x),anApi),no=n.admin(),pub=n.pub();
 assert.deepEqual(await n.ok(pub,{action:'track',event:'pageview',path:'/',consent:true,eventId:'x1'}),{recorded:false,reason:'not-collecting'});
 await n.ok(no,{action:'configure',settings:{events:['pageview'],goals:{},collecting:true}});
 for(const extra of [{ip:'1.2.3.4'},{userAgent:'x'},{email:'a@b.cd'},{userId:'u1'}])assert.equal((await n.call(pub,{action:'track',event:'pageview',path:'/',consent:true,eventId:'x2',...extra})).status,400,Object.keys(extra)[0]+' is refused');
 assert.equal((await n.call(pub,{action:'track',event:'pageview',path:'https://evil.test/x',consent:true,eventId:'x3'})).status,400);
 assert.equal((await n.call(no,{action:'configure',settings:{events:['pageview'],goals:{Sales:'purchase'},collecting:true}})).status,400,'goals must name allowed events');
 assert.equal((await n.call(n.admin({owner:false}),{action:'configure',settings:{events:['x'],collecting:true}})).status,403);
 assert.equal(n.db.prepare("SELECT count(*) n FROM sqlite_master WHERE sql LIKE '%ip%address%' OR sql LIKE '%user_agent%'").get().n,0,'no column can hold an IP or user agent');
});
