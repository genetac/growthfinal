<?php
/** Drives a module pack's PHP twin through the real PHP kernel (Api::admin / Api::public) on in-memory SQLite with
 * injected identities, from the same JSON steps the Node parity helper runs. Input on stdin, results as JSON on stdout. */
declare(strict_types=1);
namespace Alma\Growth;
$root=dirname(__DIR__,2);
require $root.'/client-runtime-adapters/kernel/php/Kernel.php';require $root.'/client-runtime-adapters/kernel/php/Queue.php';require $root.'/client-runtime-adapters/kernel/php/Api.php';
foreach(['Budget','Time','Signatures','Workflow','Bridge'] as $k)if(is_file($root."/client-runtime-adapters/kernel/php/$k.php"))require_once $root."/client-runtime-adapters/kernel/php/$k.php";
$enc=JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION;
$in=json_decode((string)stream_get_contents(STDIN),false,512,JSON_THROW_ON_ERROR);
$arr=fn(mixed $v)=>json_decode(json_encode($v),true);
$contract=$arr($in->contract);$pack=(static function(array $contract,string $file){return require $file;})($contract,$root.'/client-runtime-adapters/modules/'.$in->module.'/php/Pack.php');
$db=new \PDO('sqlite::memory:');$stores=[];
$store=function(string $tenant)use(&$stores,$db,$pack){return $stores[$tenant]??=(function()use($db,$pack,$tenant){$s=($pack['store'])($db,$tenant);$s->migrate();return $s;})();};
$out=[];$calls=[];
/** Scripted provider responses shared with the Node run; every outbound call is recorded for comparison. */
if(isset($in->transport)){$script=$arr($in->transport);Transport::$fake=function(string $url,array $init)use(&$script,&$calls){
 $h=[];foreach(($init['headers']??[]) as $k=>$v)$h[strtolower((string)$k)]=(string)$v;ksort($h,SORT_STRING);$calls[]=['url'=>$url,'method'=>$init['method']??'GET','headers'=>$h?:new \stdClass,'body'=>$init['body']??null];
 $r=array_shift($script);if(!$r)throw new \RuntimeException('No scripted provider response left.');if(!empty($r['timeout']))throw new TransportError('The operation timed out.',true);if(!empty($r['fail']))throw new TransportError('Network failure.');
 return ['ok'=>$r['status']>=200&&$r['status']<300,'status'=>$r['status'],'json'=>$r['json']??null,'hasJson'=>array_key_exists('json',$r)];};}
$env=getenv();
if(isset($in->enabled)){$enabled=$arr($in->enabled);ScopedStore::$integrationCheck=fn(string $m)=>in_array($m,$enabled,true);}
/** "$N.path" strings refer to step N's response body; objects stay objects so {} survives the round trip. */
$resolve=function(mixed $v)use(&$out,&$resolve):mixed{
 if(is_array($v))return array_map($resolve,$v);
 if($v instanceof \stdClass){$o=new \stdClass;foreach(get_object_vars($v) as $k=>$x)$o->$k=$resolve($x);return $o;}
 if(is_string($v)&&preg_match('/^\$(\d+)\.(.+)$/',$v,$m)){$x=$out[(int)$m[1]]['body'];foreach(explode('.',$m[2]) as $k)$x=is_object($x)?($x->$k??null):(is_array($x)?($x[$k]??null):null);return $x;}
 return $v;
};
foreach($in->steps as $s){
 $as=$s->as??'owner';$now=$s->now;$tenant=$s->tenant??'local';$actor=$s->actor??($as==='owner'?'owner':'staff-1');
 $deps=['enabled'=>$as!=='disabled','can'=>fn()=>$as!=='anon','owner'=>fn()=>$as==='owner','actor'=>fn()=>$actor,'store'=>fn()=>$store($tenant),'clock'=>fn()=>$now];
 $post=property_exists($s,'body')||property_exists($s,'raw');
 $query=[];foreach(get_object_vars($resolve($s->query??new \stdClass)) as $k=>$v)$query[$k]=is_string($v)?$v:json_encode($v);
 $req=['method'=>$post?'POST':'GET','query'=>$query,'contentType'=>$s->contentType??'application/json','contentLength'=>null,
  'body'=>property_exists($s,'raw')?$s->raw:($post?json_encode($resolve($s->body),$enc):null),'sameOrigin'=>!($s->crossOrigin??false)];
 if(isset($s->webhook)){
  $h=[];foreach(get_object_vars($s->headers??new \stdClass) as $k=>$v)$h[strtolower($k)]=(string)$v;$q=$arr($s->query??new \stdClass)?:[];
  $url='https://client.test/api/'.$in->module.'/webhook'.($q?'?'.http_build_query($q):'');
  $raw=$s->raw??'';$wnow=(int)($s->nowMs??V::stamp($now));
  if(property_exists($s,'event')){$raw=json_encode($resolve($s->event),$enc);$h['content-type']??='application/json';}
  if(($s->sign->scheme??null)==='stripe'){$t=intdiv($wnow-(int)($s->sign->ageMs??0),1000);$h['stripe-signature']='t='.$t.',v1='.hash_hmac('sha256',$t.'.'.$raw,(string)$resolve($s->sign->secret));}
  if(($s->sign->scheme??null)==='hmac')$h[strtolower($s->sign->header)]='sha256='.hash_hmac('sha256',$raw,(string)$resolve($s->sign->secret));
  try{$r=$s->webhook==='GET'?($pack['webhookGet'])(['query'=>$q,'headers'=>$h,'url'=>$url],$env):($pack['webhook'])($store($tenant),['raw'=>$raw,'headers'=>$h,'url'=>$url,'query'=>$q],$env,$wnow);}catch(\Throwable $e){$r=Api::failure($e);}
  if(isset($r['text']))$r['body']=['text'=>$r['text']];$r['headers']=[];
 }elseif(isset($s->exec)){try{$db->exec($s->exec);$r=['status'=>200,'body'=>['ok'=>true],'headers'=>[]];}catch(\Throwable $e){$r=['status'=>500,'body'=>['error'=>preg_replace('/^SQLSTATE\[\w+\]: [^:]+: \d+ /','',$e->getMessage())],'headers'=>[]];}}
 elseif(isset($s->call)){ // a direct store call, for methods other packs or callbacks use
  try{$v=$store($tenant)->{$s->call}(...array_map(fn($a)=>$arr($resolve($a)),$s->args??[]));$r=['status'=>200,'body'=>$v,'headers'=>[]];}catch(\Throwable $e){$r=Api::failure($e);}
 }else $r=($s->public??false)?Api::public($contract,$pack,$req,$deps):Api::admin($contract,$pack,$req,$deps);
 $out[]=['status'=>$r['status'],'body'=>json_decode(json_encode($r['body'],$enc),false),'retryAfter'=>$r['headers']['Retry-After']??null];
}
foreach(($in->sql??[]) as $q){try{$out[]=['sql'=>$db->query($q)->fetchAll(\PDO::FETCH_ASSOC)];}catch(\Throwable $e){$out[]=['sqlError'=>$e->getMessage()];}}
if(isset($in->transport))$out[]=['transportCalls'=>$calls];
echo json_encode($out,$enc);
