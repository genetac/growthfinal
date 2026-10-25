import type {UnifiedDossier} from './unified-dossier';
import {classifyBusinessLink} from './business-link-classification.ts';
export type PresenceItem={channel:string;status:'observed'|'candidate'|'not-observed';url:string;sourceUrl:string;observedAt:string;note:string};
export function businessPresence(data:Pick<UnifiedDossier,'presentation'|'observedLinks'|'evidence'>):PresenceItem[]{
 const rows:PresenceItem[]=[];
 function add(value:unknown,source:unknown,observedAt:unknown,candidate=false){
  const link=classifyBusinessLink(value);if(!link)return;
  const u=new URL(link.url),host=u.hostname.replace(/^www\./,'');
  let channel=link.kind==='website-candidate'?'Website':link.kind==='ordering-platform'?'Ordering':link.kind==='reservation-platform'?'Reservations':link.kind==='directory-listing'?'Directory':link.kind==='maps-listing'?'Maps':'Social';
  if(/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(host))channel='Facebook';
  if(/(^|\.)instagram\.com$/.test(host))channel='Instagram';
  if(link.kind==='social-profile'&&(!u.pathname.replace(/\//g,'')||/\/(sharer|share|login|intent)(\/|\.|$)/i.test(u.pathname)))return;
  if(rows.some(row=>row.url===link.url))return;
  rows.push({channel,status:candidate?'candidate':'observed',url:link.url,sourceUrl:classifyBusinessLink(source)?.url||'',observedAt:typeof observedAt==='string'?observedAt:'',note:candidate?'Search candidate; confirm it belongs to this business.':'Link captured from a public source; ownership is not independently verified.'});
 }
 const p=data.presentation;
 add(p.identity.website,p.identity.mapsUrl,p.metadata.capturedAt);add(p.identity.mapsUrl,p.identity.mapsUrl,p.metadata.capturedAt);
 for(const link of data.observedLinks)add(link.url,p.identity.mapsUrl,p.metadata.capturedAt,link.verification==='suggested-unverified');
 for(const page of p.pages)for(const url of page.socialProfileLinks||[])add(url,page.finalUrl,page.observedAt);
 for(const fact of data.evidence)if(/socialprofile|facebook|instagram|ordering|website\.url/i.test(String(fact.field)))add(fact.value,fact.sourceUrl,fact.observedAt,/inferred|suggested/i.test(String(fact.provenance)));
 for(const fact of p.companyResearch?.suggestions.socialProfiles||[])add(fact.value,fact.sourceUrl,'',true);
 for(const channel of ['Website','Facebook','Instagram'])if(!rows.some(row=>row.channel===channel))rows.push({channel,status:'not-observed',url:'',sourceUrl:'',observedAt:'',note:'Not found in the captured sources. This does not establish that no profile exists.'});
 return rows;
}
