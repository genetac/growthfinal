import {solutions,solutionGroups} from './solution-catalog.ts';
import type {WelcomeOffer} from './welcome-catalog.ts';
export const moduleCategories=solutionGroups.map(([id,title])=>({id,title:({website:'Website & accounts',visibility:'SEO & visibility',sales:'CRM & payments',messaging:'AI & messaging',commerce:'Orders & bookings',members:'Loyalty & members',team:'People & finance',automation:'Automation & data',care:'Care & security'} as Record<string,string>)[id]||title}));
export type ModuleChoices={voicePath:'managed'|'custom';articleLanguages:('lt'|'en')[];measurement:('ga4'|'gsc')[]};
export const defaultModuleChoices:ModuleChoices={voicePath:'managed',articleLanguages:['lt'],measurement:['ga4','gsc']};
export function normalizeModuleChoices(value:unknown):ModuleChoices{
 if(value===undefined)return {...defaultModuleChoices,articleLanguages:[...defaultModuleChoices.articleLanguages],measurement:[...defaultModuleChoices.measurement]};
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Choose known presentation options.');
 const v=value as Record<string,unknown>;if(Object.keys(v).some(k=>!['voicePath','articleLanguages','measurement'].includes(k)))throw Error('Unknown presentation option.');
 if(!['managed','custom'].includes(String(v.voicePath)))throw Error('Choose a reviewed voice approach.');
 const list=(items:unknown,allowed:string[],required:boolean)=>{if(!Array.isArray(items)||items.length>allowed.length||required&&!items.length||items.some(x=>typeof x!=='string'||!allowed.includes(x))||new Set(items).size!==items.length)throw Error('Choose known language and measurement options.');return [...items].sort() as string[];};
 return {voicePath:v.voicePath as ModuleChoices['voicePath'],articleLanguages:list(v.articleLanguages,['lt','en'],true) as ModuleChoices['articleLanguages'],measurement:list(v.measurement,['ga4','gsc'],false) as ModuleChoices['measurement']};
}
export function presentationFor(key:string){
 const s=solutions.find(s=>s.id===key);if(!s)throw Error('Unknown module.');
 let preview:'site'|'visual'|'booking'|'menu'|'account'|'loyalty'|'customers'|'crm'|'orders'|'kitchen'|'articles'|'measurement'|'voice'|'path'='path';
 if(['website'].includes(key))preview='site';
 if(key==='visual-editor')preview='visual';if(['restaurant-menu','accessibility'].includes(key))preview='menu';if(key==='table-reservations')preview='booking';
 if(['customer-portal','payments'].includes(key))preview='account';
 if(key==='loyalty')preview='loyalty';if(['crm','customer-retention'].includes(key))preview='customers';if(['email-marketing','sms-marketing'].includes(key))preview='crm';
 if(['pickup-delivery'].includes(key))preview='kitchen';if(['content-program','multilingual'].includes(key))preview='articles';
 if(['analytics','monitoring','local-seo','keyword-research','public-research'].includes(key))preview='measurement';
 if(['voice-receptionist','web-chat','back-office-ai','campaign-ai','workflow-automation','human-handoff'].includes(key))preview='voice';
 const actual=['booking','menu','account','loyalty','customers','crm','orders','kitchen'].includes(preview);
 return {...s,preview,label:preview==='visual'?'Full client kit · owner login may be required':actual?'Actual client UI · isolated sample data':preview==='site'?'Actual website design · read-only':preview==='articles'?'Content examples · Lithuanian & English':preview==='measurement'?'Measurement walkthrough · no account connected':preview==='voice'?'Integration approaches · not connected':'Implementation path · individual scope review',route:preview==='visual'?'/admin?tab=visual':['booking','menu'].includes(preview)?'/#rezervacija':preview==='account'?'/mano':preview==='kitchen'?'/skydelis / /virtuve':actual?'/admin':preview==='articles'?'/straipsniai':'',boundary:actual?'Components from the existing client project. Sample edits stay in this isolated frame; real accounts, payments and messages are disabled.':'An explanatory reference, not an active integration, published article or measured business result.'};
}
export const categoryFirst:Record<string,string>={website:'website',visibility:'public-research',sales:'crm',messaging:'voice-receptionist',commerce:'pickup-delivery',members:'loyalty',team:'staff-planning',automation:'analytics',care:'monitoring'};
export function visibleModuleOffers(offers:WelcomeOffer[],category:string,query:string,_page:number){const list=offers.filter(o=>!o.bundle&&solutions.find(s=>s.id===o.key)?.group===category&&(!query||[o.name,o.description].join(' ').toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>Number(b.key===categoryFirst[category])-Number(a.key===categoryFirst[category]));return {total:list.length,page:0,pages:1,rows:list};}
