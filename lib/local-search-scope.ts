type Market={city:string;country:string;category?:string;name?:string};
export function researchMarket(business:Market,confirmedQuery:Partial<Market>={}) {
  return {city:business.city||confirmedQuery.city||'',country:business.country||confirmedQuery.country||'',source:business.city?'business-profile':'confirmed-search-target',boundary:'A search target is planning scope. It does not establish an observed business address or city.'};
}
const normalize=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function scopedLocalQuery(query:string,market:Market) {
  const city=market.city.trim(),country=market.country.trim(),clean=query.replace(/\s+/g,' ').trim();
  if(!clean)return '';
  // This prepares a new research query. Never apply it to historical observed
  // result queries, provider scopes or claimed ranking positions.
  const words=normalize(clean),includes=(value:string)=>(' '+words+' ').includes(' '+normalize(value)+' ');
  return [clean,city&&!includes(city)?city:'',country&&!includes(country)?country:''].filter(Boolean).join(' ');
}
export function localKeywordSeeds(market:Market) {
  const city=market.city.trim(),name=(market.name||'').trim(),category=(market.category||'').trim();
  const lt=/^(lt|lietuva|lithuania)$/i.test(market.country.trim());
  const food=/restaurant|restoran|food|caf[eé]|kavin|bistro|pizzer|picer|kebab/i.test(category);
  // These are questions to validate, not claims that a business offers delivery,
  // reservations or a particular cuisine. Never borrow another client's city.
  const rows:string[]=[];
  if(name) rows.push(name,...(lt?[`${name} meniu`,`${name} kontaktai`,`${name} darbo laikas`,`${name} atsiliepimai`]:[`${name} contact`,`${name} opening hours`,`${name} reviews`]).filter(row=>food||!row.endsWith(' meniu')),...(city?[`${name} ${city}`]:[]));
  if(city&&category&&!/^(business|local business|unknown|maps discovery)$/i.test(category)) {
    const local=lt&&food?(/kavin|caf[eé]/i.test(category)?'kavinės':/pizzer|picer/i.test(category)?'picerijos':/kebab/i.test(category)?'kebabai':'restoranai'):category;
    rows.push(`${local} ${city}`,...(lt&&food?[`kur pavalgyti ${city}`,`geriausi ${local} ${city}`,`${local} atsiliepimai ${city}`,`restorano meniu ${city}`,`staliuko rezervacija ${city}`,`pietūs ${city}`,`vakarienė ${city}`,`maistas išsinešti ${city}`]:lt?[`${local} kainos ${city}`,`${local} atsiliepimai ${city}`,`${local} kontaktai ${city}`,`kaip pasirinkti ${local} ${city}`]:[`best ${local} ${city}`,`${local} reviews ${city}`,`${local} prices ${city}`,`${local} contact ${city}`,`how to choose ${local} ${city}`]));
  }
  return [...new Set(rows.map(value=>value.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim()))];
}
