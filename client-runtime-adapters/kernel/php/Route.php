<?php
declare(strict_types=1);
namespace Alma\Growth;

require_once __DIR__.'/Kernel.php';require_once __DIR__.'/Queue.php';require_once __DIR__.'/Api.php';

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
