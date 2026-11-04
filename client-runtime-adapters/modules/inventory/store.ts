/** Inventory: items, locations, an append-only movement ledger, checked balances and expiring reservations.
 * No catalog, POS or payment is required; those connect by item ID when selected. */
import type {DatabaseSync} from 'node:sqlite';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,id as validId,iso,actor,stamp,oneOf,newId,stockHoldsSchema,type Row} from '../../kernel/node/kernel.ts';

export type MovementKind='receive'|'adjust'|'sell'|'return'|'transfer'|'count';
const reasons=['damaged','expired','lost','found','correction','other'] as const;

export class InventoryStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS inventory_items (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL, reorder_level INTEGER NOT NULL, active INTEGER NOT NULL,
    revision INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,sku));
   CREATE TABLE IF NOT EXISTS inventory_locations (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS inventory_balances (
    tenant_id TEXT NOT NULL, item_id TEXT NOT NULL, location_id TEXT NOT NULL, on_hand INTEGER NOT NULL, reserved INTEGER NOT NULL,
    CHECK(on_hand>=0 AND reserved>=0 AND reserved<=on_hand), PRIMARY KEY(tenant_id,item_id,location_id));
   CREATE TABLE IF NOT EXISTS inventory_movements (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, item_id TEXT NOT NULL, location_id TEXT NOT NULL, kind TEXT NOT NULL, quantity INTEGER NOT NULL,
    reason TEXT, reference TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS inventory_movement_item ON inventory_movements(tenant_id,item_id,location_id,at);
   CREATE TABLE IF NOT EXISTS inventory_reservations (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, item_id TEXT NOT NULL, location_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
    state TEXT NOT NULL CHECK(state IN ('active','consumed','released','expired')), reference TEXT, expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS inventory_reservation_expiry ON inventory_reservations(tenant_id,state,expires_at);
   ${stockHoldsSchema}
   DROP VIEW IF EXISTS growth_inventory_available_v1;
   CREATE VIEW growth_inventory_available_v1 AS SELECT i.tenant_id, i.sku,
    coalesce((SELECT sum(b.on_hand-b.reserved) FROM inventory_balances b WHERE b.tenant_id=i.tenant_id AND b.item_id=i.id),0)
    -coalesce((SELECT sum(h.quantity) FROM growth_stock_holds h WHERE h.tenant_id=i.tenant_id AND h.sku=i.sku AND h.applied=0 AND h.state IN ('held','sold')),0) AS available
    FROM inventory_items i WHERE i.active=1;`);
  appendOnly(this.db,'inventory_movements');
 }
 saveItem(itemId:string,input:{sku:string;name:string;unit:string;reorderLevel:number;active:boolean},expectedRevision:number,by:string,now:string){
  validId(itemId);const who=actor(by),at=iso(now),sku=text(input?.sku,64,'invalid_item','SKU'),name=text(input?.name,200,'invalid_item','Name'),unit=text(input?.unit,20,'invalid_item','Unit'),reorder=whole(input?.reorderLevel,0,1e9,'invalid_item','Reorder level');
  if(typeof input.active!=='boolean')bad('invalid_item','Active must be true or false.');
  return this.tx(()=>{
   const old=this.get('SELECT revision FROM inventory_items WHERE tenant_id=? AND id=?',this.tenant,itemId);
   if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The item changed; reload it before saving.');
   const clash=this.get('SELECT id FROM inventory_items WHERE tenant_id=? AND sku=? AND id<>?',this.tenant,sku,itemId);if(clash)bad('conflict','Another item already uses this SKU.');
   if(old)this.run('UPDATE inventory_items SET sku=?,name=?,unit=?,reorder_level=?,active=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',sku,name,unit,reorder,input.active?1:0,at,who,this.tenant,itemId);
   else this.run('INSERT INTO inventory_items(tenant_id,id,sku,name,unit,reorder_level,active,revision,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,1,?,?)',this.tenant,itemId,sku,name,unit,reorder,input.active?1:0,at,who);
   return {id:itemId,revision:expectedRevision+1};
  });
 }
 saveLocation(locationId:string,name:string,expectedRevision:number,now:string){
  validId(locationId);const n=text(name,120,'invalid_location','Name'),at=iso(now);
  return this.tx(()=>{
   const old=this.get('SELECT revision FROM inventory_locations WHERE tenant_id=? AND id=?',this.tenant,locationId);
   if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The location changed; reload it before saving.');
   if(old)this.run('UPDATE inventory_locations SET name=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',n,at,this.tenant,locationId);
   else this.run('INSERT INTO inventory_locations(tenant_id,id,name,revision,updated_at) VALUES(?,?,?,1,?)',this.tenant,locationId,n,at);
   return {id:locationId,revision:expectedRevision+1};
  });
 }
 private requireRefs(itemId:string,locationId:string){
  const item=this.get('SELECT active FROM inventory_items WHERE tenant_id=? AND id=?',this.tenant,validId(itemId));if(!item)bad('not_found','Item not found.');
  if(!this.get('SELECT 1 FROM inventory_locations WHERE tenant_id=? AND id=?',this.tenant,validId(locationId)))bad('not_found','Location not found.');
  return {active:!!Number(item!.active)};
 }
 private balance(itemId:string,locationId:string){
  this.run('INSERT INTO inventory_balances(tenant_id,item_id,location_id,on_hand,reserved) VALUES(?,?,?,0,0) ON CONFLICT DO NOTHING',this.tenant,itemId,locationId);
  const r=this.get('SELECT on_hand,reserved FROM inventory_balances WHERE tenant_id=? AND item_id=? AND location_id=?',this.tenant,itemId,locationId)!;
  return {onHand:Number(r.on_hand),reserved:Number(r.reserved)};
 }
 /** Stock held for online-store orders (shared hold ledger) is not available to other sales, counts or reservations. */
 private guardHolds(itemId:string,delta:number){
  if(delta>=0)return;
  const held=Number(this.get("SELECT coalesce(sum(h.quantity),0) q FROM growth_stock_holds h JOIN inventory_items i ON i.tenant_id=h.tenant_id AND i.sku=h.sku WHERE h.tenant_id=? AND i.id=? AND h.applied=0 AND h.state IN ('held','sold')",this.tenant,itemId)!.q);
  if(!held)return;
  const free=Number(this.get('SELECT coalesce(sum(on_hand-reserved),0) a FROM inventory_balances WHERE tenant_id=? AND item_id=?',this.tenant,itemId)!.a);
  if(free+delta<held)bad('insufficient','That stock is held for online orders.');
 }
 private move(itemId:string,locationId:string,kind:MovementKind,quantity:number,who:string,at:string,reason?:string,reference?:string,guard=true){
  if(quantity===0)return;
  if(guard&&kind!=='transfer')this.guardHolds(itemId,quantity);
  const b=this.balance(itemId,locationId);
  if(b.onHand+quantity<b.reserved)bad('insufficient',quantity<0&&b.onHand+quantity>=0?'That stock is reserved.':'Not enough stock on hand.');
  this.run('INSERT INTO inventory_movements(tenant_id,id,item_id,location_id,kind,quantity,reason,reference,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,newId(),itemId,locationId,kind,quantity,reason??null,reference??null,at,who);
  this.run('UPDATE inventory_balances SET on_hand=on_hand+? WHERE tenant_id=? AND item_id=? AND location_id=?',quantity,this.tenant,itemId,locationId);
 }
 /** Receive, sell, return or adjust stock. Each request key applies once. */
 record(input:{itemId:string;locationId:string;kind:'receive'|'sell'|'return'|'adjust';quantity:number;reason?:string;reference?:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),kind=oneOf(input?.kind,['receive','sell','return','adjust'] as const,'invalid_movement','Movement');
  const q=kind==='adjust'?whole(input.quantity,-1e9,1e9,'invalid_movement','Quantity'):whole(input.quantity,1,1e9,'invalid_movement','Quantity');
  if(kind==='adjust'&&q===0)bad('invalid_movement','An adjustment must change the quantity.');
  const reason=kind==='adjust'?oneOf(input.reason,reasons,'invalid_movement','Reason'):undefined,reference=optionalText(input.reference,120,'invalid_movement','Reference');
  return this.command('inventory:record',input.requestKey,{...input},now,()=>{
   const ref=this.requireRefs(input.itemId,input.locationId);if(!ref.active&&kind==='receive')bad('invalid_state','The item is inactive.');
   this.move(input.itemId,input.locationId,kind,kind==='sell'?-q:q,who,at,reason,reference);
   return {...this.balance(input.itemId,input.locationId)};
  });
 }
 transfer(input:{itemId:string;from:string;to:string;quantity:number;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),q=whole(input?.quantity,1,1e9,'invalid_movement','Quantity');if(input.from===input.to)bad('invalid_movement','Choose two different locations.');
  return this.command('inventory:transfer',input.requestKey,{...input},now,()=>{
   this.requireRefs(input.itemId,input.from);this.requireRefs(input.itemId,input.to);
   this.move(input.itemId,input.from,'transfer',-q,who,at,undefined,'to:'+input.to);this.move(input.itemId,input.to,'transfer',q,who,at,undefined,'from:'+input.from);
   return {from:this.balance(input.itemId,input.from),to:this.balance(input.itemId,input.to)};
  });
 }
 /** A physical count records the difference as one movement against the stock that existed at that moment. */
 count(input:{itemId:string;locationId:string;counted:number;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now),counted=whole(input?.counted,0,1e9,'invalid_movement','Counted quantity');
  return this.command('inventory:count',input.requestKey,{...input},now,()=>{
   this.requireRefs(input.itemId,input.locationId);const b=this.balance(input.itemId,input.locationId);
   if(counted<b.reserved)bad('insufficient','The count is below reserved stock; release reservations first.');
   this.move(input.itemId,input.locationId,'count',counted-b.onHand,who,at,'count');return {...this.balance(input.itemId,input.locationId),difference:counted-b.onHand};
  });
 }
 /** Hold stock for an order or booking until consumed, released or expired. */
 reserve(input:{itemId:string;locationId:string;quantity:number;minutes:number;reference?:string;requestKey:string},now:string){
  const q=whole(input?.quantity,1,1e9,'invalid_reservation','Quantity'),minutes=whole(input.minutes,1,60*24*30,'invalid_reservation','Hold minutes'),at=stamp(now),reference=optionalText(input.reference,120,'invalid_reservation','Reference');
  return this.command('inventory:reserve',input.requestKey,{...input},now,()=>{
   const ref=this.requireRefs(input.itemId,input.locationId);if(!ref.active)bad('invalid_state','The item is inactive.');
   this.expire(now);const b=this.balance(input.itemId,input.locationId);if(b.onHand-b.reserved<q)bad('insufficient','Not enough stock is available.');this.guardHolds(input.itemId,-q);
   const rid=newId(),stampIso=new Date(at).toISOString();
   this.run("INSERT INTO inventory_reservations(tenant_id,id,item_id,location_id,quantity,state,reference,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?,?,?)",this.tenant,rid,input.itemId,input.locationId,q,reference??null,new Date(at+minutes*60000).toISOString(),stampIso,stampIso);
   this.run('UPDATE inventory_balances SET reserved=reserved+? WHERE tenant_id=? AND item_id=? AND location_id=?',q,this.tenant,input.itemId,input.locationId);
   return {reservationId:rid,expiresAt:new Date(at+minutes*60000).toISOString()};
  });
 }
 private settle(reservationId:string,to:'consumed'|'released',by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.tx(()=>{
   this.expire(now);
   const r=this.get('SELECT * FROM inventory_reservations WHERE tenant_id=? AND id=?',this.tenant,reservationId);if(!r)bad('not_found','Reservation not found.');
   if(r!.state===to)return {state:to,changed:false};if(r!.state!=='active')bad('invalid_state','The reservation is '+String(r!.state)+'.');
   const q=Number(r!.quantity),item=String(r!.item_id),loc=String(r!.location_id);
   this.run("UPDATE inventory_reservations SET state=?,updated_at=? WHERE tenant_id=? AND id=?",to,at,this.tenant,reservationId);
   this.run('UPDATE inventory_balances SET reserved=reserved-? WHERE tenant_id=? AND item_id=? AND location_id=?',q,this.tenant,item,loc);
   if(to==='consumed')this.move(item,loc,'sell',-q,who,at,undefined,'reservation:'+reservationId);
   return {state:to,changed:true};
  });
 }
 consume(reservationId:string,by:string,now:string){return this.settle(reservationId,'consumed',by,now);}
 release(reservationId:string,by:string,now:string){return this.settle(reservationId,'released',by,now);}
 /** Expired holds stop protecting stock; safe to call from any write or a scheduled job. */
 expire(now:string){
  const at=iso(now);
  return this.tx(()=>{
   const rows=this.all("SELECT id,item_id,location_id,quantity FROM inventory_reservations WHERE tenant_id=? AND state='active' AND expires_at<=?",this.tenant,at);
   for(const r of rows){this.run("UPDATE inventory_reservations SET state='expired',updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,String(r.id));this.run('UPDATE inventory_balances SET reserved=reserved-? WHERE tenant_id=? AND item_id=? AND location_id=?',Number(r.quantity),this.tenant,String(r.item_id),String(r.location_id));}
   return {expired:rows.length};
  });
 }
 stock(now?:string){
  if(now)this.expire(now);
  return this.all(`SELECT i.id itemId,i.sku,i.name,i.unit,i.reorder_level reorderLevel,i.active,l.id locationId,l.name locationName,coalesce(b.on_hand,0) onHand,coalesce(b.reserved,0) reserved
   FROM inventory_items i CROSS JOIN inventory_locations l LEFT JOIN inventory_balances b ON b.tenant_id=i.tenant_id AND b.item_id=i.id AND b.location_id=l.id
   WHERE i.tenant_id=? AND l.tenant_id=? ORDER BY i.sku,l.id LIMIT 2000`,this.tenant,this.tenant).map(r=>({itemId:String(r.itemId),sku:String(r.sku),name:String(r.name),unit:String(r.unit),locationId:String(r.locationId),locationName:String(r.locationName),onHand:Number(r.onHand),reserved:Number(r.reserved),available:Number(r.onHand)-Number(r.reserved),active:!!Number(r.active),lowStock:!!Number(r.active)&&Number(r.onHand)-Number(r.reserved)<=Number(r.reorderLevel)}));
 }
 movements(itemId:string,limit=200){
  validId(itemId);whole(limit,1,1000,'invalid_request','The page size');
  return this.all('SELECT * FROM inventory_movements WHERE tenant_id=? AND item_id=? ORDER BY at DESC,rowid DESC LIMIT ?',this.tenant,itemId,limit).map(r=>({id:String(r.id),locationId:String(r.location_id),kind:String(r.kind),quantity:Number(r.quantity),reason:r.reason?String(r.reason):null,reference:r.reference?String(r.reference):null,at:String(r.at),by:String(r.by_actor)}));
 }
 reservations(state='active'){oneOf(state,['active','consumed','released','expired'] as const);return this.all('SELECT * FROM inventory_reservations WHERE tenant_id=? AND state=? ORDER BY expires_at LIMIT 500',this.tenant,state).map(r=>({id:String(r.id),itemId:String(r.item_id),locationId:String(r.location_id),quantity:Number(r.quantity),state:String(r.state),reference:r.reference?String(r.reference):null,expiresAt:String(r.expires_at)}));}
 listItems(){return this.all('SELECT * FROM inventory_items WHERE tenant_id=? ORDER BY sku LIMIT 2000',this.tenant).map(r=>({id:String(r.id),sku:String(r.sku),name:String(r.name),unit:String(r.unit),reorderLevel:Number(r.reorder_level),active:!!Number(r.active),revision:Number(r.revision)}));}
 listLocations(){return this.all('SELECT id,name,revision FROM inventory_locations WHERE tenant_id=? ORDER BY id',this.tenant).map(r=>({id:String(r.id),name:String(r.name),revision:Number(r.revision)}));}
 /** Records completed online-store orders as sales at one location, each hold exactly once. A hold without a matching item
  * or without enough stock there stays pending and is reported; nothing is applied partially. */
 applyHolds(input:{locationId:string;requestKey:string},by:string,now:string){
  const who=actor(by),at=iso(now);
  return this.command('inventory:apply-holds',input?.requestKey,{locationId:input?.locationId},now,()=>{
   if(!this.get('SELECT 1 FROM inventory_locations WHERE tenant_id=? AND id=?',this.tenant,validId(input.locationId)))bad('not_found','Location not found.');
   const applied:string[]=[],pending:{reference:string;sku:string;problem:string}[]=[];
   for(const h of this.all("SELECT source,reference,sku,quantity FROM growth_stock_holds WHERE tenant_id=? AND state='sold' AND applied=0 ORDER BY created_at,reference,sku",this.tenant)){
    const ref=String(h.source)+':'+String(h.reference),item=this.get('SELECT id FROM inventory_items WHERE tenant_id=? AND sku=?',this.tenant,String(h.sku));
    if(!item){pending.push({reference:ref,sku:String(h.sku),problem:'No inventory item has this SKU.'});continue;}
    const b=this.balance(String(item.id),input.locationId),q=Number(h.quantity);
    if(b.onHand-q<b.reserved){pending.push({reference:ref,sku:String(h.sku),problem:'Not enough unreserved stock at this location.'});continue;}
    this.run('UPDATE growth_stock_holds SET applied=1,updated_at=? WHERE tenant_id=? AND source=? AND reference=? AND sku=?',at,this.tenant,String(h.source),String(h.reference),String(h.sku));
    this.move(String(item.id),input.locationId,'sell',-q,who,at,undefined,'order:'+ref,false);applied.push(ref+':'+String(h.sku));}
   return {applied,pending};
  });
 }
 /** Holds from online orders that inventory has not recorded yet: held (open order) or sold (completed, not applied). */
 holds(){return this.all("SELECT source,reference,sku,quantity,state,created_at FROM growth_stock_holds WHERE tenant_id=? AND applied=0 AND state IN ('held','sold') ORDER BY created_at,reference,sku LIMIT 500",this.tenant).map(r=>({source:String(r.source),reference:String(r.reference),sku:String(r.sku),quantity:Number(r.quantity),state:String(r.state),createdAt:String(r.created_at)}));}
 /** Balances must equal the movement sum and active reservations; any difference is reported, never silently repaired. */
 reconcile(){
  const rows=this.all(`SELECT b.item_id,b.location_id,b.on_hand,b.reserved,
    coalesce((SELECT sum(quantity) FROM inventory_movements m WHERE m.tenant_id=b.tenant_id AND m.item_id=b.item_id AND m.location_id=b.location_id),0) moved,
    coalesce((SELECT sum(quantity) FROM inventory_reservations r WHERE r.tenant_id=b.tenant_id AND r.item_id=b.item_id AND r.location_id=b.location_id AND r.state='active'),0) held
   FROM inventory_balances b WHERE b.tenant_id=?`,this.tenant);
  const mismatches=rows.filter(r=>Number(r.on_hand)!==Number(r.moved)||Number(r.reserved)!==Number(r.held)).map(r=>({itemId:String(r.item_id),locationId:String(r.location_id),onHand:Number(r.on_hand),movementSum:Number(r.moved),reserved:Number(r.reserved),activeHolds:Number(r.held)}));
  return {checked:rows.length,mismatches};
 }
}
export type {Row};
