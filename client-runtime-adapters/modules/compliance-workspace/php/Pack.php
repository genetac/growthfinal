<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\ComplianceWorkspace;
use Alma\Growth\{V,RecordWorkflowStore};

/** Compliance workspace (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private const KINDS=['document','measurement','checklist','execution','recovery-test'];
 protected function checkRecord(array $d,array $c,string $now):void{
  foreach($c['requiredEvidenceKinds'] as $k)if(!in_array($k,self::KINDS,true))V::bad('invalid_config','Use these evidence kinds: '.implode(', ',self::KINDS).'.');
  if(V::stamp($c['expiresAt'])<=V::stamp($now))V::bad('invalid_config','The expiry must be in the future.');
 }
 protected function validateInput(string $action,array $i):array{return $action==='revoke'?['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')]:$i;}
 protected function onAction(array &$c):?string{
  $need=$c['config']['requiredEvidenceKinds'];$have=array_column($c['evidence'],'kind');
  if($c['action']==='submit-evidence')foreach($need as $k)if(!in_array($k,$have,true))V::bad('invalid_evidence','This obligation needs verified evidence of kind: '.implode(', ',$need).'.');
  if($c['action']==='accept'&&V::stamp($c['config']['expiresAt'])<=V::stamp($c['now']))V::bad('invalid_state','The evidence has already expired.');
  if($c['action']==='expire'&&V::stamp($c['now'])<V::stamp($c['config']['expiresAt']))V::bad('invalid_state','The evidence has not expired yet.');
  if($c['action']==='revoke')$c['facts']['revocation']=['reason'=>$c['input']['reason'],'by'=>$c['actor'],'at'=>$c['now']];
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$closed=in_array($view['state'],['expired','revoked'],true);$active=$view['state']==='active';
  return [['rule'=>'evidence_expiry','result'=>$active?(V::stamp($now)>V::stamp($view['config']['expiresAt'])?'fail':'pass'):($closed?'pass':'unknown'),'reason'=>$active?'evidence_validity':($closed?'obligation_closed':'not_active'),'detail'=>['expiresAt'=>$view['config']['expiresAt']]],
   ['rule'=>'review_due','result'=>!$closed&&strcmp(substr($now,0,10),(string)$d['reviewDate'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['reviewDate'=>$d['reviewDate']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
