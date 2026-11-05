<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\PolicyRegister;
use Alma\Growth\{V,RecordWorkflowStore};

/** Policy register (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if(strcmp((string)$d['acknowledgeBy'],(string)$d['effectiveDate'])<0)V::bad('invalid_record','Acknowledgements cannot be due before the policy takes effect.');
  if(strcmp((string)$d['nextReview'],(string)$d['effectiveDate'])<=0)V::bad('invalid_record','The next review must be after the effective date.');
 }
 protected function validateInput(string $action,array $i):array{return $action==='acknowledge'?['subjectRef'=>V::text($i['subjectRef']??null,120,'invalid_input','The person acknowledging')]:$i;}
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];
  if($c['action']==='publish'&&strcmp(substr($c['now'],0,10),(string)$d['effectiveDate'])<0)V::bad('invalid_state','The policy is not effective yet.');
  if($c['action']==='acknowledge'){
   $who=$c['input']['subjectRef'];$scope=$c['config']['acknowledgementScope'];$acks=$c['facts']['acknowledgements']??[];
   if($c['actor']!==$who)V::bad('forbidden','Each person acknowledges the policy for themselves.');
   if(!in_array($who,$scope,true))V::bad('invalid_input','This person is not in the policy’s scope.');
   if(array_key_exists($who,$acks))V::bad('conflict','This person has already acknowledged this revision.');
   $acks[$who]=['revision'=>$d['policyRevision'],'at'=>$c['now']];$c['facts']['acknowledgements']=$acks;
   foreach($scope as $s)if(!array_key_exists($s,$acks))return 'published';
   return 'acknowledged';
  }
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$today=substr($now,0,10);$scope=$view['config']['acknowledgementScope'];$acks=$view['facts']['acknowledgements']??[];$live=in_array($view['state'],['published','acknowledged'],true);
  $missing=array_values(array_filter($scope,fn($s)=>!array_key_exists($s,$acks)));
  $ack=$view['state']==='published'?['rule'=>'acknowledgement_overdue','result'=>strcmp($today,(string)$d['acknowledgeBy'])>0?'fail':'pass','reason'=>'acknowledgement_deadline','detail'=>['acknowledgeBy'=>$d['acknowledgeBy'],'missing'=>$missing]]
   :['rule'=>'acknowledgement_overdue','result'=>$view['state']==='acknowledged'?'pass':'unknown','reason'=>$view['state']==='acknowledged'?'all_acknowledged':'not_published'];
  return [$ack,['rule'=>'review_due','result'=>$live&&strcmp($today,(string)$d['nextReview'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['nextReview'=>$d['nextReview']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
