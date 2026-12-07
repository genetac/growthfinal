<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\StaffOnboarding;
use Alma\Growth\{Queue,QueueStore,V};

/** Onboarding and offboarding (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 private const STANDARD=['onboarding'=>[['Create admin account with the right role','Admin account',false],['Share house rules and privacy notice','Policies',false],['Record emergency contact where the business keeps it','HR file',false],['Walk through daily tasks','Training',false]],
  'offboarding'=>[['Remove admin account or role','Admin account',true],['Collect keys, cards and devices','Physical access',true],['Revoke shared passwords and rotate them','Shared credentials',true],['Close remaining payroll and time records','Payroll',false]]];
 /** Access removal must be confirmed done with evidence; it cannot be skipped. */
 protected function beforeMove(array $item,string $to,array $data):void{
  if(($data['revokesAccess']??null)===true&&$to==='skipped')V::bad('invalid_state','An access-removal task cannot be skipped.');
  if(($data['revokesAccess']??null)===true&&$to==='done'&&!V::truthy($data['evidence']??null))V::bad('invalid_state','Record who confirmed the access was removed before closing.');
 }
 /** Create the standard checklist for one person in one transaction. */
 public function startFlow(string $person,mixed $flow,string $startDate,string $by,string $now):array{
  $who=V::actor($by);$name=V::text($person,120,'invalid_item','Staff member');if(!in_array($flow,['onboarding','offboarding'],true))V::bad('invalid_item','Choose onboarding or offboarding.');if(!V::isDate($startDate))V::bad('invalid_item','The date is invalid.');
  return $this->tx(fn()=>array_map(fn($t)=>$this->create(['title'=>$t[0],'dueDate'=>$startDate,'priority'=>$t[2]?3:1,'data'=>['person'=>$name,'flow'=>$flow,'system'=>$t[1],'revokesAccess'=>$t[2]]],$who,$now),self::STANDARD[$flow]));
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,[],
 ['start-flow'=>fn($c,$b)=>$c['store']->startFlow(V::field($b,'person'),$b['flow']??null,V::field($b,'startDate'),$c['actor'],$c['now'])]);
