<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Growth module kernel for the PHP client (PHP 8.1+, PDO SQLite). Mirrors client-runtime-adapters/kernel/node/kernel.ts:
 * same tables, error codes, command ledger, money rules and append-only triggers, so both runtimes pass the same vectors. */
final class ModuleError extends \RuntimeException {
 public function __construct(public readonly string $codeName, string $message){parent::__construct($message);}
}
final class V {
 public static function bad(string $code,string $message):never{throw new ModuleError($code,$message);}
 public static function isKey(mixed $v):bool{return is_string($v)&&preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$v)===1;}
 /** JavaScript String.prototype.trim: Unicode white space and line terminators, not only ASCII. */
 public static function trim(string $v):string{$t=preg_replace('/^[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+|[\s\x{FEFF}\x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}]+$/u','',$v);return $t===null?trim($v):$t;}
 public static function isBounded(mixed $v,int $n):bool{return is_string($v)&&self::trim($v)!==''&&mb_strlen($v)<=$n&&preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v)!==1;}
 public static function isWhole(mixed $v,int|float $min,int|float $max):bool{return is_int($v)&&$v>=$min&&$v<=$max;}
 public static function isDate(mixed $v):bool{if(!is_string($v)||preg_match('/^(\d{4})-(\d{2})-(\d{2})$/',$v,$m)!==1)return false;return checkdate((int)$m[2],(int)$m[3],(int)$m[1]);}
 public static function isEmail(mixed $v):bool{return self::isBounded($v,254)&&preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u',self::trim((string)$v))===1;}
 public static function text(mixed $v,int $n,string $code='invalid_request',string $label='A value'):string{if(!self::isBounded($v,$n))self::bad($code,$label.' is missing or too long.');return self::trim((string)$v);}
 public static function optionalText(mixed $v,int $n,string $code='invalid_request',string $label='A value'):?string{if($v===null||$v==='')return null;return self::text($v,$n,$code,$label);}
 public static function whole(mixed $v,int|float $min,int|float $max,string $code='invalid_request',string $label='A number'):int{if(!self::isWhole($v,$min,$max))self::bad($code,"$label must be a whole number from $min to $max.");return $v;}
 public static function id(mixed $v,string $code='invalid_request'):string{if(!self::isKey($v))self::bad($code,'An ID must be lowercase letters, digits, - or _.');return $v;}
 /** Milliseconds since the epoch, like Date.parse. */
 public static function stamp(mixed $v):int{if(!is_string($v)||($t=self::parse($v))===null)self::bad('invalid_time','A valid timestamp is required.');return $t;}
 /** Date.parse for the forms the modules exchange: ISO 8601 (date, date-time, optional offset; day overflow as in V8) and
  * RFC 2822. Free-form text such as "tomorrow" or "" is refused, as in Node. A date-time without an offset is read as UTC. */
 public static function parse(string $v):?int{
  if(preg_match('/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?([Zz]|[+-]\d{2}:?\d{2})?$/',$v,$m)===1){
   [$y,$mo,$d,$h,$i,$sec]=[(int)$m[1],(int)(($m[2]??'')?:1),(int)(($m[3]??'')?:1),(int)($m[4]??0),(int)($m[5]??0),(int)(($m[6]??'')?:0)];$ms=(int)str_pad(substr($m[7]??'',0,3),3,'0');
   if($mo<1||$mo>12||$d<1||$d>31||$h>24||$i>59||$sec>59||($h===24&&($i||$sec||$ms)))return null;
   $off=0;$z=$m[8]??'';if($z!==''&&strtoupper($z)!=='Z'){$z=str_replace(':','',$z);$off=((int)substr($z,1,2)*60+(int)substr($z,3,2))*60000*($z[0]==='-'?-1:1);}
   return gmmktime($h,$i,$sec,$mo,$d,$y)*1000+$ms-$off;
  }
  // RFC 2822: the weekday name is ignored (as in V8) rather than used to move the date.
  $r=preg_replace('/^[A-Za-z]{3},\s*/','',$v);$d=\DateTimeImmutable::createFromFormat('!d M Y H:i:s O',$r)?:\DateTimeImmutable::createFromFormat('!d M Y H:i:s T',$r);
  return $d?(int)$d->format('Uv'):null;
 }
 public static function iso(mixed $v):string{return self::isoMs(self::stamp($v));}
 public static function isoMs(int $ms):string{return gmdate('Y-m-d\TH:i:s',intdiv($ms,1000)).'.'.str_pad((string)($ms%1000),3,'0',STR_PAD_LEFT).'Z';}
 public static function actor(mixed $v):string{if(!self::isBounded($v,120))self::bad('invalid_actor','A valid staff identity is required.');return self::trim((string)$v);}
 public static function oneOf(mixed $v,array $values,string $code='invalid_request',string $label='A value'):string{if(!in_array($v,$values,true))self::bad($code,$label.' is not allowed.');return $v;}
 public static function plain(mixed $v,string $code='invalid_request'):array{if(!is_array($v)||($v!==[]&&array_is_list($v)))self::bad($code,'An object is required.');return $v;}
 public static function onlyKeys(array $v,array $allowed,string $code='invalid_request'):array{foreach(array_keys($v) as $k)if(!in_array($k,$allowed,true))self::bad($code,'Unexpected fields were supplied.');return $v;}
 public static function requestKey(mixed $v):string{if(!is_string($v)||preg_match('/^[A-Za-z0-9_-]{16,128}$/',$v)!==1)self::bad('invalid_request','A 16–128 character request key is required.');return $v;}
 /** JavaScript truthiness, so "if(!data.x)" rules read the same in both runtimes. */
 public static function truthy(mixed $v):bool{return !($v===null||$v===false||$v===0||$v===0.0||$v==='');}
 /** JavaScript String(body.k): a missing key is "undefined", null is "null". */
 public static function field(array $b,string $k):string{return array_key_exists($k,$b)?self::str($b[$k]):'undefined';}
 /** JavaScript String(v) for JSON values. */
 public static function str(mixed $v):string{return match(true){$v===null=>'null',is_bool($v)=>$v?'true':'false',is_string($v)=>$v,is_int($v)=>(string)$v,is_float($v)=>json_encode($v),is_array($v)&&array_is_list($v)=>implode(',',array_map(fn($x)=>$x===null?'':self::str($x),$v)),default=>'[object Object]'};}
 /** application/x-www-form-urlencoded exactly as URLSearchParams.toString() writes it (UTF-8, space as +, *-._ unescaped). */
 public static function form(array $pairs):string{$enc=fn(string $s)=>str_replace(' ','+',(string)preg_replace_callback('/[^A-Za-z0-9*\-._ ]/',fn($m)=>implode('',array_map(fn($b)=>'%'.strtoupper(bin2hex($b)),str_split($m[0]))),$s));
  $o=[];foreach($pairs as $k=>$v)$o[]=$enc((string)$k).'='.$enc((string)$v);return implode('&',$o);}
 /** new URLSearchParams(raw): pairs in order, + as space, percent-decoded; a later duplicate wins, as in Object.fromEntries. Keys keep dots. */
 public static function parseForm(string $raw):array{$o=[];if($raw==='')return $o;foreach(explode('&',ltrim($raw,'?')) as $part){if($part==='')continue;$kv=explode('=',$part,2);$o[urldecode($kv[0])]=urldecode($kv[1]??'');}return $o;}
 /** Decodes stored JSON; an empty object stays an object so output matches Node. */
 public static function object(string $json):mixed{$v=json_decode($json,true);return $v===[]&&trim($json)==='{}'?new \stdClass:$v;}
 public static function sha(string $v):string{return hash('sha256',$v);}
 public static function newId():string{$b=random_bytes(16);$b[6]=chr(ord($b[6])&0x0f|0x40);$b[8]=chr(ord($b[8])&0x3f|0x80);return vsprintf('%s%s-%s-%s-%s-%s%s%s',str_split(bin2hex($b),4));}
 /** JSON like JavaScript's JSON.stringify for hashing payloads identically in both runtimes. */
 public static function json(mixed $v):string{return json_encode($v,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION);}
}
final class Money {
 private const EXP=['BHD'=>3,'IQD'=>3,'JOD'=>3,'KWD'=>3,'LYD'=>3,'OMR'=>3,'TND'=>3,'CLP'=>0,'ISK'=>0,'JPY'=>0,'KRW'=>0,'PYG'=>0,'UGX'=>0,'VND'=>0,'XAF'=>0,'XOF'=>0,'XPF'=>0];
 private const TWO='EUR USD GBP CHF SEK NOK DKK PLN CZK HUF RON BGN CAD AUD NZD SGD HKD CNY INR BRL MXN ZAR TRY ILS AED SAR UAH GEL RSD MDL BAM MKD ALL';
 public static function currency(mixed $v):string{if(!is_string($v)||preg_match('/^[A-Z]{3}$/',$v)!==1||(!isset(self::EXP[$v])&&!in_array($v,explode(' ',self::TWO),true)))V::bad('invalid_currency','Use a supported ISO 4217 currency code.');return $v;}
 public static function exponent(string $c):int{return self::EXP[self::currency($c)]??2;}
 public static function format(int $amount,string $code):string{$e=self::exponent($code);$sign=$amount<0?'-':'';$s=str_pad((string)abs($amount),$e+1,'0',STR_PAD_LEFT);return $sign.($e?substr($s,0,-$e).'.'.substr($s,-$e):$s).' '.$code;}
 public static function minor(mixed $v,string $label='An amount',int $min=0):int{return V::whole($v,$min,10_000_000_000_000,'invalid_amount',$label);}
 /** Basis points of an amount, half away from zero. */
 /** Node's Number.MAX_SAFE_INTEGER: amounts above it are refused in both runtimes, so results never differ. */
 private const MAX_SAFE=9007199254740991;
 private static function safe(int|float ...$values):void{foreach($values as $v)if(!is_int($v)||abs($v)>self::MAX_SAFE)V::bad('invalid_amount','The total is too large.');}
 /** Basis points of an amount, half away from zero, without overflowing 64-bit integers: the amount is split at 10000. */
 public static function share(int $amount,int $bp):int{$hi=intdiv($amount,10000);$lo=$amount%10000;$n=$lo*$bp;$q=intdiv($n,10000);$r=$n%10000;return $hi*$bp+($r*2>=10000?$q+1:($r*2<=-10000?$q-1:$q));}
 public static function lines(mixed $v,int $max=200):array{
  if(!is_array($v)||!array_is_list($v)||count($v)<1||count($v)>$max)V::bad('invalid_lines',"Provide 1–$max lines.");
  return array_map(function($x){$l=V::onlyKeys(V::plain($x,'invalid_lines'),['description','quantity','unitMinor','taxBasisPoints'],'invalid_lines');
   return ['description'=>V::text($l['description']??null,300,'invalid_lines','A line description'),'quantity'=>V::whole($l['quantity']??null,1,1_000_000,'invalid_lines','A quantity'),'unitMinor'=>self::minor($l['unitMinor']??null,'A unit price'),'taxBasisPoints'=>V::whole($l['taxBasisPoints']??null,0,10000,'invalid_lines','A tax rate')];},$v);
 }
 public static function totals(array $items):array{$net=0;$tax=0;$out=[];foreach($items as $l){$ln=$l['quantity']*$l['unitMinor'];self::safe($ln);$lt=self::share($ln,$l['taxBasisPoints']);self::safe($lt,$ln+$lt);$net+=$ln;$tax+=$lt;self::safe($net,$tax,$net+$tax);$out[]=$l+['netMinor'=>$ln,'taxMinor'=>$lt,'totalMinor'=>$ln+$lt];}return ['lines'=>$out,'netMinor'=>$net,'taxMinor'=>$tax,'totalMinor'=>$net+$tax];}
 /** Tax-inclusive lines: the net is the gross divided by 1+rate, rounded half up, computed in parts so it never overflows. */
 public static function inclusiveTotals(array $items):array{$gross=0;$tax=0;$out=[];foreach($items as $l){$g=$l['quantity']*$l['unitMinor'];self::safe($g);$d=10000+$l['taxBasisPoints'];$hi=intdiv($g,$d);$lo=$g%$d;$n=$lo*10000;$q=intdiv($n,$d);$net=$hi*10000+(($n%$d)*2>=$d?$q+1:$q);$t=$g-$net;$gross+=$g;$tax+=$t;self::safe($gross,$tax,$gross-$tax);$out[]=$l+['netMinor'=>$net,'taxMinor'=>$t,'totalMinor'=>$g];}return ['lines'=>$out,'netMinor'=>$gross-$tax,'taxMinor'=>$tax,'totalMinor'=>$gross,'taxIncluded'=>true];}
}
/** UE bridge settings and outbox (twin of ueSettings/ueOutboxSchema in ../node/kernel.ts; contracts/ue-bridge-v1.json). */
final class Ue {
 public const OUTBOX="CREATE TABLE IF NOT EXISTS growth_ue_outbox (tenant_id TEXT NOT NULL, event_id TEXT NOT NULL, event_type TEXT NOT NULL, schema_version INTEGER NOT NULL,
  business_id TEXT NOT NULL, installation_id TEXT NOT NULL, envelope_json TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','leased','acknowledged','retry','dead')),
  attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT NOT NULL, lease_owner TEXT, lease_expires_at TEXT, last_error TEXT, created_at TEXT NOT NULL, delivered_at TEXT,
  PRIMARY KEY(tenant_id,event_id));
 CREATE INDEX IF NOT EXISTS growth_ue_outbox_due ON growth_ue_outbox(tenant_id,status,next_attempt_at);";
 private static function env(string $k):string{$v=getenv($k);return $v===false?'':(string)$v;}
 private static function okId(string $v):bool{return preg_match('/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/',$v)===1;}
 public static function settings():array{
  $raw=strtoupper(trim(self::env('GROWTH_UE_MODE')?:'LOCAL'));$base=['url'=>self::env('GROWTH_UE_URL'),'token'=>self::env('GROWTH_UE_TOKEN'),'business'=>self::env('GROWTH_UE_BUSINESS'),'installation'=>self::env('GROWTH_UE_INSTALLATION')];
  if($raw==='LOCAL')return ['mode'=>'LOCAL']+$base;
  if($raw==='UE_MANAGED')return ['mode'=>'LOCAL','problem'=>'UE_MANAGED needs an accepted migration and is not available yet; the local database stays authoritative.']+$base;
  if($raw!=='CONNECTED')return ['mode'=>'LOCAL','problem'=>'Unknown GROWTH_UE_MODE; use LOCAL or CONNECTED.']+$base;
  $u=parse_url($base['url']);$scheme=strtolower((string)($u['scheme']??''));$host=strtolower((string)($u['host']??''));
  $okUrl=($scheme==='https'&&$host!=='')||($scheme==='http'&&in_array($host,['127.0.0.1','localhost','[::1]','::1'],true));
  $problem=!$okUrl?'GROWTH_UE_URL must be an https address.':(preg_match('/^[A-Za-z0-9._-]{20,400}$/',$base['token'])!==1?'GROWTH_UE_TOKEN is missing or invalid.':(!self::okId($base['business'])?'GROWTH_UE_BUSINESS is missing or invalid.':(!self::okId($base['installation'])?'GROWTH_UE_INSTALLATION is missing or invalid.':null)));
  return ['mode'=>'CONNECTED']+($problem?['problem'=>$problem]:[])+$base;
 }
}
abstract class ScopedStore {
 private int $depth=0;
 public function __construct(protected \PDO $db,protected string $tenant){if(!V::isBounded($tenant,120))V::bad('invalid_tenant','A business scope is required.');$db->setAttribute(\PDO::ATTR_ERRMODE,\PDO::ERRMODE_EXCEPTION);}
 abstract public function migrate():void;
 protected function migrateKernel():void{$this->db->exec("CREATE TABLE IF NOT EXISTS growth_commands (tenant_id TEXT NOT NULL, scope TEXT NOT NULL, key_hash TEXT NOT NULL, payload_hash TEXT, result_json TEXT, created_at TEXT NOT NULL, PRIMARY KEY(tenant_id,scope,key_hash));
  CREATE TABLE IF NOT EXISTS growth_rate_windows (tenant_id TEXT NOT NULL, scope TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(tenant_id,scope,minute));
  CREATE TABLE IF NOT EXISTS growth_sequences (tenant_id TEXT NOT NULL, name TEXT NOT NULL, next_value INTEGER NOT NULL, PRIMARY KEY(tenant_id,name));");$this->db->exec(Ue::OUTBOX);}
 public static function appendOnly(\PDO $db,string $table):void{if(preg_match('/^[a-z_]+$/',$table)!==1)V::bad('invalid_table','Invalid table.');
  $db->exec("CREATE TRIGGER IF NOT EXISTS {$table}_no_update BEFORE UPDATE ON $table BEGIN SELECT RAISE(ABORT,'append_only'); END; CREATE TRIGGER IF NOT EXISTS {$table}_no_delete BEFORE DELETE ON $table BEGIN SELECT RAISE(ABORT,'append_only'); END;");}
 protected function translate(\Throwable $e):\Throwable{return str_contains($e->getMessage(),'append_only')?new ModuleError('append_only','History cannot be changed.'):$e;}
 protected function tx(callable $fn):mixed{
  if($this->depth)return $fn();$this->db->exec('BEGIN IMMEDIATE');$this->depth++;
  try{$r=$fn();$this->db->exec('COMMIT');return $r;}catch(\Throwable $e){$this->db->exec('ROLLBACK');throw $this->translate($e);}finally{$this->depth--;}
 }
 protected function get(string $sql,mixed ...$p):?array{$s=$this->db->prepare($sql);$s->execute($p);$r=$s->fetch(\PDO::FETCH_ASSOC);return $r===false?null:$r;}
 protected function all(string $sql,mixed ...$p):array{$s=$this->db->prepare($sql);$s->execute($p);return $s->fetchAll(\PDO::FETCH_ASSOC);}
 protected function run(string $sql,mixed ...$p):int{$s=$this->db->prepare($sql);$s->execute($p);return $s->rowCount();}
 /** Which modules the client has enabled; tests may set it. In a kit the client's module manifest (Alma\GrowthModules) decides,
  * so an optional integration follows the selection, not a view that a disabled module left behind. */
 public static ?\Closure $integrationCheck=null;
 /** Sets up an enabled partner that has not migrated yet; tests may set it. In a kit the partner pack is loaded and migrated. */
 public static ?\Closure $integrationInit=null;
 /** Shared stock-hold ledger between the online store and inventory (same DDL as Node's stockHoldsSchema). */
 /** Shared payment-ask ledger between the online store and payment requests (same DDL as Node's paymentAsksSchema). */
 public const PAYMENT_ASKS="CREATE TABLE IF NOT EXISTS growth_payment_asks (tenant_id TEXT NOT NULL, source TEXT NOT NULL, reference TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL, description TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('asked','taken','withdrawn','closed')), payment_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY(tenant_id,source,reference));";
 public const STOCK_HOLDS="CREATE TABLE IF NOT EXISTS growth_stock_holds (tenant_id TEXT NOT NULL, source TEXT NOT NULL, reference TEXT NOT NULL, sku TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK(quantity>0), state TEXT NOT NULL CHECK(state IN ('held','sold','released')), applied INTEGER NOT NULL DEFAULT 0 CHECK(applied IN (0,1)),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,source,reference,sku));";
 /** An optional read of another pack's versioned view: the module must be enabled for this client and its view present. */
 protected function integration(string $module,string $view):bool{
  $check=self::$integrationCheck??(class_exists('\Alma\GrowthModules')?fn(string $m)=>\Alma\GrowthModules::enabled($m):null);
  if($check&&!$check($module))return false;
  $exists=fn()=>(bool)$this->get("SELECT 1 FROM sqlite_master WHERE type='view' AND name=?",$view);
  $present=$exists();
  // An enabled partner that has not created its tables and views yet is set up first (in a kit: its pack is loaded and migrated).
  if(!$present&&$check){
   $init=self::$integrationInit??(class_exists('\Alma\Growth\Route')&&class_exists('\Alma\Growth\Runtime')?function(string $m){[,$pack]=Route::load($m);Runtime::store($m,$pack['store']);}:null);
   if($init){try{$init($module);}catch(\Throwable){}$present=$exists();}
  }
  // In a kit an enabled partner that has not created its view yet must not be mistaken for an absent one (fail safely).
  if(!$present&&$check)V::bad('unavailable',"The $module module is enabled but not set up yet. Open it once, then try again.");
  return $present;
 }
 /** Queues a UE bridge event in the caller's transaction when the installation is CONNECTED; returns its ID, or null in LOCAL mode. */
 protected function ueEmit(string $eventType,string $moduleId,array $entity,array $payload,string $now):?string{
  $s=Ue::settings();if($s['mode']!=='CONNECTED')return null;
  $eventId=V::newId();$at=V::iso($now);
  $envelope=['eventId'=>$eventId,'eventType'=>$eventType,'schemaVersion'=>1,'businessId'=>$s['business'],'installationId'=>$s['installation'],'source'=>['application'=>'growthfinal','moduleId'=>$moduleId,'runtime'=>'php'],'entity'=>$entity,'occurredAt'=>$at,'correlationId'=>$eventId,'classification'=>'internal','payload'=>$payload];
  $this->run("INSERT INTO growth_ue_outbox(tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at) VALUES(?,?,?,?,?,?,?,'pending',0,?,?)",$this->tenant,$eventId,$eventType,1,$s['business'],$s['installation'],V::json($envelope),$at,$at);
  return $eventId;
 }
 /** Same key + same payload returns the first result; a different payload is a conflict; an erased key stays refused. */
 protected function command(string $scope,mixed $key,mixed $payload,string $now,callable $fn):array{
  $keyHash=V::sha('growth-command-v1:'.$scope.':'.V::requestKey($key));$payloadHash=V::sha(V::json($payload));
  return $this->tx(function()use($scope,$keyHash,$payloadHash,$now,$fn){
   $old=$this->get('SELECT payload_hash,result_json FROM growth_commands WHERE tenant_id=? AND scope=? AND key_hash=?',$this->tenant,$scope,$keyHash);
   if($old){if($old['payload_hash']===null)V::bad('erased_request','This request was erased; start a new one.');if($old['payload_hash']!==$payloadHash)V::bad('request_conflict','This request key was used for different details.');return json_decode($old['result_json'],true)+['replayed'=>true];}
   $result=$fn();$this->run('INSERT INTO growth_commands(tenant_id,scope,key_hash,payload_hash,result_json,created_at) VALUES(?,?,?,?,?,?)',$this->tenant,$scope,$keyHash,$payloadHash,V::json($result),V::iso($now));return $result;
  });
 }
 protected function tombstone(string $scope,string $key):void{$this->run('UPDATE growth_commands SET payload_hash=NULL,result_json=NULL WHERE tenant_id=? AND scope=? AND key_hash=?',$this->tenant,$scope,V::sha('growth-command-v1:'.$scope.':'.V::requestKey($key)));}
 protected function nextNumber(string $name,int $start=1):int{return $this->tx(function()use($name,$start){
  $this->run('INSERT INTO growth_sequences(tenant_id,name,next_value) VALUES(?,?,?) ON CONFLICT(tenant_id,name) DO NOTHING',$this->tenant,$name,$start);
  $v=(int)$this->get('SELECT next_value FROM growth_sequences WHERE tenant_id=? AND name=?',$this->tenant,$name)['next_value'];$this->run('UPDATE growth_sequences SET next_value=next_value+1 WHERE tenant_id=? AND name=?',$this->tenant,$name);return $v;});}
 public function consumeLimit(string $scope,string $now,int $maximum=30):array{
  $ms=V::stamp($now);V::whole($maximum,1,10000,'invalid_limit','The limit');$minute=intdiv($ms,60000);
  return $this->tx(function()use($scope,$minute,$maximum,$ms){
   $this->run('DELETE FROM growth_rate_windows WHERE tenant_id=? AND scope=? AND minute<?',$this->tenant,$scope,$minute-2);
   $n=$this->run('INSERT INTO growth_rate_windows(tenant_id,scope,minute,attempts) VALUES(?,?,?,1) ON CONFLICT(tenant_id,scope,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?',$this->tenant,$scope,$minute,$maximum);
   return ['limited'=>$n===0,'retryAfterSec'=>max(1,(int)ceil((($minute+1)*60000-$ms)/1000))];});
 }
}
