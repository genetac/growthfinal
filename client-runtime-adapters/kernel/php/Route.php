<?php
declare(strict_types=1);
namespace Alma\Growth;

require_once __DIR__.'/Kernel.php';require_once __DIR__.'/Queue.php';require_once __DIR__.'/Api.php';
foreach(['Budget','Time','Signatures','Workflow','Bridge'] as $k)if(is_file(__DIR__."/$k.php"))require_once __DIR__."/$k.php";

/** Production routes: /api/admin/<id> and /api/<id> for every installed pack (almachaab-app/growth-modules/<id>/). */
final class Route {
 public static function load(string $id):array{
  if(preg_match('/^[a-z][a-z0-9-]{0,63}$/',$id)!==1)throw new \Alma\HttpError(404,'Not found.');
  $dir=ALMA_APP_DIR.'/growth-modules/'.$id;if(!is_file($dir.'/contract.json')||!is_file($dir.'/Pack.php'))throw new \Alma\HttpError(404,'Not found.');
  $contract=json_decode((string)file_get_contents($dir.'/contract.json'),true,512,JSON_THROW_ON_ERROR);$pack=(static function(array $contract,string $file){return require $file;})($contract,$dir.'/Pack.php');
  return [$contract,$pack];
 }
 private static function request():array{
  $origin=\Alma\Http::header('Origin');$site=rtrim(\Alma\Config::siteUrl(),'/');
  $method=\Alma\Http::method();
  return ['method'=>$method==='HEAD'?'GET':$method,'query'=>$_GET,'contentType'=>$_SERVER['CONTENT_TYPE']??'','contentLength'=>$_SERVER['CONTENT_LENGTH']??null,
   'body'=>$method==='POST'?(string)file_get_contents('php://input',false,null,0,262145):null,'sameOrigin'=>$origin!==''&&$origin===$site];
 }
 private static function send(array $r):never{\Alma\Http::send($r['status'],$r['body'],$r['headers']);}
 private static function deps(string $id,array $pack):array{
  return ['enabled'=>\Alma\GrowthModules::enabled($id),'can'=>fn(string $p)=>\Alma\Auth::can($p),'owner'=>fn()=>\Alma\Auth::isOwner(),'actor'=>fn()=>\Alma\Auth::actor(),
   'store'=>fn()=>Runtime::store($id,$pack['store']),'clock'=>fn()=>V::isoMs((int)floor(microtime(true)*1000))];
 }
 public static function admin(string $id):never{[$c,$p]=self::load($id);self::send(Api::admin($c,$p,self::request(),self::deps($id,$p)));}
 public static function public(string $id):never{[$c,$p]=self::load($id);self::send(Api::public($c,$p,self::request(),self::deps($id,$p)));}
}

/** Provider callbacks: the exact raw body and lower-case headers go to the pack's webhook handler before anything is parsed. */
final class Webhook {
 public static function handle(string $id,string $method):never{
  [$c,$p]=Route::load($id);$key=$method==='GET'?'webhookGet':'webhook';
  if(!\Alma\GrowthModules::enabled($id)||!isset($p[$key]))\Alma\Http::send(404,['error'=>'Not found.'],['Cache-Control'=>'no-store']);
  $headers=[];foreach((function_exists('getallheaders')?getallheaders():[]) as $k=>$v)$headers[strtolower((string)$k)]=(string)$v;
  if(!$headers)foreach($_SERVER as $k=>$v)if(str_starts_with($k,'HTTP_'))$headers[strtolower(str_replace('_','-',substr($k,5)))]=(string)$v;
  $scheme=(!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off')?'https':'http';$url=$scheme.'://'.($_SERVER['HTTP_HOST']??'localhost').($_SERVER['REQUEST_URI']??'/');
  $raw=$method==='GET'?'':(string)file_get_contents('php://input',false,null,0,262145);$query=V::parseForm((string)($_SERVER['QUERY_STRING']??''));
  $store=Runtime::store($id,$p['store']);$r=$method==='GET'?($p[$key])(['query'=>$query,'headers'=>$headers,'url'=>$url],getenv()):($p[$key])($store,['raw'=>$raw,'headers'=>$headers,'url'=>$url,'query'=>$query],getenv(),(int)floor(microtime(true)*1000));
  if(isset($r['text'])){http_response_code($r['status']);header('Content-Type: '.($r['contentType']??'text/plain; charset=utf-8'));header('Cache-Control: no-store');echo $r['text'];exit;}
  \Alma\Http::send($r['status'],$r['body'],['Cache-Control'=>'no-store']);
 }
}
