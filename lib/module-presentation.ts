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
 let preview:'site'|'account'|'loyalty'|'customers'|'crm'|'orders'|'kitchen'|'articles'|'measurement'|'voice'|'booking'|'menu'|'pickup'|'editor'|'path'='path';
 if(key==='website')preview='site';
 if(key==='visual-editor')preview='editor';
 if(key==='table-reservations')preview='booking';
 if(key==='restaurant-menu')preview='menu';
 if(key==='pickup-delivery')preview='pickup';
 if(key==='customer-portal')preview='account';
 if(key==='loyalty')preview='loyalty';if(['crm','customer-retention'].includes(key))preview='customers';if(key==='email-marketing')preview='crm';
 if(['content-program','multilingual'].includes(key))preview='articles';
 if(key==='analytics')preview='measurement';
 if(key==='voice-receptionist')preview='voice';
 const foundation=['crm','customer-retention','email-marketing'].includes(key);
 const actual=['account','loyalty','customers','crm','orders','kitchen','booking','menu','pickup','editor'].includes(preview);
 return {...s,preview,label:foundation?'Related foundation · isolated sample data':actual?'Actual client UI · isolated sample data':preview==='site'?'Actual website design · read-only':preview==='articles'?'Content examples · Lithuanian & English':preview==='measurement'?'Measurement walkthrough · no account connected':preview==='voice'?'Integration approaches · not connected':'Implementation path · individual scope review',route:preview==='editor'?'Visual editor':preview==='booking'?'Table request + selected dishes':preview==='menu'?'Phone menu categories':preview==='pickup'?'Pickup checkout':preview==='account'?'/mano':actual?'Selected module only':preview==='articles'?'/straipsniai':'',boundary:foundation?'This sample shows existing customer profiles or the dormant-customer foundation. The selected module’s full pipeline, retention-rule or campaign workflow still needs implementation.':actual?'Components from the existing client project. Sample edits stay in this isolated frame; real accounts, payments and messages are disabled.':'An explanatory reference, not an active integration, published article or measured business result.'};
}
export const categoryFirst:Record<string,string>={website:'website',visibility:'public-research',sales:'crm',messaging:'voice-receptionist',commerce:'pickup-delivery',members:'loyalty',team:'staff-planning',automation:'analytics',care:'monitoring'};
export function visibleModuleOffers(offers:WelcomeOffer[],category:string,query:string,page:number){const list=offers.filter(o=>!o.bundle&&solutions.find(s=>s.id===o.key)?.group===category&&(!query||[o.name,o.description].join(' ').toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>Number(b.key===categoryFirst[category])-Number(a.key===categoryFirst[category]));const safe=Math.min(Math.max(0,page),Math.max(0,Math.ceil(list.length/4)-1));return {total:list.length,page:safe,pages:Math.max(1,Math.ceil(list.length/4)),rows:list.slice(safe*4,safe*4+4)};}

export function categoryModuleOffers(offers:WelcomeOffer[],category:string){return offers.filter(o=>!o.bundle&&solutions.find(s=>s.id===o.key)?.group===category).sort((a,b)=>Number(b.key===categoryFirst[category])-Number(a.key===categoryFirst[category]));}
