<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Recruiting;
use Alma\Growth\{V,RecordWorkflowStore};

/** Recruiting (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function initialFacts(array $d,array $c,string $now):array{
  $cand=[];foreach($c['candidateRefs'] as $x)$cand[$x]='applied';
  return ['candidates'=>(object)$cand,'retentionReviewAt'=>V::isoMs(V::stamp($now)+(int)$d['retentionDays']*86400000)];
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='close')return $i;
  $who=V::text($i['candidateRef']??null,120,'invalid_input','The candidate');
  if($action==='advance')return ['candidateRef'=>$who,'stage'=>V::oneOf($i['stage']??null,['screened','interviewed'],'invalid_input','The stage')];
  if($action==='reject')return ['candidateRef'=>$who,'reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return ['candidateRef'=>$who];
 }
 protected function onAction(array &$c):?string{
  $cand=(array)($c['facts']['candidates']??[]);$who=(string)($c['input']['candidateRef']??'');$old=$cand[$who]??null;
  if($c['action']!=='close'&&$old===null)V::bad('invalid_input','This candidate is not on the vacancy.');
  if($c['action']==='advance'){if(!($old==='applied'&&$c['input']['stage']==='screened'||$old==='screened'&&$c['input']['stage']==='interviewed'))V::bad('invalid_state','Move a candidate one stage at a time.');$cand[$who]=$c['input']['stage'];}
  if($c['action']==='offer'){if($old!=='interviewed')V::bad('invalid_state','Only an interviewed candidate can get an offer.');$cand[$who]='offered';}
  if($c['action']==='hire'){
   if($old!=='offered')V::bad('invalid_state','Only a candidate with an offer can be hired.');
   if(count(array_filter($cand,fn($x)=>$x==='hired'))>=(int)$c['config']['positions'])V::bad('invalid_state','All open positions are already filled.');
   $cand[$who]='hired';
  }
  if($c['action']==='reject'){if($old==='hired'||$old==='rejected')V::bad('invalid_state','This candidate is no longer active.');$cand[$who]='rejected';}
  if($c['action']==='close')foreach($cand as $x)if($x!=='hired'&&$x!=='rejected')V::bad('invalid_state','Some candidates are still active.');
  $c['facts']['candidates']=(object)$cand;
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $at=$view['facts']['retentionReviewAt'];
  return [['rule'=>'retention_review','result'=>V::stamp($now)>V::stamp($at)?'fail':'pass','reason'=>'candidate_data_retention','detail'=>['retentionReviewAt'=>$at]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
