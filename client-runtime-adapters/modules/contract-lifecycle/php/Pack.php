<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\ContractLifecycle;
use Alma\Growth\{V,Workflow,RecordWorkflowStore};

/** Contract lifecycle (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{if(strcmp((string)$d['expiryDate'],(string)$d['effectiveDate'])<=0)V::bad('invalid_record','The contract must expire after it takes effect.');}
 protected function validateInput(string $action,array $i):array{
  if($action==='record-signature')return ['partyRef'=>V::text($i['partyRef']??null,120,'invalid_input','The signatory'),'signedAt'=>V::iso($i['signedAt']??null)];
  if($action==='record-renewal')return ['newContractId'=>Workflow::refId($i['newContractId']??null,'The new contract')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];$today=substr($c['now'],0,10);
  if($c['action']==='record-signature'){
   $who=$c['input']['partyRef'];$need=$c['config']['requiredSignatories'];$signed=$c['facts']['signatures']??[];
   if(!in_array($who,$need,true))V::bad('invalid_input','This party is not a required signatory.');
   if(array_key_exists($who,$signed))V::bad('conflict','This signature is already recorded.');
   if(V::stamp($c['input']['signedAt'])>V::stamp($c['now']))V::bad('invalid_input','The signing time cannot be in the future.');
   $signed[$who]=['signedAt'=>$c['input']['signedAt'],'evidenceIds'=>array_column($c['evidence'],'id')];$c['facts']['signatures']=$signed;
   foreach($need as $s)if(!array_key_exists($s,$signed))return 'signing';
   return 'executed';
  }
  if($c['action']==='review-execution'&&(strcmp($today,(string)$d['effectiveDate'])<0||strcmp($today,(string)$d['expiryDate'])>0))V::bad('invalid_state','The contract is outside its effective dates.');
  if($c['action']==='record-renewal'){
   if($c['input']['newContractId']===$c['recordId']||!$this->recordLive($c['input']['newContractId']))V::bad('invalid_input','Record the renewal as a new contract first and give its ID.');
   $c['facts']['renewalRef']=$c['input']['newContractId'];
  }
  if($c['action']==='expire'&&strcmp($today,(string)$d['expiryDate'])<=0)V::bad('invalid_state','The contract has not expired yet.');
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if($view['state']!=='active')return [['rule'=>'renewal_due','result'=>'pass','reason'=>'not_active']];
  $d=(array)$this->record($view['recordId'])['data'];$from=gmdate('Y-m-d',intdiv(V::stamp($d['expiryDate'].'T00:00:00Z'),1000)-(int)$d['noticeDays']*86400);
  return [['rule'=>'renewal_due','result'=>strcmp(substr($now,0,10),$from)>=0?'fail':'pass','reason'=>'renewal_notice_window','detail'=>['noticeFrom'=>$from,'expiryDate'=>$d['expiryDate']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
