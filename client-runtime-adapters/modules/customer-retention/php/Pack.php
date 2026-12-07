<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\CustomerRetention;
use Alma\Growth\{Queue,QueueStore,V};

/** Retention follow-ups (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 /** Re-checked at contact time, not only when the item was planned. */
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='contacted'&&($data['purpose']??null)==='marketing'&&($data['channel']??null)!=='in-person'&&($data['permissionRecorded']??null)!==true)V::bad('invalid_state','Marketing contact needs recorded permission for this channel.');
  if($to==='contacted'&&$this->optedOut($data))V::bad('invalid_state','This customer opted out; do not contact them for marketing.');
 }
 private function optedOut(array $data):bool{
  if(($data['purpose']??null)!=='marketing')return false;
  $email=strtolower((string)($data['email']??''));$phone=(string)preg_replace('/\D/','',(string)($data['phone']??''));
  foreach($this->list(['state'=>'opted_out','limit'=>500]) as $i){$d=(array)$i['data'];
   if(($email!==''&&strtolower((string)($d['email']??''))===$email)||($phone!==''&&preg_replace('/\D/','',(string)($d['phone']??''))===$phone))return true;}
  return false;
 }
 /** Segment counts for the owner to inspect before planning more follow-ups. */
 public function segments():array|\stdClass{$out=[];foreach($this->list(['limit'=>500]) as $i){$s=V::field((array)$i['data'],'segment');$out[$s][$i['state']]=($out[$s][$i['state']]??0)+1;}return $out?:new \stdClass;}
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['segments'=>fn($c,$p)=>['segments'=>$c['store']->segments()]]);
