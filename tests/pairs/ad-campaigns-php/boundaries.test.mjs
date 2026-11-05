import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';

const campaign={name:'Autumn',platform:'google-ads',objective:'Bookings',currency:'EUR',monthlyBudgetMinor:30000};
test('PHP ad plans refuse bad drafts, skipped approvals, spend before running and bad report lines as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'save-draft',id:'Bad ID',campaign,revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,platform:'myspace'},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,monthlyBudgetMinor:0},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,currency:'XXX'},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,startsOn:'2026-11-10',endsOn:'2026-11-01'},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,startsOn:'soon'},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,startsOn:null},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign:{...campaign,dailyCap:5},revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign,revision:0}},
  {as:'staff',body:{action:'save-draft',id:'x',campaign,revision:0}},
  {as:'owner',body:{action:'move',id:'x',state:'live',revision:1,providerCampaignId:'1'}},
  {as:'owner',body:{action:'move',id:'x',state:'ended',revision:1}},
  {as:'owner',body:{action:'move',id:'missing',state:'approved',revision:1}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2026-11-02',spendMinor:100,source:'Report'}},
  {as:'owner',body:{action:'move',id:'x',state:'approved',revision:1}},
  {as:'owner',body:{action:'move',id:'x',state:'live',revision:2,providerCampaignId:''}},
  {as:'owner',body:{action:'move',id:'x',state:'live',revision:2,providerCampaignId:'c-1'}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2 Nov',spendMinor:100,source:'Report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2026-11-02',spendMinor:-1,source:'Report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2026-11-02',spendMinor:100,source:''}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2026-11-02',spendMinor:100,clicks:-3,source:'Report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'x',onDate:'2026-11-02',spendMinor:100,conversions:1.5,source:'Report'}},
  {as:'staff',body:{action:'record-spend',campaignId:'missing',onDate:'2026-11-02',spendMinor:100,source:'Report'}},
  {as:'staff',query:{query:'list',month:'2026-13'}},
  {as:'staff',query:{query:'history',id:'missing'}},
  {as:'anon',query:{query:'list'}},
 ];
 const {node,php}=await parity('ad-campaigns',steps);
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,400,400,400,400,400,200,409,409,409,404,409,200,409,200,400,400,400,400,400,404,400,404,401]);
});
