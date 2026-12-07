<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\AccessibilityReview;
use Alma\Growth\{Queue,QueueStore,V};

/** Accessibility review (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='resolved'&&!V::truthy($data['retestEvidence']??null))V::bad('invalid_state','Record how the fix was re-tested.');
  if($to==='accepted_risk'&&(!V::truthy($data['riskReason']??null)||($data['severity']??null)==='blocker'))V::bad('invalid_state',($data['severity']??null)==='blocker'?'A blocker cannot be accepted as a risk.':'Record why the risk is accepted.');
 }
 /** Summary by journey; resolved means re-tested, not certified. */
 public function summary():array{
  $out=[];foreach($this->list(['limit'=>500]) as $i){$j=V::field((array)$i['data'],'journey');$out[$j][$i['state']]=($out[$j][$i['state']]??0)+1;}
  return ['journeys'=>$out?:new \stdClass,'statement'=>'This is a record of reviewed journeys and fixes, not a certificate of WCAG conformance.'];
 }
 /** Start a review of one journey with the standard checks to perform. */
 public function startJourney(string $journey,string $by,string $now,mixed $due=null):array{
  $who=V::actor($by);if(V::truthy($due)&&!V::isDate($due))V::bad('invalid_item','The due date is invalid.');
  $checks=[['2.1.1 Keyboard','keyboard'],['2.4.7 Focus visible','keyboard'],['1.4.3 Contrast (minimum)','contrast-tool'],['1.4.10 Reflow','zoom-400'],['4.1.2 Name, role, value','screen-reader'],['3.3.2 Labels or instructions','screen-reader']];
  return $this->tx(fn()=>array_map(fn($c)=>$this->create(['title'=>'Check '.implode(' ',array_slice(explode(' ',$c[0]),1)).' — '.$journey,'dueDate'=>$due??null,'data'=>['journey'=>$journey,'criterion'=>$c[0],'severity'=>'moderate','method'=>$c[1],'observation'=>'To be checked']],$who,$now),$checks));
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['summary'=>fn($c,$p)=>$c['store']->summary()],
 ['start-journey'=>fn($c,$b)=>$c['store']->startJourney(V::field($b,'journey'),$c['actor'],$c['now'],$b['dueDate']??null)]);
