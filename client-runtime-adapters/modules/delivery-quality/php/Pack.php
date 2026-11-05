<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\DeliveryQuality;
use Alma\Growth\{V,Workflow,RecordWorkflowStore};

/** Delivery quality (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private function job(string $id):?array{
  if(!$this->integration('field-service','growth_field_jobs_v1'))V::bad('invalid_record','The field service module is not enabled; choose a manual job.');
  return $this->get('SELECT state FROM growth_field_jobs_v1 WHERE tenant_id=? AND job_id=?',$this->tenant,$id);
 }
 protected function checkRecord(array $d,array $c,string $now):void{
  if($d['sourceSystem']==='manual'){if(array_key_exists('sourceJobId',$d))V::bad('invalid_record','A manual check has no field-service job.');return;}
  $j=$this->job(Workflow::refId($d['sourceJobId']??null,'The field-service job'));if(!$j)V::bad('invalid_record','There is no field-service job with this ID.');
  if(!in_array($j['state'],['requested','scheduled'],true))V::bad('invalid_record','Only a job that has not started can get a quality check.');
 }
 protected function initialFacts(array $d,array $c,string $now):array{return ['verified'=>new \stdClass];}
 protected function validateInput(string $action,array $i):array{
  if($action==='assign')return ['assigneeId'=>V::text($i['assigneeId']??null,120,'invalid_input','The assignee')];
  if($action==='verify-checkpoint')return ['checkpointId'=>V::text($i['checkpointId']??null,120,'invalid_input','The checkpoint')];
  if($action==='reopen')return ['reworkId'=>V::text($i['reworkId']??null,120,'invalid_input','The rework reference'),'reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $f=&$c['facts'];$cps=$c['config']['checkpoints'];$f['verified']=(array)($f['verified']??[]);
  if($c['action']==='assign')$f['assigneeId']=$c['input']['assigneeId'];
  if($c['action']==='verify-checkpoint'){
   $id=$c['input']['checkpointId'];if(!in_array($id,array_column($cps,'checkpointId'),true))V::bad('invalid_input','This checkpoint is not part of the check.');
   if(array_key_exists($id,$f['verified']))V::bad('conflict','This checkpoint is already verified.');
   $f['verified'][$id]=['actor'=>$c['actor'],'at'=>$c['now'],'evidenceIds'=>array_column($c['evidence'],'id')];
  }
  if($c['action']==='finish')foreach($cps as $x)if(!array_key_exists($x['checkpointId'],$f['verified']))V::bad('invalid_state','Verify every checkpoint first.');
  if($c['action']==='reopen'){
   $runs=(array)($f['rework']??[]);$id=$c['input']['reworkId'];if(array_key_exists($id,$runs))V::bad('conflict','This rework is already recorded.');
   if(count($runs)>=100)V::bad('invalid_state','The check holds at most 100 reworks.');
   $runs[$id]=['reason'=>$c['input']['reason'],'openedAt'=>$c['now'],'previousCheckpoints'=>(object)$f['verified'],'openedBy'=>$c['actor']];$f['rework']=(object)$runs;$f['verified']=[];
  }
  $f['verified']=(object)$f['verified'];
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  $out=[['rule'=>'target_date','result'=>$view['state']!=='complete'&&strcmp(substr($now,0,10),(string)$d['targetDate'])>0?'fail':'pass','reason'=>'quality_target_date','detail'=>['targetDate'=>$d['targetDate']]]];
  if($d['sourceSystem']==='field-service'&&$view['state']!=='complete'&&$this->integration('field-service','growth_field_jobs_v1')){
   $j=$this->get('SELECT state FROM growth_field_jobs_v1 WHERE tenant_id=? AND job_id=?',$this->tenant,(string)$d['sourceJobId']);
   $out[]=['rule'=>'source_job','result'=>!$j||$j['state']==='cancelled'?'fail':'pass','reason'=>'field_job_state','detail'=>['state'=>$j?$j['state']:null]];
  }
  return $out;
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
