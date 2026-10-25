export type ClientService={id:string;name:string;description:string;currency:string;priceType:string;amount:number|null;billingCadence:string;deliverables:string[]};
/** Money is grouped by currency AND cadence. A custom quote is never zero. */
export function clientServiceEstimate(catalog:ClientService[],ids:string[]) {
  const selected=[...new Set(ids)].sort().map(id=>{const row=catalog.find(item=>item.id===id);if(!row)throw Error('A selected service is no longer available. Reload the plan.');return {id:row.id,name:row.name,description:row.description,currency:row.currency,priceType:row.priceType,amount:row.amount,billingCadence:row.billingCadence,deliverables:row.deliverables};});
  const groups=new Map<string,{currency:string;cadence:string;cents:number;from:boolean;quoted:number}>();
  for(const row of selected){
    if(!/^[A-Z]{3}$/.test(row.currency)||!['one-time','monthly'].includes(row.billingCadence))throw Error('Service currency or billing cadence needs review.');
    const key=row.currency+':'+row.billingCadence,group=groups.get(key)||{currency:row.currency,cadence:row.billingCadence,cents:0,from:false,quoted:0};
    if(row.priceType==='custom'||row.amount===null)group.quoted++;
    else{if(!Number.isFinite(row.amount)||row.amount<0||row.amount>10_000_000)throw Error('Service amount needs review.');group.cents+=Math.round(row.amount*100);group.from ||=row.priceType==='from';}
    groups.set(key,group);
  }
  return {selected,totals:[...groups.values()].map(({cents,...row})=>({...row,amount:cents/100})).sort((a,b)=>a.currency.localeCompare(b.currency)||(a.cadence===b.cadence?0:a.cadence==='one-time'?-1:1)),quoteRequired:selected.filter(row=>row.priceType==='custom'||row.amount===null).length,notice:'Planning estimate. One-time and monthly charges are separate. Taxes, third-party usage and additional work are confirmed in the final quote. No payment is taken here.'};
}
export function serviceMoney(amount:number,currency:string){return new Intl.NumberFormat('en-GB',{style:'currency',currency,maximumFractionDigits:2}).format(amount);}
