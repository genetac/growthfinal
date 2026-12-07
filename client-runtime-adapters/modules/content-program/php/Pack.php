<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\ContentProgram;
use Alma\Growth\{Queue,QueueStore,V};

/** Content plan (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='review'&&!V::truthy($data['draftLink']??null))V::bad('invalid_state','Add the draft link before review.');
  if($to==='approved'&&(($data['claimsChecked']??null)!==true||!V::truthy($data['evidence']??null)))V::bad('invalid_state','Record the supporting facts and confirm every claim was checked before approval.');
  if($to==='published'&&!V::truthy($data['publishedLink']??null))V::bad('invalid_state','Record where it was published.');
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']));
