<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\LocalSeo;
use Alma\Growth\{Queue,QueueStore,V};

/** Business profile changes (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='verified'&&!V::truthy($data['evidence']??null))V::bad('invalid_state','Record evidence that the platform shows the new value.');
 }
 /** Verified values observed more than $days ago are due for a recheck. */
 public function dueForRecheck(string $now,int $days=90):array{
  $cutoff=V::isoMs(V::stamp($now)-$days*86400000);
  return array_values(array_filter($this->list(['state'=>'verified','limit'=>500],$now),fn($i)=>$i['updatedAt']<$cutoff||(is_string($i['data']['observedOn']??null)&&V::isDate($i['data']['observedOn'])&&$i['data']['observedOn']<substr($cutoff,0,10))));
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['recheck'=>fn($c,$p)=>['items'=>$c['store']->dueForRecheck($c['now'])]]);
