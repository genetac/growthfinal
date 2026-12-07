<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\PrivacyRequests;
use Alma\Growth\{Queue,QueueStore,V};

/** Privacy requests (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 /** The response deadline defaults to one month (30 days) from receipt; the business's adviser confirms any extension. */
 protected function beforeSave(array &$data,?array $existing,array &$input,?string $now=null):void{
  if(!V::truthy($data['receivedOn']??null))$data['receivedOn']=substr($now??V::isoMs((int)floor(microtime(true)*1000)),0,10);
  if(!V::isDate($data['receivedOn']))V::bad('invalid_item','The received date is invalid.');
  if(!$existing&&!V::truthy($input['dueDate']??null))$input['dueDate']=gmdate('Y-m-d',strtotime($data['receivedOn'].'T00:00:00Z')+30*86400);
 }
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='in_progress'&&!V::truthy($data['identityCheck']??null))V::bad('invalid_state','Record how the person’s identity was confirmed first.');
  if($to==='completed'&&(!V::truthy($data['modulesChecked']??null)||!V::truthy($data['outcome']??null)))V::bad('invalid_state','Record which modules were checked, what was done and the response sent.');
  if($to==='refused'&&!V::truthy($data['refusalReason']??null))V::bad('invalid_state','Record the legal reason for refusing.');
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),fn(array $d)=>'Privacy request: '.V::field(['type'=>$d['type']??'request'],'type'));
