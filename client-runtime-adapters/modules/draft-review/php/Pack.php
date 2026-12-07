<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\DraftReview;
use Alma\Growth\{Queue,QueueStore,V};

/** Draft review (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='review'&&($data['claimsChecked']??null)!==true)V::bad('invalid_state','Check every claim against the sources before review.');
  if($to==='approved'&&($data['kind']??null)==='campaign-concept'&&($data['audiencePermission']??null)!==true)V::bad('invalid_state','A campaign needs the audience permission checked for its channel.');
  if($to==='handed_off'&&!V::truthy($data['handoff']??null))V::bad('invalid_state','Record who used the draft and where.');
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']));
