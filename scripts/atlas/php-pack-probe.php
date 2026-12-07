<?php
declare(strict_types=1);
// Code Atlas probe: loads every PHP pack the way Route::load does (Pack.php with $contract in scope) and prints the
// handler names it registers, so scripts/build-module-atlas.mjs can compare them with contract.json. It opens no
// database, serves no request and needs no client configuration.
//   php -f scripts/atlas/php-pack-probe.php <modules dir> <contracts.json: {"<pack id>": contract}>
if($argc!==3){fwrite(STDERR,"Usage: php -f php-pack-probe.php <modules dir> <contracts.json>\n");exit(2);}
define('ALMA_APP_DIR',sys_get_temp_dir().'/growth-atlas-probe-unused');
require_once __DIR__.'/../../client-runtime-adapters/kernel/php/Route.php';
$modules=rtrim($argv[1],'/');
$contracts=json_decode((string)file_get_contents($argv[2]),true,512,JSON_THROW_ON_ERROR);
$out=[];
foreach($contracts as $id=>$contract){
 $file="$modules/$id/php/Pack.php";$row=['present'=>is_file($file)];
 if($row['present']){
  try{
   $pack=(static function(array $contract,string $file){return require $file;})($contract,$file);
   if(!is_array($pack))throw new RuntimeException('Pack.php did not return an array.');
   foreach(['queries','commands','publicQueries','publicCommands'] as $kind)$row[$kind]=array_keys(is_array($pack[$kind]??null)?$pack[$kind]:[]);
   $row['webhook']=isset($pack['webhook']);$row['webhookGet']=isset($pack['webhookGet']);$row['store']=is_callable($pack['store']??null);
  }catch(Throwable $e){$row['error']=get_class($e).': '.$e->getMessage();}
 }
 $out[$id]=$row;
}
echo json_encode($out,JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR),"\n";
