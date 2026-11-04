<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\FieldService;
use Alma\Growth\{Queue,QueueStore,V};

/** Field jobs (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='scheduled'&&!V::isDate($data['scheduledDate']??null))V::bad('invalid_state','Set the scheduled date first.');
  if($to==='completed'&&(!V::truthy($data['workDone']??null)||!V::truthy($data['customerConfirmedBy']??null)))V::bad('invalid_state','Record the work done and who confirmed completion.');
 }
 /** Today's run sheet for one technician, ordered by date. */
 public function runSheet(string $assignee,string $date,string $now):array{
  if(!V::isDate($date))V::bad('invalid_request','Choose a date.');
  return array_values(array_filter($this->list(['assignee'=>$assignee,'open'=>true,'limit'=>500],$now),fn($i)=>($i['data']['scheduledDate']??null)===$date));
 }
}
return Queue::pack(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['run-sheet'=>fn($c,$p)=>['items'=>$c['store']->runSheet((string)($p['assignee']??''),(string)($p['date']??''),$c['now'])]]);
