/** Explicitly linked manual records can produce a reviewed, non-ordering proposal. */
import {integer,replenishment} from './calculations.mjs';
export function prepareReplenishment({workspace,tenant,installationId,seriesId,offerId,confirmedItemId,confirmedUnit,mappingApprovedBy,inventoryPosition,safetyStock,targetLevel,packSize,minOrder='0'}){
 if(!workspace||typeof mappingApprovedBy!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(mappingApprovedBy))throw new Error('reviewed mapping owner required');
 const linked=workspace.getLinked({tenant,installationId,fromModule:'demand-planning',fromRecord:seriesId,toModule:'supplier-management',toRecord:offerId,relation:'supports'});
 const demand=linked.from.record,offer=linked.to.record;
 if(demand.period!=='day'||confirmedItemId!==demand.itemId||confirmedUnit!==offer.unit)throw new Error('daily period, item and unit confirmation required');
 const history=demand.history;if(!Array.isArray(history)||!history.length)throw new Error('demand history required');
 const total=history.reduce((sum,v)=>sum+integer(v,'demand',{min:0,max:1000000}),0n),days=BigInt(history.length),daily=(total+days-1n)/days;
 const proposal=replenishment({dailyDemand:String(daily),leadDays:offer.leadDays,safetyStock,inventoryPosition,targetLevel,packSize,minOrder});
 return {status:'review-required',seriesId,offerId,confirmedItemId,unit:offer.unit,currency:offer.currency,unitPriceMinor:offer.unitPriceMinor,averageDailyUnits:String(daily),leadDays:offer.leadDays,proposal,
  assumptions:['Historical sales are a proxy only; stockouts and seasonality are not modeled.','Item-to-offer mapping is an operator assertion requiring review.'],externalOrderCreated:false};
}
