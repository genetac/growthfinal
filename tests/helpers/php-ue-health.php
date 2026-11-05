<?php
/** Runs the PHP UE health report (kernel/php/Bridge.php) against a SQLite file with a scripted UE response, so its snapshot
 * can be compared with the Node twin. Input on stdin: {env, db, scheduled, delivery, now, response:{status,code}|{fail:true}}.
 * Output: the result and the request the engine would have received. */
declare(strict_types=1);
namespace Alma\Growth;
$root=dirname(__DIR__,2);
foreach(['Kernel','Queue','Api','Budget','Time','Signatures','Workflow','Bridge'] as $k)require_once $root."/client-runtime-adapters/kernel/php/$k.php";
$in=json_decode((string)stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);
foreach(['GROWTH_UE_MODE','GROWTH_UE_URL','GROWTH_UE_TOKEN','GROWTH_UE_BUSINESS','GROWTH_UE_INSTALLATION'] as $k){$v=$in['env'][$k]??null;putenv($v===null?$k:"$k=$v");}
$db=new \PDO('sqlite:'.$in['db'],null,null,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION]);
$calls=[];$response=$in['response']??['status'=>200];
Transport::$fake=function(string $url,array $init)use(&$calls,$response){$calls[]=['url'=>$url,'auth'=>$init['headers']['authorization']??null,'body'=>json_decode($init['body'],true)];
 if(!empty($response['fail']))throw new TransportError('Network failure.');return ['ok'=>$response['status']<300,'status'=>$response['status'],'json'=>isset($response['code'])?['error'=>['code'=>$response['code']]]:['ok'=>true]];};
$result=UeBridge::reportHealth($db,['scheduled'=>$in['scheduled'],'delivery'=>$in['delivery']],['now'=>fn()=>$in['now']]);
echo json_encode(['result'=>$result,'calls'=>$calls],JSON_UNESCAPED_SLASHES);
