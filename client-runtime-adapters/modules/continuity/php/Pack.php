<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Continuity;
use Alma\Growth\{V,RecordWorkflowStore};

/** Continuity (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 /** C15, as recovery() in ../store.ts. */
 public static function recovery(array $i):array{
  $a=V::stamp($i['outageAt']);$b=V::stamp($i['lastGoodAt']);$c=V::stamp($i['recoveredAt']);
  if($b>$a||$c<$a)V::bad('invalid_input','Use last good data ≤ outage ≤ recovered.');
  return ['dataGapMilliseconds'=>$a-$b,'recoveryMilliseconds'=>$c-$a];
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='schedule-drill')return ['plannedAt'=>V::iso($i['plannedAt']??null)];
  if($action==='plan-retest')return ['plannedAt'=>V::iso($i['plannedAt']??null),'reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  if($action==='record-drill')return ['outageAt'=>V::iso($i['outageAt']??null),'recoveredAt'=>V::iso($i['recoveredAt']??null),'lastGoodAt'=>V::iso($i['lastGoodAt']??null)];
  return $i;
 }
 protected function onAction(array &$c):?string{
  if($c['action']==='schedule-drill'||$c['action']==='plan-retest'){
   if(V::stamp($c['input']['plannedAt'])<=V::stamp($c['now']))V::bad('invalid_input','Plan the drill in the future.');
   if($c['action']==='plan-retest'){$prior=$c['facts']['priorDrills']??[];if(count($prior)>=100)V::bad('invalid_state','The drill history is full.');
    $prior[]=($c['facts']['drill']??[])+['targetsMet'=>$c['facts']['targetsMet']??null,'retestReason'=>$c['input']['reason']];$c['facts']['priorDrills']=$prior;unset($c['facts']['drill'],$c['facts']['targetsMet']);}
   $c['facts']['plannedAt']=$c['input']['plannedAt'];
  }
  if($c['action']==='record-drill'){
   if(V::stamp($c['input']['recoveredAt'])>V::stamp($c['now']))V::bad('invalid_input','The recovery time cannot be in the future.');
   if(V::stamp($c['input']['outageAt'])<V::stamp($c['facts']['plannedAt']))V::bad('invalid_input','The drill cannot start before its planned time.');
   $ok=false;foreach($c['evidence'] as $e)if($e['kind']==='recovery-test'&&V::stamp($e['observedAt'])>=V::stamp($c['input']['recoveredAt']))$ok=true;
   if(!$ok)V::bad('invalid_evidence','The recovery test must be observed after the recovery.');
   $r=self::recovery($c['input']);
   $c['facts']['drill']=$c['input']+$r;$c['facts']['targetsMet']=$r['recoveryMilliseconds']<=(int)$c['config']['targetRtoMinutes']*60000&&$r['dataGapMilliseconds']<=(int)$c['config']['targetRpoMinutes']*60000;
  }
  if($c['action']==='approve'&&($c['facts']['targetsMet']??null)!==true)V::bad('invalid_state','The drill did not meet the recovery targets; plan a retest.');
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  $out=[['rule'=>'review_due','result'=>strcmp(substr($now,0,10),(string)$d['reviewDate'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['reviewDate'=>$d['reviewDate']]]];
  $out[]=$view['state']==='scheduled'?['rule'=>'drill_overdue','result'=>V::stamp($now)>V::stamp($view['facts']['plannedAt'])+86400000?'fail':'pass','reason'=>'drill_schedule','detail'=>['plannedAt'=>$view['facts']['plannedAt']]]:['rule'=>'drill_overdue','result'=>'pass','reason'=>'no_drill_pending'];
  return $out;
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
