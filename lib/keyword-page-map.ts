export type KeywordMarket={category:string;city:string;country:string;name?:string};
const normal=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const slug=(value:string)=>normal(value).replace(/\s+/g,'-').slice(0,75)||'local';
/** One destination per distinct customer intent, never one generated page for
 * every keyword variation. These remain proposals until local/owner review. */
export function keywordPageIntent(query:string,market:KeywordMarket){
 const text=normal(query),lt=/^(lt|lietuva|lithuania)$/i.test(market.country),food=/restaur|restoran|cafe|kavin|food|bistro/i.test(market.category);
 if(market.name&&text===normal(market.name))return {cluster:'brand',destination:'/',goal:'contact_or_visit',proof:'Confirmed identity and current contact details'};
 if(/\bmenu\b|meniu|patiekal|\bfood menu\b/.test(text))return {cluster:'menu',destination:lt?'/meniu':'/menu',goal:'menu_view_to_order',proof:'Owner-approved menu, prices, availability and dietary details'};
 if(/book|reserv|rezerv|staliuk|appointment|uzsak/.test(text))return {cluster:'booking',destination:lt?'/rezervacija':'/booking',goal:'booking_request',proof:'Booking rules, staff workflow, hours and capacity review'};
 if(/best|geriaus|kur pavalgyti|compare|palygin|guide|gidas|\bhow\b|kaip /.test(text))return {cluster:'local-guide',destination:(lt?'/gidas/':'/guides/')+slug((food?(lt?'restoranai':'restaurants'):market.category)+' '+market.city),goal:'guide_to_relevant_service',proof:'Useful first-hand content and dated sources; no unsupported best-in-city claim'};
 if(/review|atsiliep/.test(text))return {cluster:'proof',destination:lt?'/atsiliepimai':'/reviews',goal:'proof_to_contact',proof:'Attributed dated reviews and permission to reuse quotations'};
 if(food)return {cluster:'local-discovery',destination:'/',goal:'contact_or_visit',proof:'Actual location, opening hours, offer and locally reviewed wording'};
 if(/contact|phone|telefon|susisiek|quote/.test(text))return {cluster:'contact',destination:lt?'/kontaktai':'/contact',goal:'qualified_enquiry',proof:'Verified contact method and response ownership'};
 return {cluster:'service',destination:(lt?'/paslaugos/':'/services/')+slug(market.category),goal:'qualified_enquiry',proof:'Owner-approved service scope, local availability and relevant proof'};
}
export function compileKeywordPageMap(queries:string[],market:KeywordMarket){
 const groups=new Map<string,{cluster:string;destination:string;goal:string;proof:string;queries:string[]}>();
 for(const query of queries){const intent=keywordPageIntent(query,market),key=intent.destination;const old=groups.get(key);if(old){if(!old.queries.some(value=>normal(value)===normal(query)))old.queries.push(query);}else groups.set(key,{...intent,queries:[query]});}
 return {pages:[...groups.values()],reviewRequired:['Confirm offers and conversion goals','Review Lithuanian or other local-language phrasing','Approve one canonical URL per intent','Verify visible proof, title, H1, internal links and conversion event'],demandMeasured:false,boundary:'Intent clusters are proposals, not search-volume measurements or ranking guarantees.'};
}
