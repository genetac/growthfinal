import { env } from 'cloudflare:workers';
import {currentUsagePeriodStart} from './entitlements';
export type OperationLease={id:string;token:string};
/** A single SQLite statement compares settled usage + live reservations and
 * acquires the operation key. Concurrent callers cannot spend the same quota. */
export async function reserveOperation(input:{workspaceId:string;businessId:string;meter:string;operationKey:string;limit:number|null;quantity?:number;reservedCost?:number;ttlMs?:number}):Promise<OperationLease> {
 const at=new Date().toISOString(),period=currentUsagePeriodStart(),id=`reservation_${crypto.randomUUID()}`,token=crypto.randomUUID();
 const quantity=input.quantity??1,cost=input.reservedCost??0,ttl=input.ttlMs??300000;
 if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isFinite(cost)||cost<0||!Number.isSafeInteger(ttl)||ttl<1000||ttl>3600000||input.limit!==null&&(!Number.isSafeInteger(input.limit)||input.limit<0))throw Error('Invalid operation quantity, cost, limit or lease duration.');
 for(const value of [input.workspaceId,input.businessId,input.meter,input.operationKey])if(typeof value!=='string'||!value.trim()||value.length>300)throw Error('A bounded operation scope is required.');
 const expires=new Date(Date.now()+ttl).toISOString();
 const row=await env.DB.prepare(`INSERT INTO operation_reservations(id,workspace_id,business_id,meter,operation_key,quantity,reserved_cost,actual_cost,state,lease_token,period_start,expires_at,updated_at)
 SELECT ?,?,?,?,?,?,?,0,'reserved',?,?,?,? WHERE ? IS NULL OR (
   COALESCE((SELECT SUM(quantity) FROM usage_events WHERE workspace_id=? AND meter=? AND created_at>=?),0)
   + COALESCE((SELECT SUM(quantity) FROM operation_reservations WHERE workspace_id=? AND meter=? AND state='reserved' AND expires_at>?),0)+?)<=?
 ON CONFLICT(workspace_id,meter,operation_key) DO UPDATE SET lease_token=excluded.lease_token,expires_at=excluded.expires_at,updated_at=excluded.updated_at,state='reserved',quantity=excluded.quantity,reserved_cost=excluded.reserved_cost,period_start=excluded.period_start
 WHERE operation_reservations.business_id=excluded.business_id AND (operation_reservations.state='released' OR (operation_reservations.state='reserved' AND operation_reservations.expires_at<=?)) RETURNING id`)
 .bind(id,input.workspaceId,input.businessId,input.meter,input.operationKey,quantity,cost,token,period,expires,at,input.limit,input.workspaceId,input.meter,period,input.workspaceId,input.meter,at,quantity,input.limit,at).first<{id:string}>();
 if(!row)throw Error('Quota is exhausted or this operation is already running. Wait for it to finish before retrying.');
 return {id:row.id,token};
}
export async function releaseOperation(lease:OperationLease) {
 await env.DB.prepare("UPDATE operation_reservations SET state='released',updated_at=? WHERE id=? AND lease_token=? AND state='reserved'").bind(new Date().toISOString(),lease.id,lease.token).run();
}
