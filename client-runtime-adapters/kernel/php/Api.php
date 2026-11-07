<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Declarative module APIs for the PHP client. Mirrors client-runtime-adapters/kernel/node/http.ts: the same contract
 * (generated from the Node pack as contract.json), the same guard order, status codes, error codes and JSON bodies.
 * handle() is pure (request and identity in, response out) so tests drive it exactly as the Node fixture drives Node. */
final class Api {
 private const STATUS=['body_too_large'=>413,'content_type'=>415,'not_found'=>404,'unavailable'=>404,'stale_revision'=>409,'request_conflict'=>409,'erased_request'=>409,'conflict'=>409,'taken'=>409,'append_only'=>409,'invalid_state'=>409,'insufficient'=>409,'over_budget'=>409,'forbidden'=>403];
 private static function json(mixed $v,int $status=200,array $headers=[]):array{return ['status'=>$status,'body'=>$v??['ok'=>true],'headers'=>['Cache-Control'=>'no-store']+$headers];}
 public static function failure(\Throwable $e):array{
  if(!$e instanceof ModuleError)return self::json(['error'=>'The request could not be completed.'],500);
  return self::json(['error'=>$e->getMessage(),'code'=>$e->codeName],self::STATUS[$e->codeName]??400);
 }
 /** JSON objects only; objects become associative arrays and an empty object stays an object on output. */
 public static function readJson(array $req,int $max=32768):array{
  if(preg_match('/^application\/json(?:\s*;|$)/i',(string)($req['contentType']??''))!==1)V::bad('content_type','Use a JSON request.');
  $len=$req['contentLength']??null;
  if($len!==null&&$len!==''&&(preg_match('/^\d+$/',(string)$len)!==1||(int)$len>$max))V::bad('body_too_large','The request is too large.');
  $raw=$req['body']??null;if($raw===null)V::bad('invalid_body','The request body is missing.');
  if(strlen($raw)>$max)V::bad('body_too_large','The request is too large.');
  if(!mb_check_encoding($raw,'UTF-8'))V::bad('invalid_body','The request body is invalid.');
  try{$v=json_decode($raw,false,512,JSON_THROW_ON_ERROR);}catch(\JsonException){V::bad('invalid_body','The request body is invalid.');}
  if(!$v instanceof \stdClass)V::bad('invalid_body','The request body is invalid.');
  return self::arrays($v);
 }
 private static function arrays(mixed $v):mixed{if($v instanceof \stdClass){$o=[];foreach(get_object_vars($v) as $k=>$x)$o[(string)$k]=self::arrays($x);return $o;}if(is_array($v))return array_map([self::class,'arrays'],$v);return $v;}
 private static function gate(array $c,array $deps,bool $owner):?array{
  if(!($deps['enabled']??true))return self::json(['error'=>'Module not enabled.'],404);
  if(!($deps['can'])($c['permission']))return self::json(['error'=>'Unauthorized.'],401);
  if($owner&&!($deps['owner'])())return self::json(['error'=>'Owner permission required.'],403);
  return null;
 }
 private static function ctx(array $deps,bool $owner,string $actor):array{return ['store'=>($deps['store'])(),'actor'=>$actor,'now'=>($deps['clock'])(),'owner'=>$owner];}
 /** Staff/owner API: GET ?query=name (or ?query=ui), POST {action,...}. $deps: enabled, can(permission), owner(), actor(), store(), clock(). */
 public static function admin(array $c,array $h,array $req,array $deps):array{
  if(($req['method']??'GET')==='GET'){
   $name=(string)($req['query']['query']??'');
   if($name==='ui'){if($g=self::gate($c,$deps,false))return $g;return self::json(['ui'=>$c['ui']??null,'owner'=>($deps['owner'])()]);}
   $q=$c['queries'][$name]??null;if(!$q||!isset($h['queries'][$name]))return self::json(['error'=>'Unknown query.'],400);
   if($g=self::gate($c,$deps,!empty($q['owner'])))return $g;
   try{return self::json(($h['queries'][$name])(self::ctx($deps,($deps['owner'])(),($deps['actor'])()),$req['query']));}catch(\Throwable $e){return self::failure($e);}
  }
  if(!($deps['enabled']??true))return self::json(['error'=>'Module not enabled.'],404);
  if(empty($req['sameOrigin']))return self::json(['error'=>'Invalid request origin.'],403);
  try{
   $body=self::readJson($req);$action=is_string($body['action']??null)?$body['action']:'';$cmd=$c['commands'][$action]??null;
   if(!$cmd||!isset($h['commands'][$action]))return self::json(['error'=>'Unknown action.'],400);
   foreach(array_keys($body) as $k)if($k!=='action'&&!in_array($k,$cmd['fields'],true))return self::json(['error'=>'Unexpected fields were supplied.'],400);
   if($g=self::gate($c,$deps,!empty($cmd['owner'])))return $g;
   return self::json(($h['commands'][$action])(self::ctx($deps,($deps['owner'])(),($deps['actor'])()),$body));
  }catch(\Throwable $e){return self::failure($e);}
 }
 /** Public API: no sign-in, a durable per-business rate cap on every command, a honeypot field, embeddable forms. */
 public static function public(array $c,array $h,array $req,array $deps):array{
  if(!($deps['enabled']??true))return self::json(['error'=>'Module not enabled.'],404);
  if(($req['method']??'GET')==='GET'){
   if(($req['query']['query']??'')==='ui')return self::json(['ui'=>$c['publicUi']??null]);
   $name=(string)($req['query']['query']??'');if(!isset($c['publicQueries'][$name],$h['publicQueries'][$name]))return self::json(['error'=>'Unknown query.'],400);
   try{return self::json(($h['publicQueries'][$name])(self::ctx($deps,false,'public'),$req['query']));}catch(\Throwable $e){return self::failure($e);}
  }
  try{
   $store=($deps['store'])();$at=($deps['clock'])();
   $l=$store->consumeLimit($c['module'].':public',$at,(int)($c['publicLimit']??30));
   if($l['limited'])return self::json(['error'=>'Too many requests. Please try again shortly.'],429,['Retry-After'=>(string)$l['retryAfterSec']]);
   $body=self::readJson($req,16384);$action=is_string($body['action']??null)?$body['action']:'';$cmd=$c['publicCommands'][$action]??null;
   if(!$cmd||!isset($h['publicCommands'][$action]))return self::json(['error'=>'Unknown action.'],400);
   if(array_key_exists('website',$body)&&$body['website']!=='')return self::json(['error'=>'Invalid request.'],400);
   foreach(array_keys($body) as $k)if($k!=='action'&&$k!=='website'&&!in_array($k,$cmd['fields'],true))return self::json(['error'=>'Unexpected fields were supplied.'],400);
   unset($body['website']);
   return self::json(($h['publicCommands'][$action])(['store'=>$store,'actor'=>'public','now'=>$at,'owner'=>false],$body));
  }catch(\Throwable $e){return self::failure($e);}
 }
}

