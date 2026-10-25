<?php
declare(strict_types=1);
namespace Alma;

/** Per-recipient delivery receipts with a fenced parent lease. No external
 * acceptance is inferred from a worker finishing or a request returning 200. */
final class Outbox {
 private static function iso():string{return Db::isoNow();}
 private static function decode(string $raw):array {
  $job=Json::obj(Json::decode($raw));
  if(str_starts_with((string)($job['kind']??''),'outcome-')){$job['sourceKind']=substr($job['kind'],8);$job['kind']='outcome';}
  if(!in_array($job['kind']??'',['created','paid','outcome'],true)||!is_string($job['orderId']??null)||$job['orderId']===''||strlen($job['orderId'])>200||!in_array($job['state']??'',['pending','waiting','running','complete','failed','uncertain'],true)||!is_int($job['attempts']??null)||$job['attempts']<0)throw new \RuntimeException('Malformed delivery job.');
  if($job['kind']==='outcome'&&!in_array($job['sourceKind']??'',['created','paid'],true))throw new \RuntimeException('Malformed outcome kind.');
  if(isset($job['effects'])){if(!Json::isObject($job['effects'])||count($job['effects'])>205)throw new \RuntimeException('Malformed delivery effects.');foreach($job['effects'] as $effect)if(!is_array($effect)||!in_array($effect['state']??'',['pending','running','delivered','skipped','waiting','failed','uncertain'],true)||!is_int($effect['attempts']??null)||$effect['attempts']<0)throw new \RuntimeException('Malformed recipient state.');}
  if(isset($job['effects']))$job['effects']=Json::obj($job['effects']);return $job;
 }
 private static function state(array $effects):string {
  $states=array_column($effects,'state');if(!array_diff($states,['delivered','skipped']))return 'complete';
  if(in_array('uncertain',$states,true))return 'uncertain';if(in_array('failed',$states,true))return 'failed';
  return array_intersect($states,['pending','running'])?'pending':'waiting';
 }
 private static function result(array $result):array {
  $error=(string)($result['error']??'');$state=$result['state']??(!empty($result['ok'])?'delivered':($error==='no-recipient'?'skipped':(in_array($error,['email-disabled','no-notify-email'],true)?'waiting':'uncertain')));
  return ['state'=>$state,'attempts'=>0,'error'=>$error,'receiptId'=>(string)($result['receiptId']??'')];
 }
 private static function save(string $key,string $expected,array &$job):string {
  if($job['state']==='running')$job['leaseUntil']=Db::iso(Db::now()+300000);$value=Json::encode($job);
  if(Db::exec('UPDATE Setting SET value=?,updatedAt=? WHERE key=? AND value=?',[$value,Db::now(),$key,$expected])!==1)throw new \RuntimeException('Delivery lease changed.');return $value;
 }
 public static function enqueue(string $kind,string $orderId):void {
  $job=['kind'=>$kind,'orderId'=>$orderId,'state'=>'pending','attempts'=>0];if(str_starts_with($kind,'outcome-')){$job['kind']='outcome';$job['sourceKind']=substr($kind,8);}
  Db::exec('INSERT OR IGNORE INTO Setting(key,value,updatedAt) VALUES(?,?,?)',['outbox:'.$kind.':'.$orderId,Json::encode($job),Db::now()]);
 }
 public static function drain(int $limit=5):array {
  $limit=min(25,max(1,$limit));$processed=0;
  $rows=Db::all("SELECT key,value FROM Setting s WHERE key LIKE 'outbox:%' AND CASE WHEN NOT json_valid(value) THEN 1 WHEN json_extract(value,'$.state')='running' THEN COALESCE(json_extract(value,'$.leaseUntil'),strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(value,'$.startedAt'),'+5 minutes'),'')<=? WHEN COALESCE(json_extract(value,'$.nextAttemptAt'),'')>? THEN 0 WHEN json_extract(value,'$.state') IN ('pending','waiting') THEN 1 WHEN json_extract(value,'$.state') IN ('uncertain','failed') THEN EXISTS(SELECT 1 FROM json_each(s.value,'$.effects') effect WHERE CASE WHEN effect.type='object' THEN json_extract(effect.value,'$.state') IN ('pending','waiting') ELSE 0 END) WHEN json_extract(value,'$.state')='complete' THEN json_type(value,'$.results')='object' AND json_type(value,'$.effects') IS NULL ELSE 0 END ORDER BY updatedAt LIMIT 100",[self::iso(),self::iso()]);
  foreach($rows as $row){
   try{$job=self::decode($row['value']);}catch(\Throwable){$quarantine='outbox-quarantine:'.Db::cuid();Db::tx(function()use($row,$quarantine){$value=Json::encode(['kind'=>'quarantined','state'=>'failed','error'=>'Malformed delivery job; review the retained quarantine record.','quarantineId'=>$quarantine,'rawHash'=>hash('sha256',$row['value'])]);if(Db::exec('UPDATE Setting SET value=?,updatedAt=? WHERE key=? AND value=?',[$value,Db::now(),$row['key'],$row['value']])===1)Settings::put($quarantine,Json::encode(['jobKey'=>$row['key'],'rawValue'=>$row['value'],'at'=>self::iso()]));});continue;}
   if(Db::ms($job['nextAttemptAt']??null)>Db::now())continue;
   if($job['state']==='running'){
    $expiry=Db::ms($job['leaseUntil']??null)??((Db::ms($job['startedAt']??null)??0)+300000);if($expiry>Db::now())continue;
    if(isset($job['effects']))foreach($job['effects'] as $name=>&$effect)if($effect['state']==='running')$effect['state']=$name==='outcome'?'pending':'uncertain';unset($effect);
    $job['state']=isset($job['effects'])?self::state($job['effects']):(($job['stage']??'')==='initializing'?'pending':'uncertain');$job['error']='Worker stopped during a send. Review unknown recipient delivery.';$job['leaseToken']='';try{self::save($row['key'],$row['value'],$job);}catch(\Throwable){}continue;
   }
   $stored=$row['value'];$job['state']='running';$job['stage']=isset($job['effects'])?'delivering':'initializing';$job['startedAt']=self::iso();$job['leaseToken']=bin2hex(random_bytes(16));$job['attempts']++;
   try{$stored=self::save($row['key'],$stored,$job);}catch(\Throwable){continue;}
   try{
    $order=Db::one('SELECT * FROM "Order" WHERE id=?',[$job['orderId']]);if(!$order)throw new \RuntimeException('Order unavailable.');
    if(!isset($job['effects'])){
     if($job['kind']==='paid'&&$order['paymentStatus']!=='paid')throw new \RuntimeException('Payment is no longer paid. Review this notification.');
     if($job['kind']==='outcome')$job['effects']=['outcome'=>['state'=>'pending','attempts'=>0]];
     else{
      $subs=Db::all("SELECT id FROM PushSubscription WHERE audience='owner' LIMIT 201");if(count($subs)>200)throw new \RuntimeException('Recipient limit exceeded.');
      $job['effects']=[];foreach($job['kind']==='paid'?['customer']:['customer','restaurant'] as $name)$job['effects'][$name]=isset($job['results'][$name])?self::result($job['results'][$name]):['state'=>'pending','attempts'=>0];
      if(isset($job['results']))$job['effects']['legacy-push']=['state'=>'uncertain','attempts'=>0,'error'=>'Legacy push receipt unavailable. Automatic replay is disabled.'];else foreach($subs as $sub)$job['effects']['push:'.$sub['id']]=['state'=>'pending','attempts'=>0,'subscriptionId'=>$sub['id']];
      if($job['kind']==='paid')Loyalty::awardFor($order['id']);
     }
     $job['stage']='delivering';$stored=self::save($row['key'],$stored,$job);
    }
    foreach(array_keys($job['effects']) as $name){
     $effect=$job['effects'][$name];if(in_array($effect['state'],['delivered','skipped','uncertain','failed'],true)||Db::ms($effect['nextAttemptAt']??null)>Db::now())continue;
     if($effect['attempts']>=5){$job['effects'][$name]['state']='failed';$job['effects'][$name]['error']='Delivery attempts exhausted. Review this recipient.';$stored=self::save($row['key'],$stored,$job);continue;}
     $job['effects'][$name]['state']='running';$job['effects'][$name]['attempts']++;$stored=self::save($row['key'],$stored,$job);$attempts=$job['effects'][$name]['attempts'];
     try{
      if($name==='outcome'){$outcome=GrowthOutcomes::send($order,$job['sourceKind']);$result=['ok'=>$outcome['state']==='complete','state'=>$outcome['state']==='complete'?'delivered':($outcome['state']==='waiting'?'waiting':($outcome['state']==='uncertain'?'uncertain':'pending')),'receiptId'=>$outcome['receiptId']??'','error'=>$outcome['detail']??''];}
      elseif($name==='customer')$result=empty($order['email'])?['ok'=>false,'state'=>'skipped','error'=>'No customer email supplied.']:Mail::orderEvent($order,$job['kind']==='paid'?'paid':'received');
      elseif($name==='restaurant')$result=Mail::notifyRestaurant($order);
      else $result=Push::toOwnerSubscription($effect['subscriptionId']??'',['title'=>'Order #'.$order['number'],'body'=>(string)$order['total'],'tag'=>'order-'.$order['id'],'url'=>'/admin','orderId'=>$order['id']]);
     }catch(\Throwable){$result=['ok'=>false,'state'=>$name==='outcome'?'pending':'uncertain','error'=>'Delivery acceptance is unknown. Review before replay.'];}
     $next=array_merge($effect,self::result($result));$next['attempts']=$next['state']==='waiting'?max(0,$attempts-1):$attempts;if($next['state']==='pending'&&$next['attempts']>=5)$next['state']='failed';
     if(in_array($next['state'],['pending','waiting'],true))$next['nextAttemptAt']=Db::iso(Db::now()+($next['state']==='waiting'?300000:min(3600000,30000*2**max(0,$next['attempts']-1))));else unset($next['nextAttemptAt']);
     $job['effects'][$name]=$next;$stored=self::save($row['key'],$stored,$job);
    }
    $job['state']=self::state($job['effects']);$job['leaseToken']='';unset($job['leaseUntil']);$due=[];foreach($job['effects'] as $effect)if(in_array($effect['state'],['pending','waiting'],true))$due[]=$effect['nextAttemptAt']??self::iso();sort($due);$job['nextAttemptAt']=$due[0]??null;if($job['state']==='complete'){$job['completedAt']=self::iso();unset($job['results']);}$stored=self::save($row['key'],$stored,$job);$processed++;
   }catch(\Throwable $error){$current=Db::one('SELECT value FROM Setting WHERE key=?',[$row['key']]);if(($current['value']??null)===$stored){$saved=self::decode($stored);if(isset($saved['effects']))foreach($saved['effects'] as $name=>&$effect)if($effect['state']==='running')$effect['state']=$name==='outcome'?'pending':'uncertain';unset($effect);$saved['state']=isset($saved['effects'])?self::state($saved['effects']):'failed';$saved['error']='Delivery processing was interrupted. Review saved recipient states.';$saved['leaseToken']='';$saved['nextAttemptAt']=Db::iso(Db::now()+30000);try{self::save($row['key'],$stored,$saved);}catch(\Throwable){}}}
   if($processed>=$limit)break;
  }
  return ['processed'=>$processed];
 }
 public static function resolve(string $key,string $action,string $note,string $effectId='',string $actor='authorized-staff'):void {
  if(!str_starts_with($key,'outbox:')||!in_array($action,['acknowledge','retry'],true)||mb_strlen(trim($note))<8)throw new \RuntimeException('Choose a recipient and add a provider review note.');
  $row=Db::one('SELECT value FROM Setting WHERE key=?',[$key]);if(!$row)throw new \RuntimeException('Delivery not found.');$job=self::decode($row['value']);
  if($job['state']==='running')throw new \RuntimeException('A delivery worker owns this job. Recover its lease first.');
  if($effectId==='initialization'&&!isset($job['effects'])&&($job['stage']??'')==='initializing'&&$job['state']==='failed'){
   $job['state']=$action==='retry'?'pending':'complete';$job['error']=$action==='retry'?'Operator authorized preparation retry.':'Operator acknowledged preparation failure; no delivery is asserted.';$job['nextAttemptAt']=self::iso();$review=['action'=>$action,'note'=>mb_substr(trim($note),0,500),'at'=>self::iso()];
   Db::tx(function()use($key,$row,$job,$effectId,$actor,$review){if(Db::exec('UPDATE Setting SET value=?,updatedAt=? WHERE key=? AND value=?',[Json::encode($job),Db::now(),$key,$row['value']])!==1)throw new \RuntimeException('Delivery changed.');Settings::put('outbox-review:'.Db::cuid(),Json::encode(['jobKey'=>$key,'effectId'=>$effectId,'actor'=>$actor]+$review));});return;
  }
  if($effectId==='legacy-unknown'&&!isset($job['effects'])&&in_array($job['state'],['failed','uncertain'],true)&&($job['stage']??'')!=='initializing'){if($action!=='acknowledge')throw new \RuntimeException('Legacy send receipts are unavailable. Whole-job replay is disabled.');$job['effects']=['legacy-unknown'=>['state'=>'uncertain','attempts'=>$job['attempts']]];}
  if(str_starts_with($effectId,'legacy-')&&$action==='retry')throw new \RuntimeException('Legacy send replay is disabled.');
  if(!isset($job['effects'][$effectId])||!in_array($job['effects'][$effectId]['state'],['uncertain','failed','waiting'],true))throw new \RuntimeException('Choose one recipient awaiting resolution. Whole-job replay is disabled.');
  $review=['action'=>$action,'note'=>mb_substr(trim($note),0,500),'at'=>self::iso()];$effect=&$job['effects'][$effectId];$effect['state']=$action==='retry'?'pending':'skipped';$effect['review']=$review;$effect['error']=$action==='retry'?'Operator authorized a recipient-specific retry.':'Operator acknowledged this effect; delivery is not asserted.';if($action==='retry')$effect['attempts']=0;unset($effect['nextAttemptAt']);unset($effect);$job['state']=self::state($job['effects']);$job['nextAttemptAt']=self::iso();$job['leaseToken']='';
  Db::tx(function()use($key,$row,$job,$effectId,$actor,$review){if(Db::exec('UPDATE Setting SET value=?,updatedAt=? WHERE key=? AND value=?',[Json::encode($job),Db::now(),$key,$row['value']])!==1)throw new \RuntimeException('Delivery changed. Refresh.');Settings::put('outbox-review:'.Db::cuid(),Json::encode(['jobKey'=>$key,'effectId'=>$effectId,'actor'=>$actor]+$review));});
 }
 public static function listing():array {
  $result=[];foreach(Db::all("SELECT key,value FROM Setting WHERE key LIKE 'outbox:%' ORDER BY updatedAt DESC LIMIT 100") as $row){try{$job=self::decode($row['value']);$effects=[];foreach($job['effects']??[] as $id=>$effect)$effects[]=['id'=>$id]+$effect+['canResolve'=>$job['state']!=='running'&&in_array($effect['state'],['waiting','failed','uncertain'],true),'canRetry'=>!str_starts_with((string)$id,'legacy-')];if(!isset($job['effects'])&&($job['stage']??'')==='initializing'&&$job['state']==='failed')$effects[]=['id'=>'initialization','state'=>'failed','attempts'=>0,'canResolve'=>true,'canRetry'=>true];if(!isset($job['effects'])&&($job['stage']??'')!=='initializing'&&in_array($job['state'],['failed','uncertain'],true))$effects[]=['id'=>'legacy-unknown','state'=>'uncertain','attempts'=>$job['attempts'],'canResolve'=>true,'canRetry'=>false];$result[]=['key'=>$row['key'],'kind'=>$job['kind'],'orderId'=>$job['orderId'],'state'=>$job['state'],'error'=>$job['error']??'','nextAttemptAt'=>$job['nextAttemptAt']??'','effects'=>$effects];}catch(\Throwable){$result[]=['key'=>$row['key'],'state'=>'failed','error'=>'Malformed delivery job is quarantined or awaiting isolation.','effects'=>[]];}}return $result;
 }
}
