<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\TrainingPlan;
use Alma\Growth\{Queue,QueueStore,V};

/** Training plan (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{if($to==='practised'&&!V::truthy($data['demonstration']??null))V::bad('invalid_state','Record what the person did on the practice data.');}
 /** Assign one task per daily duty of a module to a person. */
 public function assignModule(string $person,string $module,string $role,mixed $tasks,string $due,string $by,string $now):array{
  $who=V::actor($by);$name=V::text($person,120,'invalid_item','Person');if(!V::isDate($due))V::bad('invalid_item','Choose a due date.');
  if(!is_array($tasks)||!array_is_list($tasks)||!$tasks||count($tasks)>20)V::bad('invalid_item','List 1–20 tasks.');
  return $this->tx(fn()=>array_map(fn($t)=>$this->create(['title'=>V::text($t,200,'invalid_item','Task'),'assignee'=>$name,'dueDate'=>$due,'data'=>['module'=>$module,'role'=>$role]],$who,$now),$tasks));
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,[],
 ['assign-module'=>fn($c,$b)=>$c['store']->assignModule(V::field($b,'person'),V::field($b,'module'),V::field($b,'role'),$b['tasks']??null,V::field($b,'due'),$c['actor'],$c['now'])]);
