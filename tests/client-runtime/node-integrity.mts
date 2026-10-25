/** Runs inside an extracted client kit against its actual Prisma/SQLite stack. */
import assert from 'node:assert/strict';
import {db} from './src/lib/db';
import {priceCart,nextOrderNumber} from './src/lib/orders';
import {awardForOrder,redeemReward,markRedemptionUsed} from './src/lib/loyalty';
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
await db.setting.upsert({where:{key:'loyalty'},create:{key:'loyalty',value:JSON.stringify({enabled:true,pointsPerEuro:1,stampGoal:8,welcomeBonus:0})},update:{value:JSON.stringify({enabled:true,pointsPerEuro:1,stampGoal:8,welcomeBonus:0})}});
const user=await db.user.create({data:{email:'synthetic-integrity@example.test',name:'Synthetic',passwordHash:'not-a-login'}}),profile=await db.loyaltyProfile.create({data:{userId:user.id,points:10}});
await db.$executeRawUnsafe(`CREATE TRIGGER reject_loyalty_balance BEFORE UPDATE ON LoyaltyProfile BEGIN SELECT RAISE(ABORT,'controlled failure'); END`);
await assert.rejects(awardForOrder({id:'controlled-order',number:'TEST',userId:user.id,total:10}));assert.equal(await db.loyaltyTransaction.count({where:{profileId:profile.id}}),0);
await db.$executeRawUnsafe('DROP TRIGGER reject_loyalty_balance');assert.deepEqual(await awardForOrder({id:'controlled-order',number:'TEST',userId:user.id,total:10}),{points:10,stamps:1});assert.equal(await awardForOrder({id:'controlled-order',number:'TEST',userId:user.id,total:10}),null);
await db.loyaltyProfile.update({where:{id:profile.id},data:{points:10}});const reward=await db.reward.create({data:{name:'Synthetic',pointsCost:10,active:true}});
const attempts=await Promise.allSettled(Array.from({length:5},()=>redeemReward(user.id,reward.id)));assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);assert.equal((await db.loyaltyProfile.findUniqueOrThrow({where:{id:profile.id}})).points,0);
const redemption=attempts.find(x=>x.status==='fulfilled');if(redemption?.status==='fulfilled'){await markRedemptionUsed(redemption.value.code);await assert.rejects(markRedemptionUsed(redemption.value.code));}
console.log(JSON.stringify({runtime:'actual Prisma + isolated SQLite',checks:['aggregate-stock','30 unique concurrent numbers','idempotent-checkout','conditional-stock','stock-release','atomic-loyalty-rollback','single-reward-redemption','single-voucher-use'],status:'PASS'}));await db.$disconnect();
