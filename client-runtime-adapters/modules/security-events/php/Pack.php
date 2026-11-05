<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\SecurityEvents;
use Alma\Growth\{V,RecordWorkflowStore};

/** Security events (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private const LEVELS=['critical','high','medium','low'];
 private const TRIAGE_HOURS=['critical'=>1,'high'=>4,'medium'=>24,'low'=>72];
 protected function validateInput(string $action,array $i):array{
  if($action==='triage'){if(!is_bool($i['confirmedIncident']??null))V::bad('invalid_input','Say whether this is a confirmed incident.');return ['confirmedSeverity'=>V::oneOf($i['confirmedSeverity']??null,self::LEVELS,'invalid_input','The confirmed severity'),'confirmedIncident'=>$i['confirmedIncident']];}
  if($action==='dismiss')return ['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  if($c['action']==='triage')$c['facts']['triage']=$c['input'];
  if($c['action']==='verify-recovery'){$since=V::stamp($c['transitionedAt']);$ok=false;foreach($c['evidence'] as $e)if($e['kind']==='recovery-test'&&V::stamp($e['observedAt'])>=$since&&V::stamp($e['submittedAt'])>=$since)$ok=true;
   if(!$ok)V::bad('invalid_evidence','The recovery test must be done and recorded after recovery was requested.');}
  if($c['action']==='dismiss'){
   if(($c['facts']['triage']['confirmedIncident']??null)!==false)V::bad('invalid_state','A confirmed incident cannot be dismissed as a false positive.');
   $c['facts']['disposition']=['reason'=>$c['input']['reason'],'reviewedBy'=>$c['actor'],'at'=>$c['now'],'classification'=>'manual-false-positive-review'];
  }
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if($view['state']!=='new')return [['rule'=>'triage_due','result'=>'pass','reason'=>'triaged']];
  $r=$this->record($view['recordId']);$d=(array)$r['data'];$hours=self::TRIAGE_HOURS[$d['severity']];
  return [['rule'=>'triage_due','result'=>V::stamp($now)-V::stamp($r['createdAt'])>$hours*3600000?'fail':'pass','reason'=>'triage_deadline','detail'=>['severity'=>$d['severity'],'hours'=>$hours]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
