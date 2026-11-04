<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Inventory;
use Alma\Growth\{ScopedStore,V};

/** Inventory (PHP twin of ../store.ts and ../api.ts): items, locations, an append-only movement ledger, checked balances and
 * expiring reservations. No catalog, POS or payment is required. */
final class Store extends ScopedStore {
 private const REASONS=['damaged','expired','lost','found','correction','other'];
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS inventory_items (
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
   CREATE INDEX IF NOT EXISTS inventory_reservation_expiry ON inventory_reservations(tenant_id,state,expires_at);");
  $this->db->exec(self::STOCK_HOLDS);
  $this->db->exec("DROP VIEW IF EXISTS growth_inventory_available_v1;
   CREATE VIEW growth_inventory_available_v1 AS SELECT i.tenant_id, i.sku,
    coalesce((SELECT sum(b.on_hand-b.reserved) FROM inventory_balances b WHERE b.tenant_id=i.tenant_id AND b.item_id=i.id),0)
    -coalesce((SELECT sum(h.quantity) FROM growth_stock_holds h WHERE h.tenant_id=i.tenant_id AND h.sku=i.sku AND h.applied=0 AND h.state IN ('held','sold')),0) AS available
    FROM inventory_items i WHERE i.active=1;");
  self::appendOnly($this->db,'inventory_movements');
 }
 public function saveItem(string $itemId,mixed $input,mixed $expected,string $by,string $now):array{
  V::id($itemId);$in=is_array($input)?$input:[];$who=V::actor($by);$at=V::iso($now);$sku=V::text($in['sku']??null,64,'invalid_item','SKU');$name=V::text($in['name']??null,200,'invalid_item','Name');$unit=V::text($in['unit']??null,20,'invalid_item','Unit');$reorder=V::whole($in['reorderLevel']??null,0,1e9,'invalid_item','Reorder level');
  if(!is_bool($in['active']??null))V::bad('invalid_item','Active must be true or false.');$active=$in['active'];
  return $this->tx(function()use($itemId,$expected,$sku,$name,$unit,$reorder,$active,$at,$who){
   $old=$this->get('SELECT revision FROM inventory_items WHERE tenant_id=? AND id=?',$this->tenant,$itemId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The item changed; reload it before saving.');
   if($this->get('SELECT id FROM inventory_items WHERE tenant_id=? AND sku=? AND id<>?',$this->tenant,$sku,$itemId))V::bad('conflict','Another item already uses this SKU.');
   if($old)$this->run('UPDATE inventory_items SET sku=?,name=?,unit=?,reorder_level=?,active=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$sku,$name,$unit,$reorder,$active?1:0,$at,$who,$this->tenant,$itemId);
   else $this->run('INSERT INTO inventory_items(tenant_id,id,sku,name,unit,reorder_level,active,revision,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,1,?,?)',$this->tenant,$itemId,$sku,$name,$unit,$reorder,$active?1:0,$at,$who);
   return ['id'=>$itemId,'revision'=>$expected+1];
  });
 }
 public function saveLocation(string $locationId,string $name,mixed $expected,string $now):array{
  V::id($locationId);$n=V::text($name,120,'invalid_location','Name');$at=V::iso($now);
  return $this->tx(function()use($locationId,$n,$expected,$at){$old=$this->get('SELECT revision FROM inventory_locations WHERE tenant_id=? AND id=?',$this->tenant,$locationId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The location changed; reload it before saving.');
   if($old)$this->run('UPDATE inventory_locations SET name=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',$n,$at,$this->tenant,$locationId);else $this->run('INSERT INTO inventory_locations(tenant_id,id,name,revision,updated_at) VALUES(?,?,?,1,?)',$this->tenant,$locationId,$n,$at);
   return ['id'=>$locationId,'revision'=>$expected+1];});
 }
 private function requireRefs(mixed $itemId,mixed $locationId):array{
  $item=$this->get('SELECT active FROM inventory_items WHERE tenant_id=? AND id=?',$this->tenant,V::id($itemId));if(!$item)V::bad('not_found','Item not found.');
  if(!$this->get('SELECT 1 FROM inventory_locations WHERE tenant_id=? AND id=?',$this->tenant,V::id($locationId)))V::bad('not_found','Location not found.');
  return ['active'=>(bool)(int)$item['active']];
 }
 private function balance(string $itemId,string $locationId):array{
  $this->run('INSERT INTO inventory_balances(tenant_id,item_id,location_id,on_hand,reserved) VALUES(?,?,?,0,0) ON CONFLICT DO NOTHING',$this->tenant,$itemId,$locationId);
  $r=$this->get('SELECT on_hand,reserved FROM inventory_balances WHERE tenant_id=? AND item_id=? AND location_id=?',$this->tenant,$itemId,$locationId);return ['onHand'=>(int)$r['on_hand'],'reserved'=>(int)$r['reserved']];
 }
 /** Stock held for online-store orders (shared hold ledger) is not available to other sales, counts or reservations. */
 private function guardHolds(string $itemId,int $delta):void{
  if($delta>=0)return;
  $held=(int)$this->get("SELECT coalesce(sum(h.quantity),0) q FROM growth_stock_holds h JOIN inventory_items i ON i.tenant_id=h.tenant_id AND i.sku=h.sku WHERE h.tenant_id=? AND i.id=? AND h.applied=0 AND h.state IN ('held','sold')",$this->tenant,$itemId)['q'];
  if(!$held)return;
  $free=(int)$this->get('SELECT coalesce(sum(on_hand-reserved),0) a FROM inventory_balances WHERE tenant_id=? AND item_id=?',$this->tenant,$itemId)['a'];
  if($free+$delta<$held)V::bad('insufficient','That stock is held for online orders.');
 }
 private function move(string $itemId,string $locationId,string $kind,int $quantity,string $who,string $at,?string $reason=null,?string $reference=null,bool $guard=true):void{
  if($quantity===0)return;if($guard&&$kind!=='transfer')$this->guardHolds($itemId,$quantity);$b=$this->balance($itemId,$locationId);
  if($b['onHand']+$quantity<$b['reserved'])V::bad('insufficient',$quantity<0&&$b['onHand']+$quantity>=0?'That stock is reserved.':'Not enough stock on hand.');
  $this->run('INSERT INTO inventory_movements(tenant_id,id,item_id,location_id,kind,quantity,reason,reference,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$itemId,$locationId,$kind,$quantity,$reason,$reference,$at,$who);
  $this->run('UPDATE inventory_balances SET on_hand=on_hand+? WHERE tenant_id=? AND item_id=? AND location_id=?',$quantity,$this->tenant,$itemId,$locationId);
 }
 /** Receive, sell, return or adjust stock. Each request key applies once. */
 public function record(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$kind=V::oneOf($in['kind']??null,['receive','sell','return','adjust'],'invalid_movement','Movement');
  $q=$kind==='adjust'?V::whole($in['quantity']??null,-1e9,1e9,'invalid_movement','Quantity'):V::whole($in['quantity']??null,1,1e9,'invalid_movement','Quantity');
  if($kind==='adjust'&&$q===0)V::bad('invalid_movement','An adjustment must change the quantity.');
  $reason=$kind==='adjust'?V::oneOf($in['reason']??null,self::REASONS,'invalid_movement','Reason'):null;$reference=V::optionalText($in['reference']??null,120,'invalid_movement','Reference');
  return $this->command('inventory:record',$in['requestKey']??null,$in,$now,function()use($in,$kind,$q,$who,$at,$reason,$reference){
   $ref=$this->requireRefs($in['itemId']??null,$in['locationId']??null);if(!$ref['active']&&$kind==='receive')V::bad('invalid_state','The item is inactive.');
   $this->move($in['itemId'],$in['locationId'],$kind,$kind==='sell'?-$q:$q,$who,$at,$reason,$reference);return $this->balance($in['itemId'],$in['locationId']);
  });
 }
 public function transfer(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$q=V::whole($in['quantity']??null,1,1e9,'invalid_movement','Quantity');if(($in['from']??null)===($in['to']??null))V::bad('invalid_movement','Choose two different locations.');
  return $this->command('inventory:transfer',$in['requestKey']??null,$in,$now,function()use($in,$q,$who,$at){
   $this->requireRefs($in['itemId']??null,$in['from']??null);$this->requireRefs($in['itemId'],$in['to']??null);
   $this->move($in['itemId'],$in['from'],'transfer',-$q,$who,$at,null,'to:'.$in['to']);$this->move($in['itemId'],$in['to'],'transfer',$q,$who,$at,null,'from:'.$in['from']);
   return ['from'=>$this->balance($in['itemId'],$in['from']),'to'=>$this->balance($in['itemId'],$in['to'])];
  });
 }
 /** A physical count records the difference as one movement against the stock that existed at that moment. */
 public function count(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$counted=V::whole($in['counted']??null,0,1e9,'invalid_movement','Counted quantity');
  return $this->command('inventory:count',$in['requestKey']??null,$in,$now,function()use($in,$counted,$who,$at){
   $this->requireRefs($in['itemId']??null,$in['locationId']??null);$b=$this->balance($in['itemId'],$in['locationId']);
   if($counted<$b['reserved'])V::bad('insufficient','The count is below reserved stock; release reservations first.');
   $this->move($in['itemId'],$in['locationId'],'count',$counted-$b['onHand'],$who,$at,'count');return $this->balance($in['itemId'],$in['locationId'])+['difference'=>$counted-$b['onHand']];
  });
 }
 /** Hold stock for an order or booking until consumed, released or expired. */
 public function reserve(array $in,string $now):array{
  $q=V::whole($in['quantity']??null,1,1e9,'invalid_reservation','Quantity');$minutes=V::whole($in['minutes']??null,1,60*24*30,'invalid_reservation','Hold minutes');$at=V::stamp($now);$reference=V::optionalText($in['reference']??null,120,'invalid_reservation','Reference');
  return $this->command('inventory:reserve',$in['requestKey']??null,$in,$now,function()use($in,$q,$minutes,$at,$reference,$now){
   $ref=$this->requireRefs($in['itemId']??null,$in['locationId']??null);if(!$ref['active'])V::bad('invalid_state','The item is inactive.');
   $this->expire($now);$b=$this->balance($in['itemId'],$in['locationId']);if($b['onHand']-$b['reserved']<$q)V::bad('insufficient','Not enough stock is available.');$this->guardHolds($in['itemId'],-$q);
   $rid=V::newId();$stamp=V::isoMs($at);$exp=V::isoMs($at+$minutes*60000);
   $this->run("INSERT INTO inventory_reservations(tenant_id,id,item_id,location_id,quantity,state,reference,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?,?,?)",$this->tenant,$rid,$in['itemId'],$in['locationId'],$q,$reference,$exp,$stamp,$stamp);
   $this->run('UPDATE inventory_balances SET reserved=reserved+? WHERE tenant_id=? AND item_id=? AND location_id=?',$q,$this->tenant,$in['itemId'],$in['locationId']);
   return ['reservationId'=>$rid,'expiresAt'=>$exp];
  });
 }
 private function settle(string $reservationId,string $to,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($reservationId,$to,$who,$at,$now){
   $this->expire($now);$r=$this->get('SELECT * FROM inventory_reservations WHERE tenant_id=? AND id=?',$this->tenant,$reservationId);if(!$r)V::bad('not_found','Reservation not found.');
   if($r['state']===$to)return ['state'=>$to,'changed'=>false];if($r['state']!=='active')V::bad('invalid_state','The reservation is '.$r['state'].'.');
   $q=(int)$r['quantity'];$item=$r['item_id'];$loc=$r['location_id'];
   $this->run('UPDATE inventory_reservations SET state=?,updated_at=? WHERE tenant_id=? AND id=?',$to,$at,$this->tenant,$reservationId);
   $this->run('UPDATE inventory_balances SET reserved=reserved-? WHERE tenant_id=? AND item_id=? AND location_id=?',$q,$this->tenant,$item,$loc);
   if($to==='consumed')$this->move($item,$loc,'sell',-$q,$who,$at,null,'reservation:'.$reservationId);
   return ['state'=>$to,'changed'=>true];
  });
 }
 public function consume(string $id,string $by,string $now):array{return $this->settle($id,'consumed',$by,$now);}
 public function release(string $id,string $by,string $now):array{return $this->settle($id,'released',$by,$now);}
 /** Expired holds stop protecting stock; safe to call from any write or a scheduled job. */
 public function expire(string $now):array{
  $at=V::iso($now);
  return $this->tx(function()use($at){$rows=$this->all("SELECT id,item_id,location_id,quantity FROM inventory_reservations WHERE tenant_id=? AND state='active' AND expires_at<=?",$this->tenant,$at);
   foreach($rows as $r){$this->run("UPDATE inventory_reservations SET state='expired',updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$r['id']);$this->run('UPDATE inventory_balances SET reserved=reserved-? WHERE tenant_id=? AND item_id=? AND location_id=?',(int)$r['quantity'],$this->tenant,$r['item_id'],$r['location_id']);}
   return ['expired'=>count($rows)];});
 }
 public function stock(?string $now=null):array{
  if($now)$this->expire($now);
  return array_map(fn($r)=>['itemId'=>$r['itemId'],'sku'=>$r['sku'],'name'=>$r['name'],'unit'=>$r['unit'],'locationId'=>$r['locationId'],'locationName'=>$r['locationName'],'onHand'=>(int)$r['onHand'],'reserved'=>(int)$r['reserved'],'available'=>(int)$r['onHand']-(int)$r['reserved'],'active'=>(bool)(int)$r['active'],'lowStock'=>(bool)(int)$r['active']&&(int)$r['onHand']-(int)$r['reserved']<=(int)$r['reorderLevel']],
   $this->all("SELECT i.id itemId,i.sku,i.name,i.unit,i.reorder_level reorderLevel,i.active,l.id locationId,l.name locationName,coalesce(b.on_hand,0) onHand,coalesce(b.reserved,0) reserved
   FROM inventory_items i CROSS JOIN inventory_locations l LEFT JOIN inventory_balances b ON b.tenant_id=i.tenant_id AND b.item_id=i.id AND b.location_id=l.id
   WHERE i.tenant_id=? AND l.tenant_id=? ORDER BY i.sku,l.id LIMIT 2000",$this->tenant,$this->tenant));
 }
 public function movements(string $itemId,int $limit=200):array{V::id($itemId);V::whole($limit,1,1000,'invalid_request','The page size');
  return array_map(fn($r)=>['id'=>$r['id'],'locationId'=>$r['location_id'],'kind'=>$r['kind'],'quantity'=>(int)$r['quantity'],'reason'=>$r['reason']?:null,'reference'=>$r['reference']?:null,'at'=>$r['at'],'by'=>$r['by_actor']],$this->all('SELECT * FROM inventory_movements WHERE tenant_id=? AND item_id=? ORDER BY at DESC,rowid DESC LIMIT ?',$this->tenant,$itemId,$limit));}
 public function reservations(string $state='active'):array{V::oneOf($state,['active','consumed','released','expired']);return array_map(fn($r)=>['id'=>$r['id'],'itemId'=>$r['item_id'],'locationId'=>$r['location_id'],'quantity'=>(int)$r['quantity'],'state'=>$r['state'],'reference'=>$r['reference']?:null,'expiresAt'=>$r['expires_at']],$this->all('SELECT * FROM inventory_reservations WHERE tenant_id=? AND state=? ORDER BY expires_at LIMIT 500',$this->tenant,$state));}
 public function listItems():array{return array_map(fn($r)=>['id'=>$r['id'],'sku'=>$r['sku'],'name'=>$r['name'],'unit'=>$r['unit'],'reorderLevel'=>(int)$r['reorder_level'],'active'=>(bool)(int)$r['active'],'revision'=>(int)$r['revision']],$this->all('SELECT * FROM inventory_items WHERE tenant_id=? ORDER BY sku LIMIT 2000',$this->tenant));}
 public function listLocations():array{return array_map(fn($r)=>['id'=>$r['id'],'name'=>$r['name'],'revision'=>(int)$r['revision']],$this->all('SELECT id,name,revision FROM inventory_locations WHERE tenant_id=? ORDER BY id',$this->tenant));}
 /** Records completed online-store orders as sales at one location, each hold exactly once. A hold without a matching item
  * or without enough stock there stays pending and is reported; nothing is applied partially. */
 public function applyHolds(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->command('inventory:apply-holds',$in['requestKey']??null,['locationId'=>$in['locationId']??null],$now,function()use($in,$who,$at){
   $loc=$in['locationId']??null;if(!$this->get('SELECT 1 FROM inventory_locations WHERE tenant_id=? AND id=?',$this->tenant,V::id($loc)))V::bad('not_found','Location not found.');
   $applied=[];$pending=[];
   foreach($this->all("SELECT source,reference,sku,quantity FROM growth_stock_holds WHERE tenant_id=? AND state='sold' AND applied=0 ORDER BY created_at,reference,sku",$this->tenant) as $h){
    $ref=$h['source'].':'.$h['reference'];$item=$this->get('SELECT id FROM inventory_items WHERE tenant_id=? AND sku=?',$this->tenant,$h['sku']);
    if(!$item){$pending[]=['reference'=>$ref,'sku'=>$h['sku'],'problem'=>'No inventory item has this SKU.'];continue;}
    $b=$this->balance($item['id'],$loc);$q=(int)$h['quantity'];
    if($b['onHand']-$q<$b['reserved']){$pending[]=['reference'=>$ref,'sku'=>$h['sku'],'problem'=>'Not enough unreserved stock at this location.'];continue;}
    $this->run('UPDATE growth_stock_holds SET applied=1,updated_at=? WHERE tenant_id=? AND source=? AND reference=? AND sku=?',$at,$this->tenant,$h['source'],$h['reference'],$h['sku']);
    $this->move($item['id'],$loc,'sell',-$q,$who,$at,null,'order:'.$ref,false);$applied[]=$ref.':'.$h['sku'];}
   return ['applied'=>$applied,'pending'=>$pending];
  });
 }
 /** Holds from online orders that inventory has not recorded yet: held (open order) or sold (completed, not applied). */
 public function holds():array{return array_map(fn($r)=>['source'=>$r['source'],'reference'=>$r['reference'],'sku'=>$r['sku'],'quantity'=>(int)$r['quantity'],'state'=>$r['state'],'createdAt'=>$r['created_at']],
  $this->all("SELECT source,reference,sku,quantity,state,created_at FROM growth_stock_holds WHERE tenant_id=? AND applied=0 AND state IN ('held','sold') ORDER BY created_at,reference,sku LIMIT 500",$this->tenant));}
 /** Balances must equal the movement sum and active reservations; any difference is reported, never silently repaired. */
 public function reconcile():array{
  $rows=$this->all("SELECT b.item_id,b.location_id,b.on_hand,b.reserved,
    coalesce((SELECT sum(quantity) FROM inventory_movements m WHERE m.tenant_id=b.tenant_id AND m.item_id=b.item_id AND m.location_id=b.location_id),0) moved,
    coalesce((SELECT sum(quantity) FROM inventory_reservations r WHERE r.tenant_id=b.tenant_id AND r.item_id=b.item_id AND r.location_id=b.location_id AND r.state='active'),0) held
   FROM inventory_balances b WHERE b.tenant_id=?",$this->tenant);
  $mis=array_values(array_map(fn($r)=>['itemId'=>$r['item_id'],'locationId'=>$r['location_id'],'onHand'=>(int)$r['on_hand'],'movementSum'=>(int)$r['moved'],'reserved'=>(int)$r['reserved'],'activeHolds'=>(int)$r['held']],array_filter($rows,fn($r)=>(int)$r['on_hand']!==(int)$r['moved']||(int)$r['reserved']!==(int)$r['held'])));
  return ['checked'=>count($rows),'mismatches'=>$mis];
 }
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'stock'=>fn($c,$p)=>['stock'=>$c['store']->stock($c['now'])],
  'items'=>fn($c,$p)=>['items'=>$c['store']->listItems(),'locations'=>$c['store']->listLocations()],
  'movements'=>fn($c,$p)=>['movements'=>$c['store']->movements((string)($p['itemId']??''))],
  'reservations'=>function($c,$p){$c['store']->expire($c['now']);return ['reservations'=>$c['store']->reservations(($p['state']??'')?:'active')];},
  'reconcile'=>fn($c,$p)=>$c['store']->reconcile(),
  'holds'=>fn($c,$p)=>['holds'=>$c['store']->holds()],
 ],
 'commands'=>[
  'save-item'=>fn($c,$b)=>$c['store']->saveItem(V::field($b,'id'),$b['item']??null,$b['revision']??null,$c['actor'],$c['now']),
  'save-location'=>fn($c,$b)=>$c['store']->saveLocation(V::field($b,'id'),V::field($b,'name'),$b['revision']??null,$c['now']),
  'record'=>fn($c,$b)=>$c['store']->record($b,$c['actor'],$c['now']),
  'transfer'=>fn($c,$b)=>$c['store']->transfer($b,$c['actor'],$c['now']),
  'count'=>fn($c,$b)=>$c['store']->count($b,$c['actor'],$c['now']),
  'reserve'=>fn($c,$b)=>$c['store']->reserve($b,$c['now']),
  'consume'=>fn($c,$b)=>$c['store']->consume(V::field($b,'id'),$c['actor'],$c['now']),
  'release'=>fn($c,$b)=>$c['store']->release(V::field($b,'id'),$c['actor'],$c['now']),
  'apply-holds'=>fn($c,$b)=>$c['store']->applyHolds($b,$c['actor'],$c['now']),
 ]];
