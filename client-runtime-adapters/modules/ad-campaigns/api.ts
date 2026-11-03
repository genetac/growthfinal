import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {AdCampaignsStore} from './store.ts';

export const store=()=>moduleStore('ad-campaigns',(db,tenant)=>new AdCampaignsStore(db,tenant));
type B=Record<string,unknown>;
export const api:ModuleApi<AdCampaignsStore>={
 module:'ad-campaigns',permission:'content',
 queries:{list:{run:({store,now},p)=>({campaigns:store.list(p.get('month')||now.slice(0,7))})},history:{run:({store},p)=>({events:store.history(String(p.get('id')||''))})}},
 commands:{
  'save-draft':{fields:['id','campaign','revision'],run:({store,actor,now},b:B)=>store.saveDraft(String(b.id),b.campaign,b.revision as number,actor,now)},
  move:{fields:['id','state','revision','providerCampaignId'],run:({store,actor,now,owner},b:B)=>store.move(String(b.id),String(b.state),b.revision as number,actor,now,owner,b.providerCampaignId as string|undefined)},
  'record-spend':{fields:['campaignId','onDate','spendMinor','impressions','clicks','conversions','source'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.recordSpend(rest as never,actor,now);}},
 },
 ui:{title:'Advertising',intro:'Plan campaigns and get the owner to approve each monthly budget. Launch on the ad platform yourself, then record its campaign ID to mark it live. Spend comes from the platform report; cost per result appears only when conversions were measured for every day.',
  views:[{query:'list',title:'Campaigns',params:[{name:'month',label:'Month',kind:'text',hint:'2026-11'}],columns:[{key:'name',label:'Campaign'},{key:'platform',label:'Platform'},{key:'state',label:'State'},{key:'spendMinor',label:'Spend',money:'currency'},{key:'budgetMinor',label:'Budget',money:'currency'},{key:'overBudget',label:'Over'},{key:'conversions',label:'Conversions'},{key:'costPerConversionMinor',label:'Cost / result',money:'currency'}],
   rowActions:[{command:'move',label:'Move',fields:[{name:'state',label:'New state',kind:'select',options:['draft','approved','live','paused','ended'],required:true},{name:'providerCampaignId',label:'Platform campaign ID (to go live)',kind:'text'}],map:{id:'id',revision:'revision'}},
    {command:'record-spend',label:'Record spend',fields:[{name:'onDate',label:'Date',kind:'date',required:true},{name:'spendMinor',label:'Spend',kind:'money',required:true},{name:'impressions',label:'Impressions',kind:'number'},{name:'clicks',label:'Clicks',kind:'number'},{name:'conversions',label:'Conversions (blank = unknown)',kind:'number'},{name:'source',label:'Source',kind:'text',required:true,hint:'Google Ads daily report'}],map:{campaignId:'id'}}]}],
  forms:[{command:'save-draft',title:'Campaign draft',fields:[{name:'id',label:'Campaign ID',kind:'text',required:true},{name:'campaign.name',label:'Name',kind:'text',required:true},{name:'campaign.platform',label:'Platform',kind:'select',options:['google-ads','meta-ads','microsoft-ads','tiktok-ads','other'],required:true},{name:'campaign.objective',label:'Objective',kind:'text',required:true},{name:'campaign.audience',label:'Audience',kind:'textarea'},{name:'campaign.landingPage',label:'Landing page',kind:'text'},{name:'campaign.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'campaign.monthlyBudgetMinor',label:'Monthly budget',kind:'money',required:true},{name:'campaign.startsOn',label:'Start',kind:'date'},{name:'campaign.endsOn',label:'End',kind:'date'},{name:'revision',label:'Current revision (0 for new)',kind:'number',required:true}],submit:'Save draft'}]},
};
