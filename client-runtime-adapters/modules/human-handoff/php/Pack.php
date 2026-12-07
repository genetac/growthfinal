<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\HumanHandoff;
use Alma\Growth\{Queue,QueueStore};

/** Support inbox (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 /** Public requests always enter as web requests; staff choose the channel for requests they log. */
 protected function beforeSave(array &$data,?array $existing,array &$input,?string $now=null):void{if(!$existing&&!array_key_exists('channel',$data))$data['channel']='web';}
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),fn(array $d)=>mb_substr((string)($d['message']??'Request'),0,80));
