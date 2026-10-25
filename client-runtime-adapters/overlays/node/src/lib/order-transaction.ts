import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {db} from './db';
import {nextOrderNumber,parseItems} from './orders';
/** One SQLite transaction owns request deduplication, number allocation,
 * conditional stock reservation, the order and durable effects. */
export async function createReservedOrder(data:Omit<Prisma.OrderUncheckedCreateInput,'number'>,operationKey?:string) {
  if(operationKey&&!/^[A-Za-z0-9_-]{16,120}$/.test(operationKey))throw Error('Invalid checkout operation key.');
  const stable={...data,trackToken:undefined,historyJson:undefined};
  const hash=createHash('sha256').update(JSON.stringify(stable)).digest('hex');
  return db.$transaction(async tx=>{
    const key=operationKey?'checkout:'+operationKey:'';
    if(key){const old=await tx.setting.findUnique({where:{key}});if(old){const prior=JSON.parse(old.value);if(prior.hash!==hash)throw Error('Checkout key was reused for another cart.');return tx.order.findUniqueOrThrow({where:{id:prior.orderId}});}}
    const items=parseItems(String(data.itemsJson||'[]'));
    const reservedItems:Array<{id:string;qty:number}>=[],seen=new Set<string>();
    for(const item of items){
      if(seen.has(item.id))throw Error('Duplicate cart item.');seen.add(item.id);
      const row=await tx.menuItem.findUnique({where:{id:item.id}});
      if(!row?.active||!row.inStock||row.price!==item.price||!Number.isInteger(item.qty)||item.qty<1||item.qty>50)throw Error('Cart availability or pricing changed. Refresh before paying.');
      if(row.stockCount!==null){reservedItems.push({id:item.id,qty:item.qty});const changed=await tx.menuItem.updateMany({where:{id:item.id,stockCount:{gte:item.qty},inStock:true,active:true,price:item.price},data:{stockCount:{decrement:item.qty}}});if(changed.count!==1)throw Error('Insufficient stock.');}
    }
    const number=await nextOrderNumber(tx),order=await tx.order.create({data:{...data,number}});
    await tx.setting.create({data:{key:'inventory:'+order.id,value:JSON.stringify({state:'reserved',items:reservedItems,expiresAt:new Date(Date.now()+30*60000).toISOString()})}});
    if(key)await tx.setting.create({data:{key,value:JSON.stringify({hash,orderId:order.id})}});
    await tx.setting.create({data:{key:'outbox:created:'+order.id,value:JSON.stringify({kind:'created',orderId:order.id,state:'pending',attempts:0})}});
    await tx.setting.create({data:{key:'outbox:outcome-created:'+order.id,value:JSON.stringify({kind:'outcome',sourceKind:'created',orderId:order.id,state:'pending',attempts:0})}});
    return order;
  },{timeout:15000,maxWait:15000});
}
export async function releaseOrderInventory(orderId:string) {
 return db.$transaction(async tx=>{
  const key='inventory:'+orderId,row=await tx.setting.findUnique({where:{key}}),order=await tx.order.findUnique({where:{id:orderId}});
  if(!order||order.paymentStatus==='paid'||order.status==='cancelled')return false;
  if(!row){await tx.order.update({where:{id:orderId},data:{status:'cancelled'}});return true;}
  const reservation=JSON.parse(row.value);if(reservation.state!=='reserved')return false;
  for(const item of reservation.items){await tx.menuItem.updateMany({where:{id:item.id,stockCount:{not:null}},data:{stockCount:{increment:item.qty}}});}
  await tx.setting.update({where:{key},data:{value:JSON.stringify({...reservation,state:'released'})}});
  await tx.order.update({where:{id:orderId},data:{status:'cancelled'}});return true;
 });
}
export async function expireUnpaidInventory() {
 const rows=await db.setting.findMany({where:{key:{startsWith:'inventory:'}}});let released=0;
 for(const row of rows){const value=JSON.parse(row.value);if(value.state==='reserved'&&Date.parse(value.expiresAt)<=Date.now()){const order=await db.order.findUnique({where:{id:row.key.slice(10)}});if(order?.status==='awaiting'&&order.paymentStatus!=='paid'&&await releaseOrderInventory(order.id))released++;}}
 return released;
}
