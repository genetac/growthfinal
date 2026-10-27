import {almaCapability,almaPresenceLabels,type AlmaPresence} from '@/lib/alma-kit-capabilities';
import {coreServiceScopeIds} from '@/lib/module-delivery-scopes';
import type {WelcomeOffer} from '@/lib/welcome-catalog';
const kitPrice=(kit?:WelcomeOffer)=>new Intl.NumberFormat('en-IE',{style:'currency',currency:kit?.currency||'EUR',minimumFractionDigits:(kit?.amount??2499)%1?2:0,maximumFractionDigits:2}).format(kit?.amount??2499);
export function KitInclusion({id,kit}:{id:string;kit?:WelcomeOffer}){const c=almaCapability(id);return ['in-kit','partial'].includes(c.presence)?<small className="ak-included">{c.presence==='partial'?'Existing foundation':'Existing module'} included in the {kitPrice(kit)} Broader kit{c.presence==='partial'?' · extensions scoped separately':''}.</small>:(kit?.solutionIds||coreServiceScopeIds).includes(id)?<small className="ak-included">The agreed {c.title.toLowerCase()} service is included in the {kitPrice(kit)} Broader kit project. Its exact deliverable and limits are confirmed in scope.</small>:null;}
export function AlmaStatusBadge({id}:{id:string}){
 const c=almaCapability(id);
 return <span className={'ak-badge ak-'+c.presence}>{almaPresenceLabels[c.presence]}</span>;
}
export function AlmaCoverage({id,compact=false,kit}:{id:string;compact?:boolean;kit?:WelcomeOffer}){
 const c=almaCapability(id),label=(status:string)=>status==='source-present'?'Source available':status==='limited'?'Limited foundation':status==='adapter-required'?'Adapter required':'Separate scope';
 if(compact)return <div className="ak-compact"><AlmaStatusBadge id={id}/><span>{c.presence==='in-kit'?'Setup and acceptance required':c.presence==='service'?'Agreed delivery scope':c.presence==='partial'?'Existing foundation included · remaining work shown separately':c.presence==='outside-scope'?'Separate scope':'New implementation required'}</span><KitInclusion id={id} kit={kit}/></div>;
 return <div className="ak-coverage"><AlmaStatusBadge id={id}/><h3>Broader kit coverage</h3><KitInclusion id={id} kit={kit}/><p>{c.note}</p>{c.moduleIds.length>0&&<div className="ak-runtime-grid"><div><small>NODE.JS FOUNDATION</small><strong>{label(c.node)}</strong></div><div><small>PHP FOUNDATION</small><strong>{label(c.php)}</strong></div></div>}{c.remaining.length>0&&<><h4>Still needs work or acceptance</h4><ul>{c.remaining.map(s=><li key={s}>{s}</li>)}</ul></>}<p className="ak-boundary">{['in-kit','partial'].includes(c.presence)?'The existing foundation is part of the kit. ':''}The signed scope confirms configuration, runtime and acceptance; unfinished extensions, provider fees and new integrations are agreed separately.</p></div>;
}
