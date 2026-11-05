import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const campaign={name:'Autumn brunch',platform:'google-ads',objective:'Table bookings',audience:'Vilnius 5 km',landingPage:'https://alma.example/brunch',currency:'EUR',monthlyBudgetMinor:30000,startsOn:'2026-11-01',endsOn:'2026-11-30'};
test('PHP ad plans need owner approval and the platform campaign ID to go live, record each spend line once and keep unknown conversions unknown',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-draft',id:'autumn',campaign,revision:0}},
  {as:'staff',body:{action:'save-draft',id:'autumn',campaign:{...campaign,monthlyBudgetMinor:35000},revision:1}},
  {as:'staff',body:{action:'move',id:'autumn',state:'approved',revision:2}},
  {as:'owner',body:{action:'move',id:'autumn',state:'approved',revision:2}},
  {as:'staff',body:{action:'save-draft',id:'autumn',campaign,revision:3}},
  {as:'owner',body:{action:'move',id:'autumn',state:'live',revision:3}},
  {as:'owner',body:{action:'move',id:'autumn',state:'live',revision:3,providerCampaignId:'123-456-7890'}},
  {as:'staff',body:{action:'record-spend',campaignId:'autumn',onDate:'2026-11-02',spendMinor:12000,impressions:5400,clicks:210,conversions:12,source:'Google Ads daily report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'autumn',onDate:'2026-11-03',spendMinor:9000,impressions:4100,clicks:150,conversions:7,source:'Google Ads daily report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'autumn',onDate:'2026-11-03',spendMinor:9000,source:'Google Ads daily report'}},
  {as:'staff',query:{query:'list',month:'2026-11'}},
  {as:'staff',body:{action:'record-spend',campaignId:'autumn',onDate:'2026-11-04',spendMinor:16000,conversions:'',source:'Invoice 2026-11'}},
  {as:'staff',query:{query:'list',month:'2026-11'}},
  {as:'staff',body:{action:'move',id:'autumn',state:'paused',revision:4}},
  {as:'owner',body:{action:'move',id:'autumn',state:'live',revision:5}},
  {as:'staff',body:{action:'move',id:'autumn',state:'ended',revision:6}},
  {as:'staff',body:{action:'save-draft',id:'spring',campaign:{...campaign,name:'Spring',platform:'meta-ads',currency:'JPY',monthlyBudgetMinor:50000,startsOn:'',endsOn:''},revision:0}},
  {as:'staff',query:{query:'list'}},
  {as:'staff',query:{query:'history',id:'autumn'}},
 ];
 const {node,php}=await parity('ad-campaigns',steps,['UPDATE ad_spend SET spend_minor=1','DELETE FROM ad_events']);
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].body.code,'forbidden');assert.equal(node[4].body.code,'invalid_state','an approved plan is changed only after going back to draft');
 assert.equal(node[5].body.code,'invalid_state','live needs the platform campaign ID');assert.equal(node[9].body.code,'conflict');
 const nov=node[10].body.campaigns[0];assert.deepEqual([nov.spendMinor,nov.conversions,nov.costPerConversionMinor,nov.overBudget],[21000,19,1105,false]);
 const later=node[12].body.campaigns[0];assert.deepEqual([later.spendMinor,later.conversions,later.costPerConversionMinor,later.overBudget],[37000,null,null,true],'one line without conversions makes cost per result unknown');
 assert.deepEqual(node[18].body.events.map(e=>e.event),['drafted','edited','approved','live','paused','live','ended']);
 assert.match(String(php[php.length-1].sqlError),/append_only/);assert.match(String(php[php.length-2].sqlError),/append_only/);
});