/** The client's module database (engagement.db beside the kit database, as in Node) and one migrated store per module. */
final class Runtime {
 private static array $db=[];private static array $stores=[];
 public static function file():string{$env=getenv('ENGAGEMENT_DB');if($env)return $env;return dirname((string)\Alma\Config::get('db_path')).'/engagement.db';}
 public static function pdo(string $file):\PDO{
  if(!isset(self::$db[$file])){if(!is_dir(dirname($file)))mkdir(dirname($file),0700,true);
   $pdo=new \PDO('sqlite:'.$file,null,null,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION,\PDO::ATTR_DEFAULT_FETCH_MODE=>\PDO::FETCH_ASSOC]);
   $pdo->exec('PRAGMA journal_mode=WAL');$pdo->exec('PRAGMA busy_timeout=5000');$pdo->exec('PRAGMA foreign_keys=ON');@chmod($file,0600);self::$db[$file]=$pdo;}
  return self::$db[$file];
 }
 public static function store(string $id,callable $create):object{$f=self::file();return self::$stores[$f."\0".$id]??=(function()use($create,$f){$s=$create(self::pdo($f),'local');$s->migrate();return $s;})();}
}

/** Provider transport. The peer is a validated address and TLS still verifies the original host. */
final class TransportError extends \RuntimeException {
 public function __construct(string $message,public readonly bool $timeout=false,public readonly bool $destinationDenied=false){parent::__construct($message);}
}
final class Transport {
 public static ?\Closure $fake=null;
 private const MAX_BYTES=2097152;
 private const LOOPBACK=['127.0.0.1','::1'];
 public static function publicAddress(string $address):bool{
  $packed=@inet_pton($address);
  if($packed===false)return false;
  [$a,$b,$c,$d]=array_values(unpack('C*',$packed));
  if(strlen($packed)===4)return !(
   in_array($a,[0,10,127],true)||$a>=224||($a===100&&$b>=64&&$b<=127)||
   ($a===169&&$b===254)||($a===172&&$b>=16&&$b<=31)||
   ($a===192&&(($b===0&&in_array($c,[0,2],true))||($b===88&&$c===99)||$b===168))||
   ($a===198&&(in_array($b,[18,19],true)||($b===51&&$c===100)))||($a===203&&$b===0&&$c===113));
  return $a>=0x20&&$a<=0x3f&&!(
   ($a===0x20&&$b===1&&($c<2||($c===0x0d&&$d===0xb8)))||
   ($a===0x20&&$b===2)||($a===0x3f&&$b===0xff&&$c<16));
 }
 public static function selectAddress(array $addresses,bool $local=false):string{
  if(!$addresses)throw new TransportError('Provider name could not be resolved.');
  foreach($addresses as $address){
   if(!($local?in_array($address,self::LOOPBACK,true):self::publicAddress($address)))
    throw new TransportError('Provider destination resolves to a forbidden address.',destinationDenied:true);
  }
  return $addresses[0];
 }
 public static function destination(string $url,?array $allowedHosts=null,bool $allowLoopback=false):array{
  $parts=parse_url($url);
  $host=strtolower(trim((string)($parts['host']??''),'[]'));
  $scheme=strtolower((string)($parts['scheme']??''));
  $local=$allowLoopback&&($host==='localhost'||in_array($host,self::LOOPBACK,true));
  $validHost=filter_var($host,FILTER_VALIDATE_IP)!==false||preg_match('/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/D',$host)===1;
  if(!$parts||!$validHost||preg_match('/[^\x21-\x7e]|\\\\|#/',$url)||!preg_match('~^https?://~i',$url)||
    isset($parts['user'])||isset($parts['pass'])||($parts['port']??443)<1||
    ($scheme!=='https'&&!($local&&$scheme==='http'))||
    ($allowedHosts!==null&&!in_array($host,$allowedHosts,true)))
   throw new TransportError('Provider destination is not allowed.',destinationDenied:true);
  return [$parts,$host,$scheme,$local];
 }
 public static function fetch(string $url,array $init,int $timeoutMs=20000):array{
  [$parts,$host,$scheme,$local]=self::destination($url,$init['allowedHosts']??null,$init['allowLoopback']??false);
  if(self::$fake)return (self::$fake)($url,$init,$timeoutMs);
  if(!function_exists('curl_init'))throw new TransportError('cURL is not available on this host.');
  $started=hrtime(true);
  $literal=filter_var($host,FILTER_VALIDATE_IP)!==false;
  if($literal)$addresses=[$host];
  elseif($local&&$host==='localhost')$addresses=['127.0.0.1'];
  else{
   $answers=@dns_get_record($host,DNS_A|DNS_AAAA)?:[];
   $addresses=[];
   foreach($answers as $answer){
    if(isset($answer['ip']))$addresses[]=$answer['ip'];
    elseif(isset($answer['ipv6']))$addresses[]=$answer['ipv6'];
   }
  }
  $pin=self::selectAddress($addresses,$local);
  $remaining=$timeoutMs-(int)floor((hrtime(true)-$started)/1e6);
  if($remaining<=0)throw new TransportError('Provider request timed out.',true);
  $headers=[];
  foreach(($init['headers']??[]) as $name=>$value){
   if(!preg_match('/^[A-Za-z0-9-]+$/D',$name)||preg_match('/[\r\n]/',$value)||
     preg_match('/^(host|content-length|transfer-encoding|connection)$/iD',$name))throw new TransportError('Invalid provider header.');
   $headers[]=$name.': '.$value;
  }
  if(strlen($init['body']??'')>self::MAX_BYTES)throw new TransportError('Provider request is too large.');
  $body='';$tooLarge=false;
  $c=curl_init($url);
  try{
   if(!curl_setopt_array($c,[
    CURLOPT_CUSTOMREQUEST=>$init['method']??'GET',CURLOPT_HTTPHEADER=>$headers,
    CURLOPT_TIMEOUT_MS=>$remaining,CURLOPT_CONNECTTIMEOUT_MS=>min($remaining,10000),
    CURLOPT_FOLLOWLOCATION=>false,CURLOPT_PROXY=>'',CURLOPT_PROTOCOLS=>$scheme==='https'?CURLPROTO_HTTPS:CURLPROTO_HTTP,
    CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_SSLVERSION=>CURL_SSLVERSION_TLSv1_2,
    CURLOPT_WRITEFUNCTION=>function($handle,string $chunk)use(&$body,&$tooLarge):int{
     if(strlen($body)+strlen($chunk)>self::MAX_BYTES){$tooLarge=true;return 0;}
     $body.=$chunk;return strlen($chunk);
    },
   ]))throw new TransportError('Provider transport could not be configured.');
   if(!$literal){
    $port=$parts['port']??($scheme==='https'?443:80);
    $address=str_contains($pin,':')?'['.$pin.']':$pin;
    if(!curl_setopt($c,CURLOPT_RESOLVE,[$host.':'.$port.':'.$address]))throw new TransportError('Provider address could not be pinned.');
   }
   if(isset($init['body']))curl_setopt($c,CURLOPT_POSTFIELDS,$init['body']);
   $success=curl_exec($c);$errno=curl_errno($c);$status=(int)curl_getinfo($c,CURLINFO_RESPONSE_CODE);
   if($status>=300&&$status<400)return ['ok'=>false,'status'=>$status,'json'=>null];
   if($success===false)throw new TransportError($tooLarge?'Provider response is too large.':'Provider request failed.',$errno===CURLE_OPERATION_TIMEDOUT);
   return ['ok'=>$status>=200&&$status<300,'status'=>$status,'json'=>json_decode($body,true)];
  }finally{curl_close($c);}
 }
}
