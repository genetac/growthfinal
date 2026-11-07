<?php
/** Runs the PHP UE bridge delivery (kernel/php/Bridge.php) over an in-memory outbox with scripted UE responses, so its retry,
 * dead-letter and lease rules can be compared with the Node twin. Input on stdin: {env, rows:[{id,envelope,attempts,status}],
 * responses?:[{status,code}|{fail:true}], runs:[{now}], health?:{now}}. Without scripted responses it uses the real transport. */
declare(strict_types=1);
namespace Alma\Growth;
$root=dirname(__DIR__,2);
foreach(['Kernel','Queue','Api','Budget','Time','Signatures','Workflow','Bridge'] as $k)require_once $root."/client-runtime-adapters/kernel/php/$k.php";
$in=json_decode((string)stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR);
foreach(['GROWTH_UE_MODE','GROWTH_UE_URL','GROWTH_UE_TOKEN','GROWTH_UE_BUSINESS','GROWTH_UE_INSTALLATION'] as $k){$v=$in['env'][$k]??null;putenv($v===null?$k:"$k=$v");}
$db=new \PDO('sqlite::memory:',null,null,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION]);$db->exec(Ue::OUTBOX);
$ins=$db->prepare("INSERT INTO growth_ue_outbox(tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at) VALUES('local',?,?,1,'alpha','gf',?,?,?,?,?)");
foreach($in['rows'] as $i=>$r)$ins->execute([$r['id'],'care.finding.opened',json_encode($r['envelope']),$r['status']??'pending',$r['attempts']??0,'2027-01-01T00:00:00.000Z','2027-01-01T00:00:0'.$i.'.000Z']);
$script=$in['responses']??null;$calls=[];
if($script!==null)Transport::$fake=function(string $url,array $init)use(&$script,&$calls){$calls[]=['url'=>$url,'auth'=>$init['headers']['authorization']??null,'body'=>json_decode($init['body'],true)];$r=array_shift($script);
 if(!empty($r['fail']))throw new TransportError('Network failure.');return ['ok'=>$r['status']>=200&&$r['status']<300,'status'=>$r['status'],'json'=>isset($r['code'])?['error'=>['code'=>$r['code']]]:['ok'=>true]];};
$reports=[];foreach($in['runs'] as $run)$reports[]=UeBridge::deliver($db,['now'=>fn()=>$run['now']]);
$rows=$db->query('SELECT event_id,status,attempts,next_attempt_at,last_error FROM growth_ue_outbox ORDER BY created_at')->fetchAll(\PDO::FETCH_ASSOC);
$out=['reports'=>$reports,'rows'=>$rows,'calls'=>$calls];
if(isset($in['health']))$out['health']=UeBridge::reportHealth($db,['scheduled'=>['results'=>[]],'delivery'=>$reports[0]??[]],['now'=>fn()=>$in['health']['now']]);
echo json_encode($out,JSON_UNESCAPED_SLASHES);
