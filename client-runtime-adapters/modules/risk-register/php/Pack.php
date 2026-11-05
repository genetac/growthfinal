<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\RiskRegister;
use Alma\Growth\{V,RecordWorkflowStore};

/** Risk register (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function validateInput(string $action,array $i):array{
  if($action==='verify-controls')return ['residualLikelihood'=>V::whole($i['residualLikelihood']??null,1,5,'invalid_input','The residual likelihood'),'residualImpact'=>V::whole($i['residualImpact']??null,1,5,'invalid_input','The residual impact')];
  if($action==='accept')return ['acceptedUntil'=>V::iso($i['acceptedUntil']??null)];
  if($action==='escalate')return ['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];
  if($c['action']==='assess')$c['facts']['initialScore']=(int)$d['likelihood']*(int)$d['impact'];
  if($c['action']==='verify-controls'){
   $since=V::stamp($c['transitionedAt']);$ok=false;
   foreach($c['evidence'] as $e)if($e['kind']==='recovery-test'&&V::stamp($e['observedAt'])>=$since&&V::stamp($e['submittedAt'])>=$since)$ok=true;
   if(!$ok)V::bad('invalid_evidence','The control test must be done and recorded after the mitigation plan.');
   $c['facts']['residualScore']=$c['input']['residualLikelihood']*$c['input']['residualImpact'];$c['facts']['residual']=$c['input'];
  }
  if($c['action']==='accept'){
   if((int)$c['facts']['residualScore']>(int)$c['config']['appetiteScore'])V::bad('invalid_state','The residual risk is above the appetite; escalate it instead.');
   if(V::stamp($c['input']['acceptedUntil'])<=V::stamp($c['now']))V::bad('invalid_input','The acceptance must end in the future.');
   if(V::stamp($c['input']['acceptedUntil'])>V::stamp($d['reviewDate'].'T23:59:59.999Z'))V::bad('invalid_input','The acceptance cannot run past the review date.');
   $c['facts']['acceptedUntil']=$c['input']['acceptedUntil'];
  }
  if($c['action']==='escalate')$c['facts']['escalationReason']=$c['input']['reason'];
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  $out=[['rule'=>'review_due','result'=>$view['state']!=='escalated'&&strcmp(substr($now,0,10),(string)$d['reviewDate'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['reviewDate'=>$d['reviewDate']]]];
  $out[]=$view['state']!=='accepted'?['rule'=>'acceptance_expired','result'=>'unknown','reason'=>'not_accepted']:['rule'=>'acceptance_expired','result'=>V::stamp($now)>V::stamp($view['facts']['acceptedUntil'])?'fail':'pass','reason'=>'acceptance_window','detail'=>['acceptedUntil'=>$view['facts']['acceptedUntil']]];
  return $out;
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
