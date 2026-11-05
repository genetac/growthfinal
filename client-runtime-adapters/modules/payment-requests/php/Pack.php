<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\PaymentRequests;
use Alma\Growth\{Money,ScopedStore,Transport,TransportError,V};

/** Payment requests (PHP twin of ../store.ts and ../api.ts): exact minor units, manual payments with evidence and optional Stripe
 * Checkout and PayPal Orders v2 adapters. Card data never reaches this app; an unknown provider outcome is recorded as uncertain and reconciled, never
 * retried blindly or shown as paid. */
const PAID=['succeeded','partially_refunded','refunded'];
/** Secrets stay in the server environment; the admin panel shows only which ones are present, never their values. */
const PROVIDER_ENV=['stripe'=>['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET'],'paypal'=>['PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_WEBHOOK_ID']];
/** Keys a call needs: a connection test or a checkout uses only these; the webhook secrets are needed only for webhooks. */
const CALL_KEYS=['stripe'=>['STRIPE_SECRET_KEY'],'paypal'=>['PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET']];
const DEFAULT_SETUP=['defaultProvider'=>'stripe','paypalMode'=>'sandbox','successUrl'=>'','cancelUrl'=>''];
function paypalBase(string $mode):string{return $mode==='live'?'https://api-m.paypal.com':'https://api-m.sandbox.paypal.com';}
function missingKeys(array $names,array $env):array{return array_values(array_filter($names,fn($n)=>!V::truthy($env[$n]??null)));}
/** Minor units as a PayPal decimal string (exact, by the currency's exponent). */
function paypalValue(int $amount,string $code):string{return explode(' ',Money::format($amount,$code))[0];}
/** A PayPal decimal string back to minor units; anything that is not an exact amount in the currency's precision is refused. */
function paypalMinor(mixed $value,string $code):?int{
 $exp=Money::exponent($code);
 if(!is_string($value)||preg_match('/^\d{1,13}'.($exp?'(\.\d{1,'.$exp.'})?':'').'$/',$value)!==1)return null;
 $parts=explode('.',$value);$frac=substr(($parts[1]??'').str_repeat('0',$exp),0,$exp);return (int)$parts[0]*(10**$exp)+(int)($frac===''?'0':$frac);
}
function isHttps(mixed $v):bool{$s=V::str($v);return strtolower((string)parse_url($s,PHP_URL_SCHEME))==='https'&&(bool)parse_url($s,PHP_URL_HOST);}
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
   CREATE TABLE IF NOT EXISTS payment_provider_events (provider TEXT NOT NULL, event_id TEXT NOT NULL, tenant_id TEXT NOT NULL, type TEXT NOT NULL, intent_id TEXT, outcome TEXT NOT NULL, received_at TEXT NOT NULL, PRIMARY KEY(provider,event_id));
   CREATE TABLE IF NOT EXISTS payment_setup (tenant_id TEXT PRIMARY KEY, setup_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS payment_provider_checks (tenant_id TEXT NOT NULL, provider TEXT NOT NULL, ok INTEGER NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(tenant_id,provider));");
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
  V::actor($by);$at=V::iso($now);$setup=$this->setup();$urls=['successUrl'=>V::truthy($in['successUrl']??null)?$in['successUrl']:$setup['successUrl'],'cancelUrl'=>V::truthy($in['cancelUrl']??null)?$in['cancelUrl']:$setup['cancelUrl']];$checkout=V::truthy($urls['successUrl'])||V::truthy($urls['cancelUrl']);$created=[];$attention=[];
  foreach($this->all("SELECT source,reference,amount_minor,currency,description FROM growth_payment_asks WHERE tenant_id=? AND state='asked' ORDER BY created_at,reference LIMIT 50",$this->tenant) as $a){
   $made=$this->create(['amountMinor'=>(int)$a['amount_minor'],'currency'=>$a['currency'],'reference'=>$a['reference'],'description'=>$a['description'],'requestKey'=>'ask-'.substr(V::sha('growth-ask-v1:'.$a['source'].':'.$a['reference']),0,40)],$now);
   $this->run("UPDATE growth_payment_asks SET state='taken',payment_id=?,updated_at=? WHERE tenant_id=? AND source=? AND reference=? AND state='asked'",$made['id'],$at,$this->tenant,$a['source'],$a['reference']);
   $state='open';$url=null;$problem=null;
   if($checkout){try{$s=$setup['defaultProvider']==='paypal'?$this->startPayPal($made['id'],$urls,$env,$now):$this->startStripe($made['id'],['successUrl'=>V::str($urls['successUrl']),'cancelUrl'=>V::str($urls['cancelUrl'])],$env,$now);$state=$s['state'];$url=$s['checkoutUrl']??null;}catch(\Throwable $e){$problem=$e->getMessage()?:'Checkout could not be started.';}}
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
 /** Owner choices that are not secrets: the default provider, PayPal sandbox or live, and the customer return addresses. */
 public function setup():array{$r=$this->get('SELECT setup_json,revision FROM payment_setup WHERE tenant_id=?',$this->tenant);return $r?array_merge(DEFAULT_SETUP,json_decode($r['setup_json'],true))+['revision'=>(int)$r['revision']]:DEFAULT_SETUP+['revision'=>0];}
 public function saveSetup(mixed $input,mixed $expected,string $by,string $now):array{
  $in=is_array($input)?$input:[];$who=V::actor($by);$at=V::iso($now);
  $https=function(mixed $v,string $label):string{if($v===null||$v==='')return '';if(!isHttps($v)||mb_strlen(V::str($v))>500)V::bad('invalid_setup',$label.' must be an https address.');return V::str($v);};
  $value=['defaultProvider'=>V::oneOf($in['defaultProvider']??null,['stripe','paypal'],'invalid_setup','Default provider'),'paypalMode'=>V::oneOf($in['paypalMode']??null,['sandbox','live'],'invalid_setup','PayPal mode'),
   'successUrl'=>$https($in['successUrl']??null,'The return address after payment'),'cancelUrl'=>$https($in['cancelUrl']??null,'The return address if cancelled')];
  return $this->tx(function()use($value,$expected,$who,$at){$old=$this->get('SELECT revision FROM payment_setup WHERE tenant_id=?',$this->tenant);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The payment settings changed; reload.');
   if($old)$this->run('UPDATE payment_setup SET setup_json=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=?',V::json($value),$at,$who,$this->tenant);else $this->run('INSERT INTO payment_setup(tenant_id,setup_json,revision,updated_at,updated_by) VALUES(?,?,1,?,?)',$this->tenant,V::json($value),$at,$who);
   return $value+['revision'=>$expected+1];});
 }
 /** The admin panel's provider overview: configuration by environment variable name, mode, webhook address, last test and last event. */
 public function providers(array $env):array{
  $s=$this->setup();$out=[];
  foreach(['stripe','paypal'] as $p){$missing=missingKeys(PROVIDER_ENV[$p],$env);$check=$this->get('SELECT ok,detail,at FROM payment_provider_checks WHERE tenant_id=? AND provider=?',$this->tenant,$p);
   $event=$this->get('SELECT max(received_at) at FROM payment_provider_events WHERE tenant_id=? AND provider=?',$this->tenant,$p);$key=(string)($env['STRIPE_SECRET_KEY']??'');
   $mode=$p==='stripe'?(str_starts_with($key,'sk_test_')||str_starts_with($key,'rk_test_')?'test':(str_starts_with($key,'sk_live_')||str_starts_with($key,'rk_live_')?'live':(in_array('STRIPE_SECRET_KEY',$missing,true)?'not set':'unknown key type'))):$s['paypalMode'];
   $out[]=['provider'=>$p,'label'=>$p==='stripe'?'Stripe':'PayPal','status'=>$missing?'Missing settings':'Configured','mode'=>$mode,'isDefault'=>$s['defaultProvider']===$p,'missing'=>$missing?implode(', ',$missing):'none','webhookPath'=>'/api/payment-requests/webhook',
    'lastCheck'=>$check?(((int)$check['ok'])?'Passed ':'Failed ').str_replace('T',' ',substr($check['at'],0,16)).' — '.$check['detail']:'Not tested','lastEvent'=>$event&&$event['at']!==null?$event['at']:null];}
  return $out;
 }
 private function recordCheck(string $p,bool $ok,string $detail,string $at):void{$this->run('INSERT INTO payment_provider_checks(tenant_id,provider,ok,detail,at) VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,provider) DO UPDATE SET ok=excluded.ok,detail=excluded.detail,at=excluded.at',$this->tenant,$p,$ok?1:0,mb_substr($detail,0,300),$at);}
 /** A read-only call that proves the keys work: Stripe's balance, or a PayPal access token. No payment is created. */
 public function testProvider(mixed $provider,array $env,string $now):array{
  $p=V::oneOf($provider,['stripe','paypal'],'invalid_setup','Provider');$at=V::iso($now);$missing=missingKeys(CALL_KEYS[$p],$env);
  if($missing){$detail='Set '.implode(', ',$missing).' in the server environment.';$this->recordCheck($p,false,$detail,$at);return ['provider'=>$p,'ok'=>false,'detail'=>$detail];}
  $ok=false;$detail='';
  try{
   if($p==='stripe'){$r=Transport::fetch('https://api.stripe.com/v1/balance',['method'=>'GET','headers'=>['authorization'=>'Bearer '.$env['STRIPE_SECRET_KEY']]]);$ok=$r['ok'];$detail=$r['ok']?'Stripe accepted the secret key.':'Stripe answered '.$r['status'].'.';}
   else{$t=$this->paypalToken($env);$ok=$t!==null;$detail=$t!==null?'PayPal accepted the client credentials ('.$this->setup()['paypalMode'].').':'PayPal refused the client credentials.';}
  }catch(TransportError){$detail='The provider could not be reached.';}
  $this->recordCheck($p,$ok,$detail,$at);return ['provider'=>$p,'ok'=>$ok,'detail'=>$detail];
 }
 private function paypalToken(array $env):?string{
  $r=Transport::fetch(paypalBase($this->setup()['paypalMode']).'/v1/oauth2/token',['method'=>'POST','headers'=>['authorization'=>'Basic '.base64_encode(V::str($env['PAYPAL_CLIENT_ID']??null).':'.V::str($env['PAYPAL_CLIENT_SECRET']??null)),'content-type'=>'application/x-www-form-urlencoded'],'body'=>'grant_type=client_credentials']);
  if(!$r['ok'])return null;$v=is_array($r['json']??null)?$r['json']:[];return is_string($v['access_token']??null)?$v['access_token']:null;
 }
 private function returnUrls(?array $urls):array{$s=$this->setup();$out=['successUrl'=>V::truthy($urls['successUrl']??null)?$urls['successUrl']:$s['successUrl'],'cancelUrl'=>V::truthy($urls['cancelUrl']??null)?$urls['cancelUrl']:$s['cancelUrl']];
  foreach($out as $u)if(!isHttps($u))V::bad('invalid_request','Set https return addresses in the payment settings first.');return $out;}
 /** Create a PayPal order (Orders v2). The PayPal-Request-Id makes a retry after an unknown outcome return the same order. */
 public function startPayPal(string $id,?array $urls,array $env,string $now):array{
  $at=V::iso($now);if(missingKeys(CALL_KEYS['paypal'],$env))V::bad('unavailable','PayPal is not configured for this business.');
  $back=$this->returnUrls($urls);$r=$this->row($id);if($r['state']==='pending'&&$r['checkout_url'])return ['state'=>'pending','checkoutUrl'=>$r['checkout_url']];if($r['state']!=='open')V::bad('invalid_state','This payment is '.$r['state'].'.');
  $body=V::json(['intent'=>'CAPTURE','purchase_units'=>[['reference_id'=>$id,'custom_id'=>$id,'description'=>mb_substr((string)($r['description']??$r['reference']),0,127),'amount'=>['currency_code'=>$r['currency'],'value'=>paypalValue((int)$r['amount_minor'],$r['currency'])]]],
   'application_context'=>['return_url'=>$back['successUrl'],'cancel_url'=>$back['cancelUrl'],'user_action'=>'PAY_NOW','shipping_preference'=>'NO_SHIPPING']]);
  $attempt=(int)($r['attempt']??0)+1;
  $this->tx(fn()=>$this->set($id,['state'=>'uncertain','provider'=>'paypal','checkout_params'=>$body,'attempt'=>$attempt,'problem'=>'Checkout requested; outcome not yet confirmed'],$at));
  return $this->sendPayPalOrder($id,$body,'growth-'.$id.'-'.$attempt,$env,$at);
 }
 private function sendPayPalOrder(string $id,string $body,string $requestId,array $env,string $at):array{
  try{$token=$this->paypalToken($env);}catch(TransportError){return ['state'=>'uncertain','checkoutUrl'=>null];}
  if($token===null){$this->tx(fn()=>$this->set($id,['state'=>'open','problem'=>'PayPal refused the client credentials.'],$at));return ['state'=>'open','checkoutUrl'=>null];}
  try{$res=Transport::fetch(paypalBase($this->setup()['paypalMode']).'/v2/checkout/orders',['method'=>'POST','headers'=>['authorization'=>'Bearer '.$token,'content-type'=>'application/json','paypal-request-id'=>$requestId],'body'=>$body]);}
  catch(TransportError){return ['state'=>'uncertain','checkoutUrl'=>null];}
  $v=is_array($res['json']??null)?$res['json']:[];$link=null;foreach(($v['links']??[]) as $l)if(in_array($l['rel']??null,['approve','payer-action'],true)){$link=$l['href']??null;break;}
  if(!$res['ok']||empty($v['id'])||!$link){$s=$res['status'];$definite=$s>=400&&$s<500&&$s!==409&&$s!==429;$msg=$v['message']??('Provider status '.$s);
   $this->tx(fn()=>$this->set($id,['state'=>$definite?'open':'uncertain','problem'=>mb_substr((string)$msg,0,300)],$at));return ['state'=>$definite?'open':'uncertain','checkoutUrl'=>null];}
  $this->tx(fn()=>$this->set($id,['state'=>'pending','provider_ref'=>$v['id'],'checkout_url'=>$link,'problem'=>null],$at));return ['state'=>'pending','checkoutUrl'=>$link];
 }
 /** Resolve a PayPal checkout: replay an unknown create, capture an approved order once, or apply a completed capture. */
 public function reconcilePayPal(string $id,array $env,string $now):array{
  $at=V::iso($now);$r=$this->row($id);if(!in_array($r['state'],['uncertain','pending'],true)||$r['provider']!=='paypal')V::bad('invalid_state','Nothing to reconcile.');
  if(missingKeys(CALL_KEYS['paypal'],$env))V::bad('unavailable','PayPal is not configured for this business.');
  if(!$r['provider_ref'])return $this->sendPayPalOrder($id,(string)$r['checkout_params'],'growth-'.$id.'-'.(int)$r['attempt'],$env,$at);
  return $this->capturePayPal($id,(string)$r['provider_ref'],'reconcile:'.$id.':'.V::stamp($now),$env,$at);
 }
 private function capturePayPal(string $id,string $orderId,string $eventId,array $env,string $at):array{
  try{$token=$this->paypalToken($env);}catch(TransportError){return ['state'=>$this->row($id)['state']];}
  if($token===null)return ['state'=>$this->row($id)['state']];
  $base=paypalBase($this->setup()['paypalMode']);
  try{$g=Transport::fetch($base.'/v2/checkout/orders/'.rawurlencode($orderId),['method'=>'GET','headers'=>['authorization'=>'Bearer '.$token]]);if(!$g['ok'])return ['state'=>$this->row($id)['state']];$order=is_array($g['json']??null)?$g['json']:[];}catch(TransportError){return ['state'=>$this->row($id)['state']];}
  if(($order['status']??null)==='APPROVED'){
   try{$c=Transport::fetch($base.'/v2/checkout/orders/'.rawurlencode($orderId).'/capture',['method'=>'POST','headers'=>['authorization'=>'Bearer '.$token,'content-type'=>'application/json','paypal-request-id'=>'growth-capture-'.$id],'body'=>'{}']);if(!$c['ok'])return ['state'=>$this->row($id)['state']];$order=is_array($c['json']??null)?$c['json']:[];}catch(TransportError){return ['state'=>$this->row($id)['state']];}
  }
  if(($order['status']??null)==='VOIDED')return $this->tx(function()use($id,$at){$cur=$this->row($id);if(in_array($cur['state'],PAID,true))return ['state'=>$cur['state']];$this->set($id,['state'=>'open','checkout_url'=>null,'provider_ref'=>null,'problem'=>'Checkout expired'],$at);return ['state'=>'open'];});
  $capture=$order['purchase_units'][0]['payments']['captures'][0]??null;
  if(($order['status']??null)!=='COMPLETED'||($capture['status']??null)!=='COMPLETED')return ['state'=>$this->row($id)['state']];
  return $this->applyPayPalPaid($id,$capture['amount']['value']??null,$capture['amount']['currency_code']??null,$eventId,$at);
 }
 private function applyPayPalPaid(string $id,mixed $value,mixed $code,string $eventId,string $at):array{
  return $this->tx(function()use($id,$value,$code,$eventId,$at){$r=$this->row($id);$amount=paypalMinor($value,$r['currency']);
   if($amount!==(int)$r['amount_minor']||V::str($code)!==$r['currency']){$this->set($id,['problem'=>'Provider amount or currency does not match; review before treating as paid.'],$at);return ['state'=>$r['state'],'mismatch'=>true];}
   if(in_array($r['state'],PAID,true))return ['state'=>$r['state'],'changed'=>false];
   $this->record($id,'payment',(int)$r['amount_minor'],'paypal',$at,['method'=>'paypal','event'=>$eventId]);$this->set($id,['state'=>'succeeded','paid_minor'=>(int)$r['amount_minor'],'problem'=>null],$at);return ['state'=>'succeeded','changed'=>true];});
 }
 /** Apply a PayPal webhook event once, after PayPal itself has verified its signature (see verifyPayPalWebhook). */
 public function applyPayPalEvent(mixed $event,array $env,string $now):array{
  $at=V::iso($now);$e=is_array($event)?$event:[];if(!is_string($e['id']??null)||!is_string($e['event_type']??null))V::bad('invalid_event','Malformed event.');
  if($this->get("SELECT 1 FROM payment_provider_events WHERE provider='paypal' AND event_id=?",$e['id']))return ['duplicate'=>true];
  $res=is_array($e['resource']??null)?$e['resource']:[];$units=is_array($res['purchase_units']??null)?$res['purchase_units']:[];
  $intentId=is_string($res['custom_id']??null)?$res['custom_id']:(is_string($units[0]['custom_id']??null)?$units[0]['custom_id']:null);
  $r=$intentId!==null?$this->get('SELECT * FROM payment_intents WHERE tenant_id=? AND id=?',$this->tenant,$intentId):null;$outcome='ignored';$type=$e['event_type'];
  if($r&&$type==='CHECKOUT.ORDER.APPROVED'&&is_string($res['id']??null)){$o=$this->capturePayPal($r['id'],$res['id'],$e['id'],$env,$at);$outcome=!empty($o['mismatch'])?'mismatch':($o['state']==='succeeded'?'applied':'pending');}
  elseif($r&&$type==='PAYMENT.CAPTURE.COMPLETED'){$o=$this->applyPayPalPaid($r['id'],$res['amount']['value']??null,$res['amount']['currency_code']??null,$e['id'],$at);$outcome=!empty($o['mismatch'])?'mismatch':'applied';}
  elseif($r&&($type==='PAYMENT.CAPTURE.REFUNDED'||$type==='PAYMENT.CAPTURE.REVERSED')){$value=$res['amount']['value']??null;
   $this->tx(function()use($r,$value,$e,$at,&$outcome){$cur=$this->row($r['id']);$refund=paypalMinor($value,$cur['currency']);if(!in_array($cur['state'],PAID,true)||$refund===null||$refund<=0){$outcome='stale';return;}
    $total=min((int)$cur['refunded_minor']+$refund,(int)$cur['paid_minor']);$added=$total-(int)$cur['refunded_minor'];if($added<=0){$outcome='stale';return;}
    $this->record($r['id'],'refund',$added,'paypal',$at,['method'=>'paypal','event'=>$e['id']]);$this->set($r['id'],['refunded_minor'=>$total,'state'=>$total>=(int)$cur['paid_minor']?'refunded':'partially_refunded'],$at);$outcome='applied';});}
  elseif($r&&$type==='PAYMENT.CAPTURE.DENIED'){$this->tx(function()use($r,$at,&$outcome){$cur=$this->row($r['id']);if(in_array($cur['state'],PAID,true)){$outcome='stale';return;}$this->set($r['id'],['state'=>'failed','problem'=>'Payment denied at the provider'],$at);$outcome='applied';});}
  $this->run('INSERT INTO payment_provider_events(provider,event_id,tenant_id,type,intent_id,outcome,received_at) VALUES(?,?,?,?,?,?,?)','paypal',$e['id'],$this->tenant,$type,$r?$r['id']:null,$outcome,$at);
  return ['duplicate'=>false,'outcome'=>$outcome];
 }
 /** PayPal webhooks are verified by PayPal (verify-webhook-signature) against the configured webhook ID before anything is applied. */
 public function verifyPayPalWebhook(array $headers,mixed $eventObject,array $env):bool{
  if(missingKeys(PROVIDER_ENV['paypal'],$env))return false;
  foreach(['paypal-auth-algo','paypal-cert-url','paypal-transmission-id','paypal-transmission-sig','paypal-transmission-time'] as $h)if(!V::truthy($headers[$h]??null))return false;
  try{$token=$this->paypalToken($env);}catch(TransportError){return false;}if($token===null)return false;
  try{$r=Transport::fetch(paypalBase($this->setup()['paypalMode']).'/v1/notifications/verify-webhook-signature',['method'=>'POST','headers'=>['authorization'=>'Bearer '.$token,'content-type'=>'application/json'],
    'body'=>V::json(['auth_algo'=>$headers['paypal-auth-algo'],'cert_url'=>$headers['paypal-cert-url'],'transmission_id'=>$headers['paypal-transmission-id'],'transmission_sig'=>$headers['paypal-transmission-sig'],'transmission_time'=>$headers['paypal-transmission-time'],'webhook_id'=>$env['PAYPAL_WEBHOOK_ID'],'webhook_event'=>$eventObject])]);}catch(TransportError){return false;}
  if(!$r['ok'])return false;$v=is_array($r['json']??null)?$r['json']:[];return ($v['verification_status']??null)==='SUCCESS';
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
 'queries'=>['list'=>fn($c,$p)=>['payments'=>$c['store']->list(($p['state']??'')?:null)],'detail'=>fn($c,$p)=>$c['store']->detail((string)($p['id']??'')),'settlement'=>fn($c,$p)=>$c['store']->settlement((string)($p['from']??''),(string)($p['to']??'')),'providers'=>fn($c,$p)=>['providers'=>$c['store']->providers(getenv()),'setup'=>$c['store']->setup()]],
 'commands'=>[
  'create'=>fn($c,$b)=>$c['store']->create($b,$c['now']),
  'record-manual'=>fn($c,$b)=>$c['store']->recordManual($b,$c['actor'],$c['now']),
  'start-stripe'=>fn($c,$b)=>$c['store']->startStripe(V::field($b,'id'),['successUrl'=>V::field($b,'successUrl'),'cancelUrl'=>V::field($b,'cancelUrl')],getenv(),$c['now']),
  'start-paypal'=>fn($c,$b)=>$c['store']->startPayPal(V::field($b,'id'),null,getenv(),$c['now']),
  'reconcile'=>fn($c,$b)=>$c['store']->detail(V::field($b,'id'))['provider']==='paypal'?$c['store']->reconcilePayPal(V::field($b,'id'),getenv(),$c['now']):$c['store']->reconcileStripe(V::field($b,'id'),getenv(),$c['now']),
  'save-setup'=>fn($c,$b)=>$c['store']->saveSetup($b['setup']??[],$b['revision']??null,$c['actor'],$c['now']),
  'test-provider'=>fn($c,$b)=>$c['store']->testProvider($b['provider']??null,getenv(),$c['now']),
  'take-asks'=>fn($c,$b)=>$c['store']->takeAsks(['successUrl'=>$b['successUrl']??null,'cancelUrl'=>$b['cancelUrl']??null],$c['actor'],getenv(),$c['now']),
  'cancel'=>fn($c,$b)=>$c['store']->cancel(V::field($b,'id'),$b['revision']??null,$c['now']),
  'record-refund'=>fn($c,$b)=>$c['store']->recordRefund($b,$c['actor'],$c['now']),
 ],
 /** Stripe and PayPal call this with the raw body; nothing is applied before the provider's signature is verified. */
 'webhook'=>function(Store $s,array $req,array $env,int $nowMs)use($json){
  $len=(int)($req['headers']['content-length']??0);if($len>262144||strlen($req['raw'])>262144)return $json(413,['error'=>'Too large.']);
  if(V::truthy($req['headers']['paypal-transmission-id']??null)){
   try{$event=json_decode($req['raw'],true,512,JSON_THROW_ON_ERROR);$object=json_decode($req['raw'],false,512,JSON_THROW_ON_ERROR);}catch(\JsonException){return $json(400,['error'=>'Invalid body.']);}
   if(!$s->verifyPayPalWebhook($req['headers'],$object,$env))return $json(400,['error'=>'Invalid signature.']);
   try{return $json(200,$s->applyPayPalEvent($event,$env,V::isoMs($nowMs)));}catch(\Throwable){return $json(500,['error'=>'Not processed.']);}
  }
  if(empty($env['STRIPE_WEBHOOK_SECRET']))return $json(503,['error'=>'Not configured.']);
  if(!verifyStripe($req['raw'],$req['headers']['stripe-signature']??null,$env['STRIPE_WEBHOOK_SECRET'],intdiv($nowMs,1000)))return $json(400,['error'=>'Invalid signature.']);
  try{$event=json_decode($req['raw'],true,512,JSON_THROW_ON_ERROR);}catch(\JsonException){return $json(400,['error'=>'Invalid body.']);}
  try{return $json(200,$s->applyStripeEvent($event,V::isoMs($nowMs)));}catch(\Throwable){return $json(500,['error'=>'Not processed.']);}
 }];
