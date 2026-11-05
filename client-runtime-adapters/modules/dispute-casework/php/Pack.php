<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\DisputeCasework;
use Alma\Growth\{V,RecordWorkflowStore};

/** Dispute casework (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if((int)$d['amountMinor']<=0)V::bad('invalid_record','The disputed amount must be above zero.');
  if(substr((string)$c['deadlineAt'],0,10)!==$d['deadline'])V::bad('invalid_config','The exact deadline must fall on the deadline date (UTC).');
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='record-submission')return ['submissionReference'=>V::text($i['submissionReference']??null,120,'invalid_input','The submission reference'),'submittedAt'=>V::iso($i['submittedAt']??null)];
  if($action==='record-decision')return ['outcome'=>V::oneOf($i['outcome']??null,['accepted','rejected','partial'],'invalid_input','The outcome'),'recoveredMinor'=>V::whole($i['recoveredMinor']??null,0,10_000_000_000_000,'invalid_amount','The recovered amount')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];
  if($c['action']==='record-submission'){
   if(V::stamp($c['input']['submittedAt'])>V::stamp($c['now']))V::bad('invalid_input','The submission time cannot be in the future.');
   if(V::stamp($c['input']['submittedAt'])>V::stamp($c['config']['deadlineAt']))V::bad('invalid_input','The submission was after the deadline.');
   $c['facts']['submission']=$c['input'];
  }
  if($c['action']==='record-decision'){
   $amount=(int)$d['amountMinor'];$got=$c['input']['recoveredMinor'];$o=$c['input']['outcome'];
   if($got>$amount)V::bad('invalid_input','The recovered amount is more than the disputed amount.');
   if(!($o==='accepted'?$got===$amount:($o==='rejected'?$got===0:$got>0&&$got<$amount)))V::bad('invalid_input','The recovered amount does not match the outcome.');
   $c['facts']['decision']=$c['input']+['lostMinor'=>$amount-$got];
  }
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if(!in_array($view['state'],['draft','compiled','reviewed'],true))return [['rule'=>'deadline_near','result'=>'pass','reason'=>'submitted_or_closed']];
  $left=V::stamp($view['config']['deadlineAt'])-V::stamp($now);
  return [['rule'=>'deadline_near','result'=>$left<48*3600000?'fail':'pass','reason'=>'response_deadline','detail'=>['deadlineAt'=>$view['config']['deadlineAt'],'hoursLeft'=>intdiv($left,3600000)-(($left<0&&$left%3600000!==0)?1:0)]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
