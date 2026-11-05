<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\OnlineStore;
use Alma\Growth\{ModuleError,Money,ScopedStore,V};

/** Online store (PHP twin of ../store.ts and ../api.ts): products, a public storefront, server-priced orders with optional stock,
 * pickup or delivery and manual payment modes. Order snapshots are byte-identical to Node's; nothing is shown paid until recorded. */
final class Store extends ScopedStore {
 private const MODES=['pay-on-pickup','pay-on-delivery','bank-transfer','payment-link'];
 private const FLOW=['placed'=>['confirmed','cancelled'],'confirmed'=>['ready','cancelled'],'ready'=>['completed','cancelled'],'completed'=>[],'cancelled'=>[]];
 private static function keyHash(string $k):string{return V::sha('store-order-v1:'.$k);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS store_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL, revision INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS store_products (tenant_id TEXT NOT NULL, id TEXT NOT NULL, sku TEXT NOT NULL, name TEXT NOT NULL, description TEXT, price_minor INTEGER NOT NULL CHECK(price_minor>=0), tax_bp INTEGER NOT NULL,
    active INTEGER NOT NULL, track_stock INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,sku));
   CREATE TABLE IF NOT EXISTS store_orders (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('placed','confirmed','ready','completed','cancelled')),
    payment_state TEXT NOT NULL CHECK(payment_state IN ('unpaid','paid','refunded')), payment_mode TEXT NOT NULL, fulfilment TEXT NOT NULL, customer_json TEXT, customer_email TEXT, snapshot_json TEXT NOT NULL,
    total_minor INTEGER NOT NULL, currency TEXT NOT NULL, request_hash TEXT NOT NULL, link_hash TEXT NOT NULL, payment_evidence TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number), UNIQUE(tenant_id,link_hash));
   DROP VIEW IF EXISTS growth_store_orders_v1; CREATE VIEW growth_store_orders_v1 AS SELECT tenant_id, id order_id, number, state, currency FROM store_orders; DROP VIEW IF EXISTS growth_store_order_lines_v1; CREATE VIEW growth_store_order_lines_v1 AS SELECT o.tenant_id, o.id order_id, o.number, CAST(j.key AS INTEGER)+1 line_no, json_extract(j.value,'\$.sku') sku, json_extract(j.value,'\$.quantity') quantity FROM store_orders o, json_each(o.snapshot_json,'\$.lines') j;
   CREATE TRIGGER IF NOT EXISTS store_orders_snapshot_fixed BEFORE UPDATE ON store_orders WHEN NEW.snapshot_json IS NOT OLD.snapshot_json OR NEW.total_minor<>OLD.total_minor OR NEW.number<>OLD.number BEGIN SELECT RAISE(ABORT,'append_only'); END;");
  $this->db->exec(self::STOCK_HOLDS);$this->db->exec(self::PAYMENT_ASKS);
 }
 protected function translate(\Throwable $e):\Throwable{return str_contains($e->getMessage(),'CHECK constraint failed: stock')?new ModuleError('insufficient','Not enough stock.'):parent::translate($e);}
 public function saveSettings(mixed $input,mixed $expected):array{
  $s=V::onlyKeys(V::plain($input,'invalid_settings'),['currency','open','notice','pickup','delivery','deliveryFeeMinor','paymentModes','prefix','stockAuthority'],'invalid_settings');
  foreach(['open','pickup','delivery'] as $k)if(!is_bool($s[$k]??null))V::bad('invalid_settings',$k.' must be true or false.');
  $pm=$s['paymentModes']??null;if(!is_array($pm)||!array_is_list($pm)||!$pm||array_filter($pm,fn($m)=>!in_array($m,self::MODES,true)))V::bad('invalid_settings','Choose supported payment modes.');
  if(!$s['pickup']&&!$s['delivery'])V::bad('invalid_settings','Offer pickup, delivery or both.');
  $prefix=V::text($s['prefix']??null,10,'invalid_settings','Prefix');if(preg_match('/^[A-Z0-9-]+$/',$prefix)!==1)V::bad('invalid_settings','The prefix uses capital letters and digits.');
  $authority=array_key_exists('stockAuthority',$s)?V::oneOf($s['stockAuthority'],['store','inventory'],'invalid_settings','Stock authority'):'store';
  if($authority==='inventory'&&!$this->inventoryReady())V::bad('unavailable','Select and set up the inventory module before making it the stock authority.');
  $value=['currency'=>Money::currency($s['currency']??null),'open'=>$s['open'],'notice'=>V::text($s['notice']??null,2000,'invalid_settings','A privacy notice'),'pickup'=>$s['pickup'],'delivery'=>$s['delivery'],'deliveryFeeMinor'=>Money::minor($s['deliveryFeeMinor']??0,'Delivery fee'),'paymentModes'=>array_values(array_unique($pm)),'prefix'=>$prefix]+($authority==='inventory'?['stockAuthority'=>'inventory']:[]);
  return $this->tx(function()use($value,$expected){$old=$this->get('SELECT revision FROM store_settings WHERE tenant_id=?',$this->tenant);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','Settings changed; reload.');
   if($old)$this->run('UPDATE store_settings SET settings_json=?,revision=revision+1 WHERE tenant_id=?',V::json($value),$this->tenant);else $this->run('INSERT INTO store_settings(tenant_id,settings_json,revision) VALUES(?,?,1)',$this->tenant,V::json($value));return ['revision'=>$expected+1];});
 }
 private function inventoryReady():bool{return $this->integration('inventory','growth_inventory_available_v1');}
 /** True when inventory is this shop's stock authority; fails safely when it was chosen but is no longer available. */
 private function inventoryAuthority(?array $s):bool{if(($s['stockAuthority']??null)!=='inventory')return false;if(!$this->inventoryReady())V::bad('unavailable','Stock is managed by the inventory module, which is not available.');return true;}
 private function optionalSettings():?array{$r=$this->get('SELECT settings_json FROM store_settings WHERE tenant_id=?',$this->tenant);return $r?json_decode($r['settings_json'],true):null;}
 /** Sellable units by SKU from inventory, after active reservations and unapplied holds. */
 private function inventoryAvailable(string $sku):int{return (int)$this->get('SELECT coalesce(sum(available),0) a FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',$this->tenant,$sku)['a'];}
 private function paymentsReady():bool{return $this->integration('payment-requests','growth_payment_status_v1');}
 /** Withdraw the order's payment ask, if any (payment requests then cancels an unpaid payment or flags a paid one). */
 private function withdrawAsk(array $r,string $at):void{$this->run("UPDATE growth_payment_asks SET state='withdrawn',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND state IN ('asked','taken')",$at,$this->tenant,$r['number']);}
 public function settings():array{$r=$this->get('SELECT settings_json FROM store_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','The store is not configured.');return json_decode($r['settings_json'],true);}
 public function saveProduct(string $productId,mixed $input,mixed $expected):array{
  V::id($productId);$p=V::onlyKeys(V::plain($input,'invalid_product'),['sku','name','description','priceMinor','taxBasisPoints','active','trackStock'],'invalid_product');
  foreach(['active','trackStock'] as $k)if(!is_bool($p[$k]??null))V::bad('invalid_product',$k.' must be true or false.');
  $v=['sku'=>V::text($p['sku']??null,64,'invalid_product','SKU'),'name'=>V::text($p['name']??null,200,'invalid_product','Name'),'description'=>V::optionalText($p['description']??null,2000,'invalid_product'),'price'=>Money::minor($p['priceMinor']??null,'Price'),'tax'=>V::whole($p['taxBasisPoints']??null,0,10000,'invalid_product','Tax rate')];
  return $this->tx(function()use($productId,$v,$p,$expected){$old=$this->get('SELECT revision FROM store_products WHERE tenant_id=? AND id=?',$this->tenant,$productId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The product changed; reload.');
   if($this->get('SELECT 1 FROM store_products WHERE tenant_id=? AND sku=? AND id<>?',$this->tenant,$v['sku'],$productId))V::bad('conflict','Another product uses this SKU.');
   if($old)$this->run('UPDATE store_products SET sku=?,name=?,description=?,price_minor=?,tax_bp=?,active=?,track_stock=?,revision=revision+1 WHERE tenant_id=? AND id=?',$v['sku'],$v['name'],$v['description'],$v['price'],$v['tax'],$p['active']?1:0,$p['trackStock']?1:0,$this->tenant,$productId);
   else $this->run('INSERT INTO store_products(tenant_id,id,sku,name,description,price_minor,tax_bp,active,track_stock,stock,revision) VALUES(?,?,?,?,?,?,?,?,?,0,1)',$this->tenant,$productId,$v['sku'],$v['name'],$v['description'],$v['price'],$v['tax'],$p['active']?1:0,$p['trackStock']?1:0);
   return ['id'=>$productId,'revision'=>$expected+1];});
 }
 /** Set the sellable count of a tracked product (after a delivery or count). */
 public function setStock(string $productId,mixed $count):array{$n=V::whole($count,0,1e9,'invalid_product','Stock');return $this->tx(function()use($productId,$n){if(($this->optionalSettings()['stockAuthority']??null)==='inventory')V::bad('invalid_state','Stock is managed in the inventory module.');$r=$this->get('SELECT track_stock FROM store_products WHERE tenant_id=? AND id=?',$this->tenant,$productId);if(!$r)V::bad('not_found','Product not found.');if(!(int)$r['track_stock'])V::bad('invalid_state','This product does not track stock.');$this->run('UPDATE store_products SET stock=? WHERE tenant_id=? AND id=?',$n,$this->tenant,$productId);return ['stock'=>$n];});}
 public function products(bool $includeInactive=false):array{$fromInventory=$this->inventoryAuthority($this->optionalSettings());return array_map(fn($r)=>['id'=>$r['id'],'sku'=>$r['sku'],'name'=>$r['name'],'description'=>$r['description']?:null,'priceMinor'=>(int)$r['price_minor'],'taxBasisPoints'=>(int)$r['tax_bp'],'active'=>(bool)(int)$r['active'],'trackStock'=>(bool)(int)$r['track_stock'],'available'=>(int)$r['track_stock']?($fromInventory?max(0,$this->inventoryAvailable($r['sku'])):(int)$r['stock']):null,'revision'=>(int)$r['revision']],
  $this->all('SELECT * FROM store_products WHERE tenant_id=? '.($includeInactive?'':'AND active=1 ').'ORDER BY name',$this->tenant));}
 public function storefront():array{$s=$this->settings();if(!$s['open'])V::bad('unavailable','The shop is closed.');return ['currency'=>$s['currency'],'notice'=>$s['notice'],'pickup'=>$s['pickup'],'delivery'=>$s['delivery'],'deliveryFeeMinor'=>$s['deliveryFeeMinor'],'paymentModes'=>$s['paymentModes'],'products'=>array_map(function($p){unset($p['revision'],$p['active']);return $p;},$this->products())];}
 /** Place an order from server prices. The caller's key makes retries safe and is the customer's private link. */
 public function place(mixed $input,string $now):array{
  $o=V::onlyKeys(V::plain($input,'invalid_order'),['items','fulfilment','paymentMode','customer','key'],'invalid_order');$key=V::requestKey($o['key']??null);$at=V::iso($now);
  $c=V::onlyKeys(V::plain($o['customer']??null,'invalid_order'),['name','email','phone','address','note'],'invalid_order');$email=mb_strtolower(V::text($c['email']??null,254,'invalid_order','Email'));if(!V::isEmail($email))V::bad('invalid_order','The email is invalid.');
  $customer=['name'=>V::text($c['name']??null,120,'invalid_order','Name'),'email'=>$email,'phone'=>V::optionalText($c['phone']??null,40,'invalid_order'),'address'=>V::optionalText($c['address']??null,300,'invalid_order'),'note'=>V::optionalText($c['note']??null,1000,'invalid_order')];
  $its=$o['items']??null;if(!is_array($its)||!array_is_list($its)||!$its||count($its)>50)V::bad('invalid_order','Choose 1–50 items.');
  $items=array_map(function($x){$i=V::onlyKeys(V::plain($x,'invalid_order'),['productId','quantity'],'invalid_order');return ['productId'=>V::id($i['productId']??null,'invalid_order'),'quantity'=>V::whole($i['quantity']??null,1,1000,'invalid_order','Quantity')];},$its);
  if(count(array_unique(array_column($items,'productId')))!==count($items))V::bad('invalid_order','List each product once.');
  $requestHash=V::sha(V::json([$items,$o['fulfilment']??null,$o['paymentMode']??null,$customer]));
  return $this->tx(function()use($o,$key,$at,$customer,$email,$items,$requestHash){
   $prior=$this->get('SELECT id,number,state,request_hash FROM store_orders WHERE tenant_id=? AND link_hash=?',$this->tenant,self::keyHash($key));
   if($prior){if($prior['request_hash']!==$requestHash)V::bad('request_conflict','This order key was used for a different order.');return ['id'=>$prior['id'],'number'=>$prior['number'],'state'=>$prior['state'],'replayed'=>true];}
   $s=$this->settings();if(!$s['open'])V::bad('unavailable','The shop is closed.');
   $fulfilment=V::oneOf($o['fulfilment']??null,['pickup','delivery'],'invalid_order','Fulfilment');if(!$s[$fulfilment])V::bad('invalid_order','That fulfilment option is not offered.');
   if($fulfilment==='delivery'&&!$customer['address'])V::bad('invalid_order','Delivery needs an address.');
   $mode=V::oneOf($o['paymentMode']??null,self::MODES,'invalid_order','Payment mode');if(!in_array($mode,$s['paymentModes'],true))V::bad('invalid_order','That payment mode is not offered.');
   if(($mode==='pay-on-pickup'&&$fulfilment!=='pickup')||($mode==='pay-on-delivery'&&$fulfilment!=='delivery'))V::bad('invalid_order','That payment mode does not match the fulfilment.');
   $fromInventory=$this->inventoryAuthority($s);$id=V::newId();
   $lines=array_map(function($i)use($fromInventory,$id,$at){$p=$this->get('SELECT * FROM store_products WHERE tenant_id=? AND id=? AND active=1',$this->tenant,$i['productId']);if(!$p)V::bad('unavailable','A product is no longer available.');
    if((int)$p['track_stock']&&$fromInventory){if($this->inventoryAvailable($p['sku'])<$i['quantity'])V::bad('insufficient','Not enough stock for '.$p['name'].'.');
     $this->run("INSERT INTO growth_stock_holds(tenant_id,source,reference,sku,quantity,state,applied,created_at,updated_at) VALUES(?,'online-store',?,?,?,'held',0,?,?)",$this->tenant,$id,$p['sku'],$i['quantity'],$at,$at);}
    elseif((int)$p['track_stock']&&!$this->run('UPDATE store_products SET stock=stock-? WHERE tenant_id=? AND id=? AND stock>=?',$i['quantity'],$this->tenant,$i['productId'],$i['quantity']))V::bad('insufficient','Not enough stock for '.$p['name'].'.');
    return ['productId'=>$i['productId'],'sku'=>$p['sku'],'description'=>$p['name'],'quantity'=>$i['quantity'],'unitMinor'=>(int)$p['price_minor'],'taxBasisPoints'=>(int)$p['tax_bp']];},$items);
   if($fulfilment==='delivery'&&$s['deliveryFeeMinor'])$lines[]=['productId'=>'delivery','sku'=>'DELIVERY','description'=>'Delivery','quantity'=>1,'unitMinor'=>$s['deliveryFeeMinor'],'taxBasisPoints'=>$lines[0]['taxBasisPoints']];
   $t=Money::inclusiveTotals($lines);$number=$s['prefix'].'-'.str_pad((string)$this->nextNumber('store:order'),5,'0',STR_PAD_LEFT);
   $snapshot=array_merge(['number'=>$number,'currency'=>$s['currency'],'fulfilment'=>$fulfilment,'paymentMode'=>$mode],$t,['lines'=>$t['lines'],'notice'=>$s['notice'],'placedAt'=>$at]);
   $this->run("INSERT INTO store_orders(tenant_id,id,number,state,payment_state,payment_mode,fulfilment,customer_json,customer_email,snapshot_json,total_minor,currency,request_hash,link_hash,revision,created_at,updated_at) VALUES(?,?,?,'placed','unpaid',?,?,?,?,?,?,?,?,?,1,?,?)",$this->tenant,$id,$number,$mode,$fulfilment,V::json($customer),$email,V::json($snapshot),$t['totalMinor'],$s['currency'],$requestHash,self::keyHash($key),$at,$at);
   // A payment-link order asks payment requests for a payment (and a checkout when a gateway is configured).
   $asked=$mode==='payment-link'&&$this->paymentsReady();
   if($asked)$this->run("INSERT INTO growth_payment_asks(tenant_id,source,reference,amount_minor,currency,description,state,payment_id,created_at,updated_at) VALUES(?,'online-store',?,?,?,?,'asked',NULL,?,?)",$this->tenant,$number,$t['totalMinor'],$s['currency'],'Order '.$number,$at,$at);
   return ['id'=>$id,'number'=>$number,'state'=>'placed','totalMinor'=>$t['totalMinor'],'currency'=>$s['currency'],'paymentMode'=>$mode]+($asked?['paymentRequested'=>true]:[]);
  });
 }
 private function row(string $id):array{$r=$this->get('SELECT * FROM store_orders WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$r)V::bad('not_found','Order not found.');return $r;}
 /** Cancelling returns stock to whichever authority held it: a line with an inventory hold releases the hold, others restock the store count. */
 private function restock(array $r,string $at):void{foreach(json_decode($r['snapshot_json'],true)['lines'] as $l){if($l['productId']==='delivery')continue;
  if($this->get("SELECT 1 FROM growth_stock_holds WHERE tenant_id=? AND source='online-store' AND reference=? AND sku=?",$this->tenant,$r['id'],$l['sku']))$this->run("UPDATE growth_stock_holds SET state='released',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND sku=? AND state='held'",$at,$this->tenant,$r['id'],$l['sku']);
  else $this->run('UPDATE store_products SET stock=stock+? WHERE tenant_id=? AND id=? AND track_stock=1',$l['quantity'],$this->tenant,$l['productId']);}}
 public function move(string $id,string $state,mixed $expected,string $now):array{
  $at=V::iso($now);return $this->tx(function()use($id,$state,$expected,$at){$r=$this->row($id);if((int)$r['revision']!==$expected)V::bad('stale_revision','The order changed; reload.');
   if(!in_array($state,self::FLOW[$r['state']]??[],true))V::bad('invalid_state',"An order cannot move from {$r['state']} to $state.");
   if($state==='completed'&&$r['payment_state']!=='paid')V::bad('invalid_state','Record the payment before completing the order.');
   if($state==='completed')$this->run("UPDATE growth_stock_holds SET state='sold',updated_at=? WHERE tenant_id=? AND source='online-store' AND reference=? AND state='held'",$at,$this->tenant,$id);
   if($state==='cancelled'){$this->restock($r,$at);$this->withdrawAsk($r,$at);if($r['payment_state']==='paid')$this->run("UPDATE store_orders SET payment_state='refunded' WHERE tenant_id=? AND id=?",$this->tenant,$id);}
   $this->run('UPDATE store_orders SET state=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',$state,$at,$this->tenant,$id);return ['state'=>$state,'revision'=>$expected+1];});
 }
 /** Payment is confirmed by staff with evidence (or by a separately verified gateway). */
 public function markPaid(string $id,string $evidence,mixed $expected,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);$ev=V::text($evidence,300,'invalid_request','Evidence');
  return $this->tx(function()use($id,$ev,$expected,$at){$r=$this->row($id);if((int)$r['revision']!==$expected)V::bad('stale_revision','The order changed; reload.');if($r['state']==='cancelled')V::bad('invalid_state','The order is cancelled.');if($r['payment_state']==='paid')return ['paymentState'=>'paid','changed'=>false];
   $this->run("UPDATE store_orders SET payment_state='paid',payment_evidence=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",$ev,$at,$this->tenant,$id);return ['paymentState'=>'paid','changed'=>true,'revision'=>$expected+1];});
 }
 /** Applies paid payment requests (payments pack, reference = order number) to unpaid orders. Only an exact single match is
  * applied; several payments, a different amount or currency, or a refund are reported for staff and never applied. */
 public function reconcilePayments(string $by,string $now):array{
  V::actor($by);$at=V::iso($now);if(!$this->integration('payment-requests','growth_payment_status_v1'))V::bad('unavailable','The payment requests module is not available.');
  return $this->tx(function()use($at){$applied=[];$issues=[];
   foreach($this->all("SELECT id,number,total_minor,currency FROM store_orders WHERE tenant_id=? AND state<>'cancelled' AND payment_state='unpaid' ORDER BY number",$this->tenant) as $o){
    $pays=$this->all("SELECT payment_id,currency,paid_minor,refunded_minor FROM growth_payment_status_v1 WHERE tenant_id=? AND reference=? AND state IN ('succeeded','partially_refunded','refunded') ORDER BY payment_id",$this->tenant,$o['number']);
    if(!$pays)continue;if(count($pays)>1){$issues[]=['number'=>$o['number'],'problem'=>'Several paid payment requests use this order number.'];continue;}
    $p=$pays[0];if($p['currency']!==$o['currency']||(int)$p['paid_minor']!==(int)$o['total_minor']){$issues[]=['number'=>$o['number'],'problem'=>'The paid amount or currency differs from the order total.'];continue;}
    if((int)$p['refunded_minor']>0){$issues[]=['number'=>$o['number'],'problem'=>'The payment was refunded.'];continue;}
    $this->run("UPDATE store_orders SET payment_state='paid',payment_evidence=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",'payment-request:'.$p['payment_id'],$at,$this->tenant,$o['id']);$applied[]=$o['number'];}
   foreach($this->all("SELECT number,payment_evidence FROM store_orders WHERE tenant_id=? AND payment_state='paid' AND payment_evidence LIKE 'payment-request:%' ORDER BY number",$this->tenant) as $o){
    $p=$this->get('SELECT refunded_minor FROM growth_payment_status_v1 WHERE tenant_id=? AND payment_id=?',$this->tenant,substr($o['payment_evidence'],16));
    if($p&&(int)$p['refunded_minor']>0)$issues[]=['number'=>$o['number'],'problem'=>'The payment was refunded after the order was marked paid.'];}
   return ['applied'=>$applied,'issues'=>$issues];});
 }
 /** The customer's order view; with payment requests enabled it also shows the payment and its checkout link. */
 public function view(string $key):array{$r=$this->get('SELECT * FROM store_orders WHERE tenant_id=? AND link_hash=?',$this->tenant,self::keyHash(V::requestKey($key)));if(!$r)V::bad('not_found','Order not found.');
  $out=['number'=>$r['number'],'state'=>$r['state'],'paymentState'=>$r['payment_state'],'order'=>json_decode($r['snapshot_json'],true)];
  if($r['payment_mode']==='payment-link'&&$this->paymentsReady()){$p=$this->get("SELECT state,checkout_url FROM growth_payment_status_v1 WHERE tenant_id=? AND reference=? AND state<>'cancelled' ORDER BY payment_id LIMIT 1",$this->tenant,$r['number']);
   $out['payment']=$p?['state'=>$p['state'],'checkoutUrl'=>$p['checkout_url']?:null]:['state'=>'requested','checkoutUrl'=>null];}
  return $out;}
 public function cancelByKey(string $key,string $now):array{$at=V::iso($now);return $this->tx(function()use($key,$at){$r=$this->get('SELECT * FROM store_orders WHERE tenant_id=? AND link_hash=?',$this->tenant,self::keyHash(V::requestKey($key)));if(!$r)V::bad('not_found','Order not found.');
  if($r['state']==='cancelled')return ['state'=>'cancelled','changed'=>false];if($r['state']!=='placed')V::bad('invalid_state','The shop has started this order; contact them to change it.');
  $this->restock($r,$at);$this->withdrawAsk($r,$at);$this->run("UPDATE store_orders SET state='cancelled',revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$r['id']);return ['state'=>'cancelled','changed'=>true];});}
 public function orders(?string $state=null):array{if($state)V::oneOf($state,['placed','confirmed','ready','completed','cancelled']);
  return array_map(function($r){$c=$r['customer_json']?json_decode($r['customer_json'],true):null;
   return ['id'=>$r['id'],'number'=>$r['number'],'state'=>$r['state'],'paymentState'=>$r['payment_state'],'paymentMode'=>$r['payment_mode'],'fulfilment'=>$r['fulfilment'],'customer'=>$c['name']??null,'email'=>$c['email']??null,'phone'=>$c['phone']??null,'address'=>$c['address']??null,'totalMinor'=>(int)$r['total_minor'],'currency'=>$r['currency'],'createdAt'=>$r['created_at'],'revision'=>(int)$r['revision']];},
   $state?$this->all('SELECT * FROM store_orders WHERE tenant_id=? AND state=? ORDER BY created_at DESC LIMIT 500',$this->tenant,$state):$this->all('SELECT * FROM store_orders WHERE tenant_id=? ORDER BY created_at DESC LIMIT 500',$this->tenant));}
 public function order(string $id):array{$r=$this->row($id);$o=[];foreach($this->orders() as $x)if($x['id']===$id){$o=$x;break;}
  return $o+['order'=>json_decode($r['snapshot_json'],true),'customerDetails'=>$r['customer_json']?json_decode($r['customer_json'],true):null,'paymentEvidence'=>$r['payment_evidence']?:null];}
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));return array_map(fn($r)=>$this->order($r['id']),$this->all('SELECT id FROM store_orders WHERE tenant_id=? AND customer_email=?',$this->tenant,$e));}
 /** Erasure removes customer details from finished orders; open orders must be completed or cancelled first. */
 public function eraseCustomer(string $email):array{$e=mb_strtolower(V::text($email,254));return $this->tx(function()use($e){
  if($this->get("SELECT 1 FROM store_orders WHERE tenant_id=? AND customer_email=? AND state NOT IN ('completed','cancelled')",$this->tenant,$e))V::bad('invalid_state','Finish or cancel this customer’s open orders first.');
  return ['erased'=>$this->run('UPDATE store_orders SET customer_json=NULL,customer_email=NULL WHERE tenant_id=? AND customer_email=?',$this->tenant,$e)];});}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['orders'=>fn($c,$p)=>['orders'=>$c['store']->orders(($p['state']??'')?:null)],'order'=>fn($c,$p)=>$c['store']->order((string)($p['id']??'')),'products'=>fn($c,$p)=>['products'=>$c['store']->products(true)],'export'=>fn($c,$p)=>['orders'=>$c['store']->exportFor((string)($p['email']??''))]],
 'commands'=>[
  'save-settings'=>fn($c,$b)=>$c['store']->saveSettings($b['settings']??null,$b['revision']??null),
  'save-product'=>fn($c,$b)=>$c['store']->saveProduct(V::field($b,'id'),$b['product']??null,$b['revision']??null),
  'set-stock'=>fn($c,$b)=>$c['store']->setStock(V::field($b,'id'),$b['stock']??null),
  'move'=>fn($c,$b)=>$c['store']->move(V::field($b,'id'),V::field($b,'state'),$b['revision']??null,$c['now']),
  'mark-paid'=>fn($c,$b)=>$c['store']->markPaid(V::field($b,'id'),V::field($b,'evidence'),$b['revision']??null,$c['actor'],$c['now']),
  'reconcile-payments'=>fn($c,$b)=>$c['store']->reconcilePayments($c['actor'],$c['now']),
  'erase-customer'=>fn($c,$b)=>$c['store']->eraseCustomer(V::field($b,'email')),
 ],
 'publicQueries'=>['storefront'=>fn($c,$p)=>$c['store']->storefront()],
 'publicCommands'=>[
  'place'=>function($c,$b){unset($b['action']);return $c['store']->place($b,$c['now']);},
  'view'=>fn($c,$b)=>$c['store']->view(V::field($b,'key')),
  'cancel'=>fn($c,$b)=>$c['store']->cancelByKey(V::field($b,'key'),$c['now']),
 ]];
