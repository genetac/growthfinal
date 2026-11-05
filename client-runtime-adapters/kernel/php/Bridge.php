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
   $eventId=$r['event_id'];$attempts=(int)$r['attempts']+1;$status=null;$code='';
   try{
    $res=Transport::fetch(rtrim($s['url'],'/').'/v1/command',['method'=>'POST','headers'=>['content-type'=>'application/json','authorization'=>'Bearer '.$s['token']],
     'body'=>V::json(['business'=>$r['business_id'],'operation'=>'bridge.event','key'=>$eventId,'input'=>json_decode($r['envelope_json'],false)])],$opts['timeoutMs']??15000);
    $status=(int)$res['status'];$code=(string)($res['json']['error']['code']??'');
   }catch(TransportError){$status=null;}
   if($status!==null&&$status>=200&&$status<300){$settle($eventId,'acknowledged',$attempts,null);$ack++;continue;}
   $transient=$status===null||$status>=500||in_array($status,[401,403,429],true);
   $error=$status===null?'network_or_timeout':(in_array($status,[401,403],true)?'credential_rejected':($code!==''?$code:'http_'.$status));
   if($transient&&$attempts<self::MAX_ATTEMPTS){$settle($eventId,'retry',$attempts,$error);$retry++;}else{$settle($eventId,'dead',$attempts,$error);$dead++;}
  }
  return $report(count($claimed),$ack,$retry,$dead);
 }
 /** Operator action: puts a dead or waiting event back in the queue now. */
 public static function requeue(\PDO $db,string $eventId,string $by,string $now,string $tenant='local'):array{
  $db->exec(Ue::OUTBOX);$s=$db->prepare("UPDATE growth_ue_outbox SET status='pending',next_attempt_at=?,last_error=? WHERE tenant_id=? AND event_id=? AND status IN ('dead','retry')");
  $s->execute([V::iso($now),'requeued by '.mb_substr($by,0,120),$tenant,$eventId]);return ['requeued'=>$s->rowCount()===1];
 }
}
