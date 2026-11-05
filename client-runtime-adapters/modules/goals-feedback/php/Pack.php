<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\GoalsFeedback;
use Alma\Growth\{V,RecordWorkflowStore};

/** Goals (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. Milestone and observation keys are kept
 * in objects (never lists), so numeric-looking keys serialize as Node does. */
final class Store extends RecordWorkflowStore {
 protected function initialFacts(array $d,array $c,string $now):array{
  $t=new \stdClass;foreach($c['milestones'] as $m)$t->{$m['milestoneId']}=$m['target'];
  return ['targets'=>$t,'progress'=>new \stdClass,'observations'=>new \stdClass];
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='record-progress')return ['milestoneId'=>V::text($i['milestoneId']??null,120,'invalid_input','The milestone'),'observationId'=>V::text($i['observationId']??null,120,'invalid_input','The observation reference'),'actual'=>V::whole($i['actual']??null,0,1000000000,'invalid_input','The actual value'),'observedAt'=>V::iso($i['observedAt']??null)];
  if($action==='revise-target')return ['milestoneId'=>V::text($i['milestoneId']??null,120,'invalid_input','The milestone'),'target'=>V::whole($i['target']??null,1,1000000000,'invalid_input','The new target'),'reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $f=&$c['facts'];$targets=(array)($f['targets']??[]);$progress=(array)($f['progress']??[]);$obs=(array)($f['observations']??[]);$id=(string)($c['input']['milestoneId']??'');
  if(($c['action']==='record-progress'||$c['action']==='revise-target')&&!array_key_exists($id,$targets))V::bad('invalid_input','This milestone is not part of the goal.');
  if($c['action']==='record-progress'){
   if(array_key_exists((string)$c['input']['observationId'],$obs))V::bad('conflict','This observation is already recorded.');
   if(count($obs)>=1000)V::bad('invalid_state','The goal holds at most 1000 observations.');
   $t=V::stamp($c['input']['observedAt']);if($t>V::stamp($c['now']))V::bad('invalid_input','The observation cannot be in the future.');
   $old=$progress[$id]??null;if($old&&$t<=V::stamp($old['observedAt']))V::bad('invalid_input','Record observations in time order.');
   $progress[$id]=['actual'=>$c['input']['actual'],'observedAt'=>$c['input']['observedAt']];$obs[(string)$c['input']['observationId']]=$id;
  }
  if($c['action']==='revise-target'){
   $rev=$f['targetRevisions']??[];if(count($rev)>=1000)V::bad('invalid_state','The goal holds at most 1000 target revisions.');
   $rev[]=['milestoneId'=>$id,'oldTarget'=>$targets[$id],'newTarget'=>$c['input']['target'],'reason'=>$c['input']['reason'],'reviewedBy'=>$c['actor'],'at'=>$c['now']];$f['targetRevisions']=$rev;$targets[$id]=$c['input']['target'];
  }
  if($c['action']==='request-review')foreach($targets as $m=>$t)if(($progress[$m]['actual']??-1)<$t)V::bad('invalid_state','Not every milestone has reached its target.');
  $f['targets']=(object)$targets;$f['progress']=(object)$progress;$f['observations']=(object)$obs;
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  return [['rule'=>'review_due','result'=>$view['state']!=='complete'&&strcmp(substr($now,0,10),(string)$d['reviewDate'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['reviewDate'=>$d['reviewDate']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
