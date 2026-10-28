// Loyalty checks moved to node-engagement.mts when loyalty moved onto the engagement ledger (the old LoyaltyProfile tables are no longer written).
/** Runs inside an extracted client kit against its actual Prisma/SQLite stack. */
import assert from 'node:assert/strict';
import {db} from './src/lib/db';
import {priceCart,nextOrderNumber} from './src/lib/orders';
import {createReservedOrder,releaseOrderInventory} from './src/lib/order-transaction';
const item=await db.menuItem.findFirstOrThrow({where:{active:true}});
await db.menuItem.update({where:{id:item.id},data:{stockCount:2,inStock:true}});
assert.equal((await priceCart([{id:item.id,qty:50},{id:item.id,qty:50}])).clean.length,0);
const numbers=await Promise.all(Array.from({length:30},()=>nextOrderNumber()));assert.equal(new Set(numbers).size,30);
const data={type:'pickup',status:'new',customerName:'Synthetic integrity',phone:'+37060000000',itemsJson:JSON.stringify([{id:item.id,name:item.name,price:item.price,qty:1}]),total:item.price,historyJson:'[]',trackToken:'synthetic-private-track'};
const operation='controlled-checkout-0001';
const first=await createReservedOrder(data,operation),replay=await createReservedOrder(data,operation);assert.equal(first.id,replay.id);assert.equal((await db.menuItem.findUniqueOrThrow({where:{id:item.id}})).stockCount,1);
await assert.rejects(createReservedOrder({...data,total:item.price+1},operation));
const competing=await Promise.allSettled(Array.from({length:5},(_,i)=>createReservedOrder(data,'competing-checkout-000'+i)));assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);assert.equal((await db.menuItem.findUniqueOrThrow({where:{id:item.id}})).stockCount,0);
assert.equal(await releaseOrderInventory(first.id),true);assert.equal(await releaseOrderInventory(first.id),false);assert.equal((await db.menuItem.findUniqueOrThrow({where:{id:item.id}})).stockCount,1);
console.log(JSON.stringify({runtime:'actual Prisma + isolated SQLite',checks:['aggregate-stock','30 unique concurrent numbers','idempotent-checkout','conditional-stock','stock-release'],status:'PASS'}));await db.$disconnect();
