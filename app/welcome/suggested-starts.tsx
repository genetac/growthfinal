'use client';
import {welcomePrice,type WelcomeOffer} from '@/lib/welcome-catalog';
export function SuggestedStarts({offers,selected,onToggle,onTerms,disabled}:{offers:WelcomeOffer[];selected:string[];onToggle:(key:string)=>void;onTerms:()=>void;disabled:boolean}){
 const summaries:Record<string,string>={'plan-discover':'One business. A reviewed audit and direction.','plan-partner':'Up to five supplied-content pages. Integrations separate.','plan-care':'Agreed monitoring and backup checks.'};
 return <section className="me-suggested" aria-label="Suggested starting plans"><header><strong>Suggested starts</strong><button onClick={onTerms}>Scope & payment terms ↗</button></header><div>{['plan-discover','plan-partner','plan-care'].map(key=>{const offer=offers.find(o=>o.key===key);return offer&&<article key={key}><div><strong>{offer.name}</strong><small>{summaries[key]}</small></div><span>{welcomePrice(offer)}</span><button disabled={disabled||!offer.enabled} aria-label={(selected.includes(key)?'Remove ':'Select ')+offer.name} onClick={()=>onToggle(key)}>{selected.includes(key)?'Selected ✓':'Choose +'}</button></article>;})}</div></section>;
}
