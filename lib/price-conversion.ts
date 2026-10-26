/** A dated display reference. The selected quote currency remains authoritative. */
export const priceReference = {
  base: 'EUR', quote: 'USD', rate: 1.1188, date: '2026-10-26',
  source: 'European Central Bank',
  url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html',
} as const;
export function convertedPrice(amount:number,currency:string){
  if(!Number.isFinite(amount)||amount<0||!['EUR','USD'].includes(currency))return null;
  const eur=currency==='EUR'?amount:amount/priceReference.rate;
  return {eur:Math.round(eur*100)/100,usd:Math.round((currency==='USD'?amount:amount*priceReference.rate)*100)/100,quoteCurrency:currency,date:priceReference.date};
}
export function dualPriceLabel(amount:number,currency:string){
  const values=convertedPrice(amount,currency);
  if(!values)return new Intl.NumberFormat('en-IE',{style:'currency',currency,maximumFractionDigits:2}).format(amount);
  const eur=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',maximumFractionDigits:2}).format(values.eur);
  const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(values.usd);
  return currency==='EUR'?`${eur} · ≈ ${usd}`:`≈ ${eur} · ${usd}`;
}
export function referenceAgeDays(date=Date.now()){
  return Math.max(0,Math.floor((date-Date.parse(priceReference.date+'T00:00:00Z'))/86400000));
}
