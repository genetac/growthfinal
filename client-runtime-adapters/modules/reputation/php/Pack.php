<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Reputation;
use Alma\Growth\{Queue,QueueStore,V};

/** Feedback and reviews (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeSave(array &$data,?array $existing,array &$input,?string $now=null):void{if(!$existing&&!array_key_exists('source',$data))$data['source']='direct';}
 /** A response must be written before an item is marked responded; replying by email needs the customer's permission. */
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='responded'&&!V::truthy($data['response']??null))V::bad('invalid_state','Write the response before marking it responded.');
  if($to==='responding'&&($data['source']??null)==='direct'&&V::truthy($data['email']??null)&&($data['consentToContact']??null)!==true)V::bad('invalid_state','The customer did not agree to be contacted; respond only where they left the feedback.');
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),fn(array $d)=>'Feedback'.(V::truthy($d['rating']??null)?' '.V::field($d,'rating').'/5':''));
