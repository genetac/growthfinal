<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\PaymentRequests;
use Alma\Growth\{Money,ScopedStore,Transport,TransportError,V};

/** Payment requests (PHP twin of ../store.ts and ../api.ts): exact minor units, manual payments with evidence and an optional Stripe
 * Checkout adapter. Card data never reaches this app; an unknown provider outcome is recorded as uncertain and reconciled, never
 * retried blindly or shown as paid. */
const PAID=['succeeded','partially_refunded','refunded'];
/** Stripe-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">; several v1 values may be present during secret rotation. */
function verifyStripe(string $raw,?string $header,string $secret,int $nowSec,int $tolerance=300):bool{
 if(!$header||$secret==='')return false;$t=null;$sigs=[];
 foreach(explode(',',$header) as $part){$kv=explode('=',$part);if($kv[0]==='t'&&$t===null)$t=$kv[1]??null;if($kv[0]==='v1')$sigs[]=(string)($kv[1]??'');}
 if($t===null||preg_match('/^-?\d+$/',trim($t))!==1||!$sigs||abs($nowSec-(int)$t)>$tolerance)return false;
 $expected=hash_hmac('sha256',((int)$t).'.'.$raw,$secret);foreach($sigs as $s)if(hash_equals($expected,$s))return true;return false;
}
final class Store extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS payment_intents (tenant_id TEXT NOT NULL, id TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL, reference TEXT NOT NULL, description TEXT,
    state TEXT NOT NULL, provider TEXT, provider_ref TEXT, checkout_url TEXT, checkout_params TEXT, attempt INTEGER NOT NULL DEFAULT 0, paid_minor INTEGER NOT NULL DEFAULT 0, refunded_minor INTEGER NOT NULL DEFAULT 0, problem TEXT,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, CHECK(refunded_minor<=paid_minor), PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS payment_provider_ref ON payment_intents(provider,provider_ref) WHERE provider_ref IS NOT NULL;
   CREATE TABLE IF NOT EXISTS payment_records (tenant_id TEXT NOT NULL, id TEXT NOT NULL, intent_id TEXT NOT NULL, kind TEXT NOT NULL, amount_minor INTEGER NOT NULL, method TEXT, provider_event TEXT, evidence TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS payment_provider_events (provider TEXT NOT NULL, event_id TEXT NOT NULL, tenant_id TEXT NOT NULL, type TEXT NOT NULL, intent_id TEXT, outcome TEXT NOT NULL, received_at TEXT NOT NULL, PRIMARY KEY(provider,event_id));");
  // Versioned read model for other packs (the online store reconciles orders by reference); they never write here.
  $this->db->exec(self::PAYMENT_ASKS);
  $this->db->exec('DROP VIEW IF EXISTS growth_payment_status_v1; CREATE VIEW growth_payment_status_v1 AS SELECT tenant_id, id payment_id, reference, currency, amount_minor, paid_minor, refunded_minor, state, checkout_url FROM payment_intents;');
  self::appendOnly($this->db,'payment_records');self::appendOnly($this->db,'payment_provider_events');
 }
 public function create(array $in,string $now):array{
  $amount=Money::minor($in['amountMinor']??null,'The amount',1);$cur=Money::currency($in['currency']??null);$ref=V::text($in['reference']??null,120,'invalid_payment','A reference');$desc=V::optionalText($in['description']??null,300,'invalid_payment');$at=V::iso($now);
  $payload=['amount'=>$amount,'cur'=>$cur,'ref'=>$ref];if($desc!==null)$payload['desc']=$desc;
  return $this->command('payments:create',$in['requestKey']??null,$payload,$now,function()use($amount,$cur,$ref,$desc,$at){$id=V::newId();
   $this->run("INSERT INTO payment_intents(tenant_id,id,amount_minor,currency,reference,description,state,revision,created_at,updated_at) VALUES(?,?,?,?,?,?,'open',1,?,?)",$this->tenant,$id,$amount,$cur,$ref,$desc,$at,$at);return ['id'=>$id,'state'=>'open'];});
 }
 private function row(mixed $id):array{$r=$this->get('SELECT * FROM payment_intents WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Payment not found.');return $r;}
 private function set(string $id,array $fields,string $at):void{$this->run('UPDATE payment_intents SET '.implode(',',array_map(fn($k)=>$k.'=?',array_keys($fields))).',revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',...[...array_values($fields),$at,$this->tenant,$id]);}
 private function record(string $intentId,string $kind,int $amount,string $by,string $at,array $extra=[]):void{$this->run('INSERT INTO payment_records(tenant_id,id,intent_id,kind,amount_minor,method,provider_event,evidence,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$intentId,$kind,$amount,$extra['method']??null,$extra['event']??null,$extra['evidence']??null,$at,$by);}
 /** Staff confirm money that arrived outside a gateway (bank, cash, terminal). */
 public function recordManual(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$method=V::oneOf($in['method']??null,['bank','cash','card-terminal','other'],'invalid_payment','Method');$evidence=V::text($in['evidence']??null,300,'invalid_payment','Evidence');if(!V::isDate($in['receivedOn']??null))V::bad('invalid_payment','The date is invalid.');
  return $this->command('payments:manual',$in['requestKey']??null,$in,$now,function()use($in,$method,$evidence,$who,$at){$r=$this->row($in['id']??null);if(!in_array($r['state'],['open','failed','uncertain'],true))V::bad('invalid_state','This payment is '.$r['state'].'.');
   if($r['state']==='uncertain')V::bad('invalid_state','Reconcile the provider attempt before recording a manual payment, so it is not paid twice.');
   $this->record($r['id'],'payment',(int)$r['amount_minor'],$who,$at,['method'=>$method,'evidence'=>$evidence]);$this->set($r['id'],['state'=>'succeeded','paid_minor'=>(int)$r['amount_minor'],'provider'=>'manual'],$at);return ['state'=>'succeeded'];});
 }
 public function cancel(string $id,mixed $expected,string $now):array{$at=V::iso($now);return $this->tx(function()use($id,$expected,$at){$r=$this->row($id);if((int)$r['revision']!==$expected)V::bad('stale_revision','The payment changed; reload.');if(!in_array($r['state'],['open','failed'],true))V::bad('invalid_state','Only an unpaid request without a live checkout can be cancelled.');$this->set($id,['state'=>'cancelled'],$at);return ['state'=>'cancelled'];});}
 /** Create a Stripe Checkout Session. The intent ID is the provider idempotency key and the exact request is stored, so a retry after
  * an unknown outcome replays the same request and cannot create a second charge. */
 public function startStripe(string $id,array $urls,array $env,string $now):array{
  $at=V::iso($now);if(empty($env['STRIPE_SECRET_KEY']))V::bad('unavailable','Stripe is not configured for this business.');
  foreach([$urls['successUrl']??null,$urls['cancelUrl']??null] as $u)if(strtolower((string)parse_url(V::str($u),PHP_URL_SCHEME))!=='https'||!parse_url(V::str($u),PHP_URL_HOST))V::bad('invalid_request','Return addresses must be https.');
  $r=$this->row($id);if($r['state']==='pending'&&$r['checkout_url'])return ['state'=>'pending','checkoutUrl'=>$r['checkout_url']];if($r['state']!=='open')V::bad('invalid_state','This payment is '.$r['state'].'.');
  $body=V::form(['mode'=>'payment','success_url'=>$urls['successUrl'],'cancel_url'=>$urls['cancelUrl'],'line_items[0][quantity]'=>'1','line_items[0][price_data][currency]'=>strtolower($r['currency']),'line_items[0][price_data][unit_amount]'=>(string)$r['amount_minor'],'line_items[0][price_data][product_data][name]'=>(string)($r['description']??$r['reference']),'metadata[growth_intent_id]'=>$id,'metadata[growth_tenant]'=>$this->tenant,'client_reference_id'=>$id]);
  $attempt=(int)($r['attempt']??0)+1;
  $this->tx(fn()=>$this->set($id,['state'=>'uncertain','provider'=>'stripe','checkout_params'=>$body,'attempt'=>$attempt,'problem'=>'Checkout requested; outcome not yet confirmed'],$at));
  return $this->sendCheckout($id,$body,'growth-'.$id.'-'.$attempt,$env,$at);
 }
 private function sendCheckout(string $id,string $body,string $key,array $env,string $at):array{
  try{$res=Transport::fetch('https://api.stripe.com/v1/checkout/sessions',['method'=>'POST','headers'=>['authorization'=>'Bearer '.$env['STRIPE_SECRET_KEY'],'content-type'=>'application/x-www-form-urlencoded','idempotency-key'=>$key],'body'=>$body]);}
  catch(TransportError){return ['state'=>'uncertain','checkoutUrl'=>null];}
  $v=is_array($res['json']??null)?$res['json']:[];
  if(!$res['ok']||empty($v['id'])||empty($v['url'])){$s=$res['status'];$definite=$s>=400&&$s<500&&$s!==409&&$s!==429;$msg=$v['error']['message']??('Provider status '.$s);
   $this->tx(fn()=>$this->set($id,['state'=>$definite?'open':'uncertain','problem'=>mb_substr((string)$msg,0,300)],$at));return ['state'=>$definite?'open':'uncertain','checkoutUrl'=>null];}
  $this->tx(fn()=>$this->set($id,['state'=>'pending','provider_ref'=>$v['id'],'checkout_url'=>$v['url'],'problem'=>null],$at));return ['state'=>'pending','checkoutUrl'=>$v['url']];
 }
 /** Resolve an uncertain or pending checkout with the provider: replay the stored idempotent create, or read the session. */
 public function reconcileStripe(string $id,array $env,string $now):array{
  $at=V::iso($now);$r=$this->row($id);if(!in_array($r['state'],['uncertain','pending'],true)||$r['provider']!=='stripe')V::bad('invalid_state','Nothing to reconcile.');
  if(empty($env['STRIPE_SECRET_KEY']))V::bad('unavailable','Stripe is not configured for this business.');
  if(!$r['provider_ref'])return $this->sendCheckout($id,(string)$r['checkout_params'],'growth-'.$id.'-'.(int)$r['attempt'],$env,$at);
  try{$res=Transport::fetch('https://api.stripe.com/v1/checkout/sessions/'.rawurlencode((string)$r['provider_ref']),['method'=>'GET','headers'=>['authorization'=>'Bearer '.$env['STRIPE_SECRET_KEY']]]);}catch(TransportError){return ['state'=>$r['state']];}
  if(!$res['ok'])return ['state'=>$r['state']];$v=is_array($res['json']??null)?$res['json']:[];
  return $this->applySession($id,$v,'reconcile:'.$id.':'.V::stamp($now),$at);
 }
 private function applySession(string $id,array $s,string $eventId,string $at):array{
  return $this->tx(function()use($id,$s,$eventId,$at){$r=$this->row($id);
   if(($s['payment_status']??null)==='paid'){
    if((int)($s['amount_total']??-1)!==(int)$r['amount_minor']||!is_numeric($s['amount_total']??null)||strtoupper(V::str($s['currency']??null))!==$r['currency']){$this->set($id,['problem'=>'Provider amount or currency does not match; review before treating as paid.'],$at);return ['state'=>$r['state'],'mismatch'=>true];}
    if(in_array($r['state'],PAID,true))return ['state'=>$r['state'],'changed'=>false];
    $this->record($id,'payment',(int)$r['amount_minor'],'stripe',$at,['method'=>'stripe','event'=>$eventId]);$this->set($id,['state'=>'succeeded','paid_minor'=>(int)$r['amount_minor'],'problem'=>null],$at);return ['state'=>'succeeded','changed'=>true];
   }
   if(($s['status']??null)==='expired'&&!in_array($r['state'],PAID,true)){$this->set($id,['state'=>'open','checkout_url'=>null,'provider_ref'=>null,'problem'=>'Checkout expired'],$at);return ['state'=>'open'];}
   return ['state'=>$r['state']];
  });
 }
 /** Apply a verified Stripe event once. Later events never move a paid payment backwards. */
 public function applyStripeEvent(mixed $event,string $now):array{
  $at=V::iso($now);$e=is_array($event)?$event:[];$obj=is_array($e['data']['object']??null)?$e['data']['object']:[];$meta=is_array($obj['metadata']??null)?$obj['metadata']:[];
  if(!is_string($e['id']??null)||!is_string($e['type']??null))V::bad('invalid_event','Malformed event.');
  if($this->get("SELECT 1 FROM payment_provider_events WHERE provider='stripe' AND event_id=?",$e['id']))return ['duplicate'=>true];
  $intentId=$meta['growth_intent_id']??(is_string($obj['client_reference_id']??null)?$obj['client_reference_id']:null);
  $r=$intentId!==null?$this->get('SELECT * FROM payment_intents WHERE tenant_id=? AND id=?',$this->tenant,V::str($intentId)):null;$outcome='ignored';
  if($r&&V::truthy($meta['growth_tenant']??null)&&$meta['growth_tenant']!==$this->tenant)$outcome='foreign';
  elseif($r&&$e['type']==='checkout.session.completed'){$o=$this->applySession($r['id'],['payment_status'=>V::str($obj['payment_status']??null),'amount_total'=>$obj['amount_total']??null,'currency'=>V::str($obj['currency']??null)],$e['id'],$at);$outcome=!empty($o['mismatch'])?'mismatch':'applied';}
  elseif($r&&$e['type']==='checkout.session.expired'){$this->applySession($r['id'],['status'=>'expired'],$e['id'],$at);$outcome='applied';}
  elseif($r&&$e['type']==='charge.refunded'){$refunded=$obj['amount_refunded']??null;
   $this->tx(function()use($r,$refunded,$e,$at,&$outcome){$cur=$this->row($r['id']);if(!in_array($cur['state'],PAID,true)||!is_int($refunded)||$refunded<=(int)$cur['refunded_minor']){$outcome='stale';return;}
    $total=min($refunded,(int)$cur['paid_minor']);$this->record($r['id'],'refund',$total-(int)$cur['refunded_minor'],'stripe',$at,['method'=>'stripe','event'=>$e['id']]);
    $this->set($r['id'],['refunded_minor'=>$total,'state'=>$total>=(int)$cur['paid_minor']?'refunded':'partially_refunded'],$at);$outcome='applied';});}
  elseif($r&&$e['type']==='payment_intent.payment_failed'){$this->tx(function()use($r,$at,&$outcome){$cur=$this->row($r['id']);if(in_array($cur['state'],PAID,true)){$outcome='stale';return;}$this->set($r['id'],['state'=>'failed','problem'=>'Payment failed at the provider'],$at);$outcome='applied';});}
  $this->run('INSERT INTO payment_provider_events(provider,event_id,tenant_id,type,intent_id,outcome,received_at) VALUES(?,?,?,?,?,?,?)','stripe',$e['id'],$this->tenant,$e['type'],$r?$r['id']:null,$outcome,$at);
  return ['duplicate'=>false,'outcome'=>$outcome];
 }
 /** Refund of a manual payment, recorded by the owner after money was returned. Gateway refunds arrive as provider events. */
 /** Turns payment asks from other packs (the online store's payment-link orders) into payment requests, each exactly once,
  * and starts a checkout for each when Stripe is configured and return addresses are given. Asks whose order was cancelled
  * cancel their unpaid payment, or are listed for a refund when the payment was already made. Safe to run on a schedule. */
 public function takeAsks(array $in,string $by,array $env,string $now):array{
  V::actor($by);$at=V::iso($now);$checkout=V::truthy($in['successUrl']??null)||V::truthy($in['cancelUrl']??null);$created=[];$attention=[];
  foreach($this->all("SELECT source,reference,amount_minor,currency,description FROM growth_payment_asks WHERE tenant_id=? AND state='asked' ORDER BY created_at,reference LIMIT 50",$this->tenant) as $a){
   $made=$this->create(['amountMinor'=>(int)$a['amount_minor'],'currency'=>$a['currency'],'reference'=>$a['reference'],'description'=>$a['description'],'requestKey'=>'ask-'.substr(V::sha('growth-ask-v1:'.$a['source'].':'.$a['reference']),0,40)],$now);
   $this->run("UPDATE growth_payment_asks SET state='taken',payment_id=?,updated_at=? WHERE tenant_id=? AND source=? AND reference=? AND state='asked'",$made['id'],$at,$this->tenant,$a['source'],$a['reference']);
   $state='open';$url=null;$problem=null;
   if($checkout){try{$s=$this->startStripe($made['id'],['successUrl'=>V::str($in['successUrl']??null),'cancelUrl'=>V::str($in['cancelUrl']??null)],$env,$now);$state=$s['state'];$url=$s['checkoutUrl']??null;}catch(\Throwable $e){$problem=$e->getMessage()?:'Checkout could not be started.';}}
   $created[]=['reference'=>$a['reference'],'paymentId'=>$made['id'],'state'=>$state,'checkoutUrl'=>$url]+($problem!==null?['problem'=>$problem]:[]);
  }
  foreach($this->all("SELECT source,reference,payment_id FROM growth_payment_asks WHERE tenant_id=? AND state='withdrawn' AND payment_id IS NOT NULL ORDER BY updated_at,reference LIMIT 50",$this->tenant) as $a){
   $r=$this->get('SELECT state FROM payment_intents WHERE tenant_id=? AND id=?',$this->tenant,$a['payment_id']);$st=(string)($r['state']??'');
   if(in_array($st,['open','failed','cancelled'],true)){$this->tx(function()use($a,$st,$at){if($st!=='cancelled')$this->set($a['payment_id'],['state'=>'cancelled'],$at);$this->run("UPDATE growth_payment_asks SET state='closed',updated_at=? WHERE tenant_id=? AND source=? AND reference=?",$at,$this->tenant,$a['source'],$a['reference']);});}
   else $attention[]=['reference'=>$a['reference'],'paymentId'=>$a['payment_id'],'problem'=>in_array($st,PAID,true)?'The order was cancelled after payment; refund the customer.':'The order was cancelled while a checkout is '.$st.'; reconcile it, then cancel or refund.'];
  }
  $this->run("UPDATE growth_payment_asks SET state='closed',updated_at=? WHERE tenant_id=? AND state='withdrawn' AND payment_id IS NULL",$at,$this->tenant);
  return ['created'=>$created,'attention'=>$attention];
 }
 public function recordRefund(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$amount=Money::minor($in['amountMinor']??null,'The amount',1);$evidence=V::text($in['evidence']??null,300,'invalid_payment','Evidence');
  return $this->command('payments:refund',$in['requestKey']??null,$in,$now,function()use($in,$amount,$evidence,$who,$at){$r=$this->row($in['id']??null);if(!in_array($r['state'],PAID,true))V::bad('invalid_state','Only a paid payment can be refunded.');if($r['provider']!=='manual')V::bad('invalid_state','Refund gateway payments in the provider dashboard; the refund then arrives as an event.');
   $total=(int)$r['refunded_minor']+$amount;if($total>(int)$r['paid_minor'])V::bad('invalid_payment','The refund exceeds what was paid.');
   $this->record($r['id'],'refund',$amount,$who,$at,['evidence'=>$evidence]);$this->set($r['id'],['refunded_minor'=>$total,'state'=>$total===(int)$r['paid_minor']?'refunded':'partially_refunded'],$at);return ['refundedMinor'=>$total];});
 }
 private function present(array $r):array{return ['id'=>$r['id'],'amountMinor'=>(int)$r['amount_minor'],'currency'=>$r['currency'],'reference'=>$r['reference'],'description'=>$r['description']?:null,'state'=>$r['state'],'provider'=>$r['provider']?:null,'checkoutUrl'=>$r['checkout_url']?:null,'paidMinor'=>(int)$r['paid_minor'],'refundedMinor'=>(int)$r['refunded_minor'],'problem'=>$r['problem']?:null,'revision'=>(int)$r['revision'],'updatedAt'=>$r['updated_at']];}
 public function list(?string $state=null):array{if($state)V::oneOf($state,['open','pending','uncertain','succeeded','failed','cancelled','partially_refunded','refunded']);return array_map(fn($r)=>$this->present($r),$state?$this->all('SELECT * FROM payment_intents WHERE tenant_id=? AND state=? ORDER BY updated_at DESC LIMIT 500',$this->tenant,$state):$this->all('SELECT * FROM payment_intents WHERE tenant_id=? ORDER BY updated_at DESC LIMIT 500',$this->tenant));}
 public function detail(string $id):array{$r=$this->row($id);return $this->present($r)+[
  'records'=>array_map(fn($x)=>['kind'=>$x['kind'],'amountMinor'=>(int)$x['amount_minor'],'method'=>$x['method']?:null,'event'=>$x['provider_event']?:null,'evidence'=>$x['evidence']?:null,'at'=>$x['at'],'by'=>$x['by_actor']],$this->all('SELECT kind,amount_minor,method,provider_event,evidence,at,by_actor FROM payment_records WHERE tenant_id=? AND intent_id=? ORDER BY at,rowid',$this->tenant,$id)),
  'events'=>array_map(fn($e)=>['id'=>$e['event_id'],'type'=>$e['type'],'outcome'=>$e['outcome'],'at'=>$e['received_at']],$this->all('SELECT event_id,type,outcome,received_at FROM payment_provider_events WHERE tenant_id=? AND intent_id=? ORDER BY received_at',$this->tenant,$id))];}
 /** Settlement check: totals of confirmed payments and refunds per currency for a period. */
 public function settlement(string $from,string $to):array{if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');$out=[];
  foreach($this->all('SELECT r.kind,r.amount_minor,i.currency FROM payment_records r JOIN payment_intents i ON i.tenant_id=r.tenant_id AND i.id=r.intent_id WHERE r.tenant_id=? AND substr(r.at,1,10)>=? AND substr(r.at,1,10)<=?',$this->tenant,$from,$to) as $r){$out[$r['currency']]??=['paidMinor'=>0,'refundedMinor'=>0];if($r['kind']==='payment')$out[$r['currency']]['paidMinor']+=(int)$r['amount_minor'];else $out[$r['currency']]['refundedMinor']+=(int)$r['amount_minor'];}
  return ['totals'=>$out?:new \stdClass,'attention'=>array_values(array_map(fn($i)=>['id'=>$i['id'],'reference'=>$i['reference'],'state'=>$i['state'],'problem'=>$i['problem']],array_filter($this->list(),fn($i)=>$i['state']==='uncertain'||$i['problem'])))];}
}
$json=fn(int $status,array $body)=>['status'=>$status,'body'=>$body];
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['list'=>fn($c,$p)=>['payments'=>$c['store']->list(($p['state']??'')?:null)],'detail'=>fn($c,$p)=>$c['store']->detail((string)($p['id']??'')),'settlement'=>fn($c,$p)=>$c['store']->settlement((string)($p['from']??''),(string)($p['to']??''))],
 'commands'=>[
  'create'=>fn($c,$b)=>$c['store']->create($b,$c['now']),
  'record-manual'=>fn($c,$b)=>$c['store']->recordManual($b,$c['actor'],$c['now']),
  'start-stripe'=>fn($c,$b)=>$c['store']->startStripe(V::field($b,'id'),['successUrl'=>V::field($b,'successUrl'),'cancelUrl'=>V::field($b,'cancelUrl')],getenv(),$c['now']),
  'reconcile'=>fn($c,$b)=>$c['store']->reconcileStripe(V::field($b,'id'),getenv(),$c['now']),
  'take-asks'=>fn($c,$b)=>$c['store']->takeAsks(['successUrl'=>$b['successUrl']??null,'cancelUrl'=>$b['cancelUrl']??null],$c['actor'],getenv(),$c['now']),
  'cancel'=>fn($c,$b)=>$c['store']->cancel(V::field($b,'id'),$b['revision']??null,$c['now']),
  'record-refund'=>fn($c,$b)=>$c['store']->recordRefund($b,$c['actor'],$c['now']),
 ],
 /** Stripe calls this with the raw body; nothing is parsed or stored before the signature is verified. */
 'webhook'=>function(Store $s,array $req,array $env,int $nowMs)use($json){
  $len=(int)($req['headers']['content-length']??0);if($len>262144||strlen($req['raw'])>262144)return $json(413,['error'=>'Too large.']);
  if(empty($env['STRIPE_WEBHOOK_SECRET']))return $json(503,['error'=>'Not configured.']);
  if(!verifyStripe($req['raw'],$req['headers']['stripe-signature']??null,$env['STRIPE_WEBHOOK_SECRET'],intdiv($nowMs,1000)))return $json(400,['error'=>'Invalid signature.']);
  try{$event=json_decode($req['raw'],true,512,JSON_THROW_ON_ERROR);}catch(\JsonException){return $json(400,['error'=>'Invalid body.']);}
  try{return $json(200,$s->applyStripeEvent($event,V::isoMs($nowMs)));}catch(\Throwable){return $json(500,['error'=>'Not processed.']);}
 }];
