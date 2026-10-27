/** Per-business-type module pricing and business-type detection.
 *
 * Pure. One list of business types is shared by the catalogue's industry
 * starters, the Node client kit's loyalty/CRM presets and this pricing table.
 * Defaults are honest: every business type the module fits starts at the
 * module's own price (the saved agency price, else the proposal). A module
 * the type does not fit starts as a custom quote. The owner can then set any
 * per-type amount in /admin. No price difference is invented here. */
import {industryStarters,solutions} from './solution-catalog.ts';
import {modulePriceProposals} from './module-pricing.ts';
import {presetConfig,kindLabel,businessTypeLabel,isBusinessType,type BusinessType} from '../client-runtime-adapters/overlays/node/src/lib/engagement.ts';

export type {BusinessType};
export const businessTypes=industryStarters.map(s=>({id:s.id as BusinessType,label:s.label,labelLt:businessTypeLabel(s.id as BusinessType,'lt'),recommended:s.ids}));
export {isBusinessType};

/** Lithuanian and English keywords per type, checked in this order (specific first, general last). */
const KEYWORDS:[BusinessType,RegExp][]=[
 ['health',/klinik|odontolog|dantų|gydym|sveikatos|medic|clinic|dental|medical|physio|kineziterap/i],
 ['beauty',/grož|salon|kirpykl|manikiūr|pedikiūr|masaž|spa\b|beauty|hair|barber|nail|wellness|kosmetolog/i],
 ['fitness',/sporto\s*klub|treniruot|fitnes|jog[ao]s?|pilat|crossfit|gym|fitness|sport|pilates|yoga|boks/i],
 ['restaurant',/restoran|kavin|valgykl|picer|kebab|bistro|baras|užeig|restaur|caf[eé]|pizzer|food|kitchen|bakery|kepykl/i],
 ['accommodation',/viešbut|apgyvendin|nakvyn|apartament|sodyb|kemping|hotel|hostel|guest\s*house|accommod|stay|property|real estate|nekilnojam/i],
 ['education',/mokykl|kursai|kursų|mokym|būrel|korepet|akademij|school|teach|tutor|education|course|training|academy/i],
 ['events',/renginių|renginiai|šventės|konferenc|salių nuoma|event|venue|conference|wedding|vestuv/i],
 ['trades',/statyb|santechn|elektrik|remont|meistr|valym|stogų|apdail|plumb|electri|repair|construct|builder|cleaning|roofing|carpent|staliau|logist|krovin|transport|taksi|taxi/i],
 ['retail',/parduotuv|prekyb|e-?parduot|butik|retail|shop|store|ecommerce|boutique/i],
 ['nonprofit',/asociacij|labdar|bendruomen|savanor|nonprofit|charity|community|association|foundation/i],
 ['services',/teisin|advokat|konsultac|buhalter|agentūr|paslaug|draudim|law|legal|consult|agency|accountant|service|insurance/i],
];
export type BusinessTypeDetection={type:BusinessType;matched:string|null;source:'category'|'name'|'website'|'none'};
/** Reads the first-page answers (category first, then name, then website). */
export function detectBusinessType(input:{category?:string;name?:string;website?:string}):BusinessTypeDetection{
 for(const source of ['category','name','website'] as const){
  const text=String(input[source]||'').slice(0,500);if(!text.trim())continue;
  for(const [type,rx] of KEYWORDS){const m=rx.exec(text);if(m)return {type,matched:m[0],source};}
 }
 return {type:'general',matched:null,source:'none'};
}

const solution=(id:string)=>solutions.find(s=>s.id===id);
export function moduleFits(moduleId:string,type:BusinessType){const s=solution(moduleId);if(!s)return false;return s.bestFor.includes('all')||s.bestFor.includes(type)||(type==='general'&&s.bestFor.length>2);}
export function moduleRecommended(moduleId:string,type:BusinessType){return !!industryStarters.find(s=>s.id===type)?.ids.includes(moduleId);}
export function moduleBasePrice(moduleId:string,saved?:number|null){return typeof saved==='number'&&Number.isFinite(saved)?saved:(modulePriceProposals[moduleId]??null);}

export type TypePrice={amount:number|null;source:'override'|'module'|'custom-quote';fits:boolean;recommended:boolean};
/** Override wins; otherwise the module price where it fits, a custom quote where it does not. */
export function typePrice(moduleId:string,type:BusinessType,base:number|null,override?:{amount:number|null}|null):TypePrice{
 const fits=moduleFits(moduleId,type),recommended=moduleRecommended(moduleId,type);
 if(override)return {amount:override.amount,source:'override',fits,recommended};
 return fits&&base!==null?{amount:base,source:'module',fits,recommended}:{amount:null,source:'custom-quote',fits,recommended};
}
export function validateTypePriceInput(raw:unknown){
 const row=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
 const moduleId=String(row.moduleId||'');if(!solution(moduleId))throw Error('Choose a module from the catalogue.');
 if(!isBusinessType(row.businessType))throw Error('Choose a business type from the list.');
 if(row.amount!==null&&row.amount!=='reset'&&(typeof row.amount!=='number'||!Number.isFinite(row.amount)||row.amount<0||row.amount>1_000_000))throw Error('Enter a price between 0 and 1,000,000, null for a custom quote, or reset.');
 return {moduleId,businessType:row.businessType as BusinessType,amount:row.amount as number|null|'reset'};
}

/** What the module includes for this business type, in plain words. */
export function typeScope(moduleId:string,type:BusinessType,lang:'lt'|'en'='en'):string[]{
 const s=solution(moduleId);if(!s)return [];
 const lines:string[]=[];
 if(['loyalty','crm','customer-retention'].includes(moduleId)){
  const p=presetConfig(type,lang),on=(Object.entries(p.rules) as [Parameters<typeof kindLabel>[0],typeof p.rules.purchase][]).filter(([,r])=>r.enabled);
  if(moduleId==='loyalty')lines.push(on.length?(lang==='lt'?'Taškai už: ':'Earns from: ')+on.map(([k,r])=>`${kindLabel(k,lang)} (${[r.pointsPerUnit?`${r.pointsPerUnit}/€`:'',r.pointsFlat?`+${r.pointsFlat}`:'',r.stamps?`${r.stamps} ${lang==='lt'?'spaud.':'stamp'}`:''].filter(Boolean).join(', ')})`).join('; '):(lang==='lt'?'Taškai pagal nutylėjimą išjungti.':'Points start switched off.'));
  lines.push((lang==='lt'?'Segmentai: nuolatinis nuo ':'Segments: regular from ')+`${p.segments.regularCount}, ${lang==='lt'?'gali prarasti po':'at risk after'} ${p.segments.atRiskDays} d., ${lang==='lt'?'nebegrįžta po':'lapsed after'} ${p.segments.lapsedDays} d.`);
  lines.push(lang==='lt'?'Node klientas (adapter 4). PHP: tik restorano užsakymai.':'Node client (adapter 4). PHP: restaurant orders only.');
 }
 if(!moduleFits(moduleId,type))lines.push(lang==='lt'?'Šiam veiklos tipui modulis nėra standartinis — reikia atskiro įvertinimo.':'Not a standard fit for this business type — needs a separate quote.');
 else if(moduleRecommended(moduleId,type))lines.push(lang==='lt'?'Rekomenduojama šiam veiklos tipui.':'Recommended starter for this business type.');
 return lines;
}
