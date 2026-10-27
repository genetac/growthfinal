import {presetRequiredModuleIds} from './module-contract.ts';
export type PresetQualificationDraft={runtime:string;system:string;presetReference:string;capacityReference:string};
export type PresetQualification=PresetQualificationDraft&{runtime:'node'|'php'|'external-service'};
function field(value:unknown,label:string,max:number){if(typeof value!=='string')throw Error(label+' is required.');const out=value.replace(/[\u0000-\u001f]/g,' ').trim();if(out.length<6||out.length>max)throw Error(label+' must be a specific reference, 6–'+max+' characters.');return out;}
export function normalizePresetQualification(value:unknown):PresetQualification|null{
 if(value===undefined||value===null)return null;
 if(typeof value!=='object'||Array.isArray(value))throw Error('Preset qualification must contain the required references.');
 const raw=value as Record<string,unknown>;
 if(Object.values(raw).every(v=>v===undefined||v===null||v===''))return null;
 const runtime=String(raw.runtime||'');if(!['node','php','external-service'].includes(runtime))throw Error('Choose the evidenced preset runtime.');
 return {runtime:runtime as PresetQualification['runtime'],system:field(raw.system,'Preset system / version',200),presetReference:field(raw.presetReference,'Working preset evidence',600),capacityReference:field(raw.capacityReference,'Delivery capacity evidence',600)};
}
export const requiresPresetQualification=(id:string)=>presetRequiredModuleIds.includes(id);
export function presetOfferPolicy(id:string,priceType:string,amount:number|null,qualification:unknown){
 if(!requiresPresetQualification(id))return {priceType,amount,qualification:null,blockedLegacy:false};
 let validated:PresetQualification|null=null;try{validated=normalizePresetQualification(qualification);}catch{}
 return {priceType,amount,qualification:validated,blockedLegacy:priceType!=='custom'&&amount!==null&&!validated};
}
