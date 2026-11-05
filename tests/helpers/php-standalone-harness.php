<?php
/** Runs a script of HTTP-shaped requests through a standalone slice's PHP twin (client-runtime-adapters/standalone/php)
 * on an in-memory database, with injected sign-in and clock, and prints each response. Input on stdin:
 * {module, steps:[{route, as:'owner'|'staff'|'anon', query?, body?|raw?, contentType?, crossOrigin?, disabled?, now}], sql:[...]}
 * A string "$N.path" in query or body is taken from step N's response body, as in standalone-parity.mjs. */
declare(strict_types=1);
namespace Alma\Growth;
$root=dirname(__DIR__,2);
foreach(['Kernel','Queue','Api','Budget','Time','Signatures','Workflow','Bridge'] as $k)require_once $root."/client-runtime-adapters/kernel/php/$k.php";
$in=json_decode((string)stream_get_contents(STDIN),false,512,JSON_THROW_ON_ERROR);
$module=$in->module;
require_once $root.'/client-runtime-adapters/standalone/php/'.ucfirst($module).'.php';
$db=new \PDO('sqlite::memory:');$db->setAttribute(\PDO::ATTR_ERRMODE,\PDO::ERRMODE_EXCEPTION);
$classes=['intake'=>['Alma\\Growth\\IntakeStore','Alma\\Growth\\IntakeHttp'],'appointments'=>['Alma\\Growth\\AppointmentsStore','Alma\\Growth\\AppointmentsHttp']];
[$storeClass,$http]=$classes[$module];
$store=null;$out=[];
$resolve=function(mixed $v)use(&$out,&$resolve):mixed{
 if(is_array($v))return array_map($resolve,$v);
 if($v instanceof \stdClass){$o=new \stdClass;foreach(get_object_vars($v) as $k=>$x)$o->$k=$resolve($x);return $o;}
 if(is_string($v)&&preg_match('/^\$(\d+)\.(.+)$/',$v,$m)){$cur=$out[(int)$m[1]]['body']??null;foreach(explode('.',$m[2]) as $p)$cur=is_array($cur)?($cur[is_numeric($p)?(int)$p:$p]??null):null;return $cur;}
 return $v;
};
foreach($in->steps as $s){
 $as=$s->as??'owner';$now=$s->now;
 $deps=['enabled'=>!($s->disabled??false),'can'=>fn($p)=>$as!=='anon','owner'=>fn()=>$as==='owner','actor'=>fn()=>$as==='owner'?'owner':'staff',
  'store'=>function()use(&$store,$db,$storeClass){if(!$store){$store=new $storeClass($db,'local');$store->migrate();}return $store;},'clock'=>fn()=>$now];
 $raw=isset($s->raw)?$s->raw:(property_exists($s,'body')?json_encode($resolve($s->body),JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION):null);
 $query=[];foreach(get_object_vars($resolve($s->query??new \stdClass)) as $k=>$v)$query[$k]=(string)$v;
 $req=['method'=>$raw===null?'GET':'POST','query'=>$query,'contentType'=>$raw===null?'':($s->contentType??'application/json'),'contentLength'=>$raw===null?null:(string)strlen($raw),'body'=>$raw,'sameOrigin'=>!($s->crossOrigin??false)];
 $r=($http.'::'.$s->route)($req,$deps);
 $out[]=['status'=>$r['status'],'body'=>json_decode(json_encode($r['body']),true),'retryAfter'=>$r['headers']['Retry-After']??null];
}
foreach($in->sql??[] as $q)$out[]=['sql'=>$db->query($q)->fetchAll(\PDO::FETCH_ASSOC)];
echo json_encode($out,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION);
