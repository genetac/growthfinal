<?php
declare(strict_types=1);
namespace Alma\Growth;

/** UE bridge delivery for the PHP client (twin of ../node/bridge.ts; contracts/ue-bridge-v1.json). Sends queued outbox events
 * to the Universal Engine as idempotent bridge.event commands with the installation token from the server environment. */
final class UeBridge {
 private const MAX_ATTEMPTS=20;private const LEASE_MS=120000;
 private static function backoff(int $attempts):int{return min(2**max($attempts-1,0),360)*60000;}
 public static function status(\PDO $db,string $tenant='local'):array{
  $db->exec(Ue::OUTBOX);$out=['pending'=>0,'leased'=>0,'acknowledged'=>0,'retry'=>0,'dead'=>0];
  $s=$db->prepare('SELECT status,count(*) n FROM growth_ue_outbox WHERE tenant_id=? GROUP BY status');$s->execute([$tenant]);foreach($s->fetchAll(\PDO::FETCH_ASSOC) as $r)$out[$r['status']]=(int)$r['n'];
  $o=$db->prepare("SELECT min(created_at) t FROM growth_ue_outbox WHERE tenant_id=? AND status IN ('pending','leased','retry')");$o->execute([$tenant]);$t=$o->fetch(\PDO::FETCH_ASSOC)['t']??null;
  return ['outbox'=>$out,'oldestPendingAt'=>$t?:null];
 }
 /** Claims due events under a lease, sends them, and records each outcome only while the lease is still ours. */
 public static function deliver(\PDO $db,array $opts=[]):array{
  $tenant=$opts['tenant']??'local';$s=Ue::settings();$now=$opts['now']??fn()=>V::isoMs((int)floor(microtime(true)*1000));
  $report=fn(int $a=0,int $ack=0,int $retry=0,int $dead=0)=>['mode'=>$s['mode'],'problem'=>$s['problem']??null,'attempted'=>$a,'acknowledged'=>$ack,'retry'=>$retry,'dead'=>$dead]+self::status($db,$tenant);
  if($s['mode']!=='CONNECTED'||isset($s['problem']))return $report();
  $owner=V::newId();$start=V::stamp($now());
  $db->exec('BEGIN IMMEDIATE');
  try{
   $q=$db->prepare("SELECT event_id,envelope_json,business_id,attempts FROM growth_ue_outbox WHERE tenant_id=? AND ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='leased' AND lease_expires_at<?)) ORDER BY created_at,rowid LIMIT ?");
   $q->execute([$tenant,V::isoMs($start),V::isoMs($start),$opts['limit']??50]);$claimed=$q->fetchAll(\PDO::FETCH_ASSOC);
   $u=$db->prepare("UPDATE growth_ue_outbox SET status='leased',lease_owner=?,lease_expires_at=? WHERE tenant_id=? AND event_id=?");
   foreach($claimed as $r)$u->execute([$owner,V::isoMs($start+self::LEASE_MS),$tenant,$r['event_id']]);
   $db->exec('COMMIT');
  }catch(\Throwable $e){$db->exec('ROLLBACK');throw $e;}
  $ack=0;$retry=0;$dead=0;
  $settle=function(string $eventId,string $status,int $attempts,?string $error)use($db,$now,$tenant,$owner){
   $t=V::stamp($now());
   $db->prepare('UPDATE growth_ue_outbox SET status=?,attempts=?,next_attempt_at=?,last_error=?,delivered_at=?,lease_owner=NULL,lease_expires_at=NULL WHERE tenant_id=? AND event_id=? AND lease_owner=?')
    ->execute([$status,$attempts,V::isoMs($t+($status==='retry'?self::backoff($attempts):0)),$error,$status==='acknowledged'?V::isoMs($t):null,$tenant,$eventId,$owner]);
  };
  foreach($claimed as $r){
   $eventId=$r['event_id'];$attempts=(int)$r['attempts']+1;$status=null;$code='';$denied=false;
   try{
    $res=Transport::fetch(rtrim($s['url'],'/').'/v1/command',['method'=>'POST','allowLoopback'=>true,'headers'=>['content-type'=>'application/json','authorization'=>'Bearer '.$s['token']],
     'body'=>V::json(['business'=>$r['business_id'],'operation'=>'bridge.event','key'=>$eventId,'input'=>json_decode($r['envelope_json'],false)])],$opts['timeoutMs']??15000);
    $status=(int)$res['status'];if($status<300||$status>=400)$code=(string)($res['json']['error']['code']??'');
   }catch(TransportError $error){$denied=$error->destinationDenied;$status=null;}
   if($status!==null&&$status>=200&&$status<300){$settle($eventId,'acknowledged',$attempts,null);$ack++;continue;}
   $transient=!$denied&&($status===null||$status>=500||in_array($status,[401,403,429],true));
   $error=$denied?'destination_denied':($status===null?'network_or_timeout':(in_array($status,[401,403],true)?'credential_rejected':($code!==''?$code:'http_'.$status)));
   if($transient&&$attempts<self::MAX_ATTEMPTS){$settle($eventId,'retry',$attempts,$error);$retry++;}else{$settle($eventId,'dead',$attempts,$error);$dead++;}
  }
  return $report(count($claimed),$ack,$retry,$dead);
 }
 /** Operator action: puts a dead or waiting event back in the queue now. */
 public static function requeue(\PDO $db,string $eventId,string $by,string $now,string $tenant='local'):array{
  $db->exec(Ue::OUTBOX);$s=$db->prepare("UPDATE growth_ue_outbox SET status='pending',next_attempt_at=?,last_error=? WHERE tenant_id=? AND event_id=? AND status IN ('dead','retry')");
  $s->execute([V::iso($now),'requeued by '.mb_substr($by,0,120),$tenant,$eventId]);return ['requeued'=>$s->rowCount()===1];
 }
 /** Health snapshot for UE (twin of ueHealthPayload in ../node/bridge.ts): counts and times only. */
 public static function healthPayload(\PDO $db,array $input,string $now,string $tenant='local'):array{
  $st=self::status($db,$tenant);$r=$input['scheduled']['results']??[];
  $has=function(string $t)use($db):bool{$q=$db->prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");$q->execute([$t]);return (bool)$q->fetchColumn();};
  $care=['t'=>null,'m'=>0];if($has('growth_care_checks')){$q=$db->prepare('SELECT max(at) t,count(DISTINCT module) m FROM growth_care_checks WHERE tenant_id=?');$q->execute([$tenant]);$care=$q->fetch(\PDO::FETCH_ASSOC);}
  $open=0;if($has('growth_care_findings')){$q=$db->prepare("SELECT count(*) FROM growth_care_findings WHERE tenant_id=? AND state='open'");$q->execute([$tenant]);$open=(int)$q->fetchColumn();}
  $d=$input['delivery']??null;
  return ['reportedAt'=>V::iso($now),'scheduled'=>['jobs'=>count($r),'failed'=>count(array_filter($r,fn($x)=>array_key_exists('error',$x))),'skipped'=>count(array_filter($r,fn($x)=>array_key_exists('skipped',$x)))],
   'outbox'=>['pending'=>$st['outbox']['pending']??0,'leased'=>$st['outbox']['leased']??0,'retry'=>$st['outbox']['retry']??0,'dead'=>$st['outbox']['dead']??0],'oldestPendingAt'=>$st['oldestPendingAt']?V::iso($st['oldestPendingAt']):null,
   'deliveryFailed'=>!is_array($d)||array_key_exists('error',$d),'care'=>['lastCheckAt'=>!empty($care['t'])?V::iso((string)$care['t']):null,'modules'=>(int)($care['m']??0),'openFindings'=>$open]];
 }
 /** Sends the snapshot directly (not queued: only the latest matters; the engine marks a missing report STALE). */
 public static function reportHealth(\PDO $db,array $input,array $opts=[]):array{
  $s=Ue::settings();
  if($s['mode']!=='CONNECTED')return ['sent'=>false,'skipped'=>'LOCAL mode'];
  if(isset($s['problem']))return ['sent'=>false,'skipped'=>'configuration problem'];
  $now=($opts['now']??fn()=>V::isoMs((int)floor(microtime(true)*1000)))();$eventId=V::newId();
  $envelope=['eventId'=>$eventId,'eventType'=>'installation.health_reported','schemaVersion'=>1,'businessId'=>$s['business'],'installationId'=>$s['installation'],'source'=>['application'=>'growthfinal','moduleId'=>'kernel','runtime'=>'php'],
   'entity'=>['type'=>'installation','id'=>$s['installation']],'occurredAt'=>V::iso($now),'correlationId'=>$eventId,'classification'=>'internal','payload'=>self::healthPayload($db,$input,$now,$opts['tenant']??'local')];
  try{
   $res=Transport::fetch(rtrim($s['url'],'/').'/v1/command',['method'=>'POST','allowLoopback'=>true,'headers'=>['content-type'=>'application/json','authorization'=>'Bearer '.$s['token']],
    'body'=>V::json(['business'=>$s['business'],'operation'=>'bridge.event','key'=>$eventId,'input'=>$envelope])],$opts['timeoutMs']??15000);
  }catch(TransportError $error){return ['sent'=>false,'status'=>null,'error'=>$error->destinationDenied?'destination_denied':'network_or_timeout'];}
  $status=(int)$res['status'];
  if($status>=200&&$status<300)return ['sent'=>true,'status'=>$status,'eventId'=>$eventId];
  $code=$status>=300&&$status<400?'':(string)($res['json']['error']['code']??'');
  return ['sent'=>false,'status'=>$status,'error'=>in_array($status,[401,403],true)?'credential_rejected':($code!==''?$code:'http_'.$status)];
 }
}
