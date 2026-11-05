<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\ProcessInsights;
use Alma\Growth\{V,RecordWorkflowStore};

/** Process insights (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function extraStates():array{return ['complete'];}
 protected function checkRecord(array $d,array $c,string $now):void{if(($c['stages'][0]??null)!==($d['stage']??null))V::bad('invalid_config','The first stage must be the case’s first stage.');}
 protected function initialFacts(array $d,array $c,string $now):array{return ['events'=>[]];}
 protected function validateInput(string $action,array $i):array{return $action==='record-stage'?['stage'=>V::text($i['stage']??null,120,'invalid_input','The stage'),'occurredAt'=>V::iso($i['occurredAt']??null),'eventId'=>V::text($i['eventId']??null,120,'invalid_input','The event reference')]:$i;}
 protected function onAction(array &$c):?string{
  $es=$c['facts']['events']??[];$stages=$c['config']['stages'];$t=V::stamp($c['input']['occurredAt']);$n=count($es);
  if($t>V::stamp($c['now']))V::bad('invalid_input','The stage cannot have happened in the future.');
  if($c['input']['stage']!==($stages[$n]??null))V::bad('invalid_input','The next stage must be '.V::str($stages[$n]??null).'.');
  foreach($es as $x)if($x['eventId']===$c['input']['eventId'])V::bad('conflict','This event is already recorded.');
  if($n&&$t<V::stamp($es[$n-1]['occurredAt']))V::bad('invalid_input','Stages must be recorded in time order.');
  $es[]=$c['input'];$c['facts']['events']=$es;
  if(count($es)===count($stages)){$c['facts']['elapsedMs']=$t-V::stamp($es[0]['occurredAt']);return 'complete';}
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$es=$view['facts']['events']??[];
  if($view['state']==='complete')return [['rule'=>'case_overdue','result'=>'pass','reason'=>'complete']];
  if(!$es)return [['rule'=>'case_overdue','result'=>'unknown','reason'=>'no_stage_recorded']];
  return [['rule'=>'case_overdue','result'=>V::stamp($now)-V::stamp($es[0]['occurredAt'])>(int)$d['targetHours']*3600000?'fail':'pass','reason'=>'process_target_time','detail'=>['startedAt'=>$es[0]['occurredAt'],'targetHours'=>$d['targetHours'],'stagesDone'=>count($es)]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
