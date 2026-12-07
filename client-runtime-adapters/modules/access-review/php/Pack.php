<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\AccessReview;
use Alma\Growth\{Queue,QueueStore,V};

/** Access review (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 private const STANDARD=[['Client admin','accounts-and-roles'],['Client admin','two-factor'],['Hosting account','accounts-and-roles'],['Domain registrar','accounts-and-roles'],['Provider API keys','api-keys'],['Shared passwords','shared-passwords'],['Backups','backups']];
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='confirmed'&&(!V::truthy($data['findings']??null)||!V::isDate($data['nextReview']??null)))V::bad('invalid_state','Record the findings and the next review date.');
  if($to==='reviewing'&&$item['state']==='changes_needed'&&!V::truthy($data['changesMade']??null))V::bad('invalid_state','Record the changes made before reviewing again.');
 }
 public function startCycle(string $due,string $by,string $now):array{
  $who=V::actor($by);if(!V::isDate($due))V::bad('invalid_item','Choose a due date.');
  return $this->tx(fn()=>array_map(fn($s)=>$this->create(['title'=>$s[0].' — '.str_replace('-',' ',$s[1]),'dueDate'=>$due,'priority'=>2,'data'=>['system'=>$s[0],'area'=>$s[1]]],$who,$now),self::STANDARD));
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,[],
 ['start-cycle'=>fn($c,$b)=>$c['store']->startCycle(V::field($b,'due'),$c['actor'],$c['now'])]);
