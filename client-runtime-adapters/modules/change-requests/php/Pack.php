<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\ChangeRequests;
use Alma\Growth\{Queue,QueueStore,V};

/** Support and change requests (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='agreed'&&!V::truthy($data['scope']??null))V::bad('invalid_state','Record the agreed scope and whether it is covered before work starts.');
  if($to==='done'&&!V::truthy($data['verification']??null))V::bad('invalid_state','Record how the result was checked.');
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']));
