<?php
/** Evaluates PHP kernel functions over JSON cases from stdin ({calls:[[ "Class::method", [args] ], ...]}) so kernel helpers
 * can be compared with their Node twins case by case. Each result is {value} or {error:code}. */
declare(strict_types=1);
namespace Alma\Growth;
$root=dirname(__DIR__,2);
foreach(['Kernel','Queue','Api','Budget','Time','Signatures','Workflow','Bridge'] as $k)require_once $root."/client-runtime-adapters/kernel/php/$k.php";
$in=json_decode((string)stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);$out=[];
foreach($in['calls'] as [$fn,$args]){
 [$class,$method]=explode('::',$fn);
 try{$out[]=['value'=>call_user_func_array([__NAMESPACE__.'\\'.$class,$method],$args)];}catch(ModuleError $e){$out[]=['error'=>$e->codeName];}catch(\Throwable $e){$out[]=['crash'=>get_class($e).': '.$e->getMessage()];}
}
echo json_encode($out,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_PRESERVE_ZERO_FRACTION);
