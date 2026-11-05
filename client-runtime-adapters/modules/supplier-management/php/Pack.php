<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\SupplierManagement;
use Alma\Growth\{V,RecordWorkflowStore};

/** Supplier management (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if(($c['comparableUnit']??null)!==($d['unit']??null))V::bad('invalid_config','Offers are compared in the same unit.');
  if(array_key_exists('sku',$d)&&$this->integration('inventory','growth_inventory_available_v1')&&!$this->get('SELECT 1 FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',$this->tenant,$d['sku']))V::bad('invalid_record','This SKU is not an active inventory item.');
 }
 protected function initialFacts(array $d,array $c,string $now):array{return ['receivedUnits'=>0,'receipts'=>new \stdClass];}
 protected function validateInput(string $action,array $i):array{
  if($action==='record-purchase')return ['purchaseReference'=>V::text($i['purchaseReference']??null,120,'invalid_input','The purchase reference')];
  if($action==='record-receipt')return ['receiptId'=>V::text($i['receiptId']??null,120,'invalid_input','The receipt reference'),'receivedUnits'=>V::whole($i['receivedUnits']??null,1,1000000,'invalid_input','The received units')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];$f=&$c['facts'];$need=(int)$c['config']['requestedUnits'];$f['receipts']=(array)($f['receipts']??[]);$out=null;
  if(in_array($c['action'],['review-offer','approve-proposal','record-purchase'],true)&&V::stamp($c['config']['quoteExpiresAt'])<=V::stamp($c['now']))V::bad('invalid_state','The quote has expired; ask the supplier for a new offer.');
  if($c['action']==='review-offer'){$total=(int)$d['unitPriceMinor']*$need;if($total>9007199254740991)V::bad('invalid_amount','The total is too large.');$f['quotedTotalMinor']=$total;}
  if($c['action']==='record-purchase'){$f['purchaseReference']=$c['input']['purchaseReference'];$f['purchasedAt']=$c['now'];}
  if($c['action']==='record-receipt'){
   $id=$c['input']['receiptId'];if(array_key_exists($id,$f['receipts']))V::bad('conflict','This receipt is already recorded.');
   if(count($f['receipts'])>=1000)V::bad('invalid_state','The offer holds at most 1000 receipts.');
   if($f['receivedUnits']+$c['input']['receivedUnits']>$need)V::bad('invalid_input','That is more than the approved quantity.');
   $f['receivedUnits']+=$c['input']['receivedUnits'];$f['receipts'][$id]=$c['input']['receivedUnits'];
   $out=$f['receivedUnits']===$need?'received':'partial';
  }
  $f['receipts']=(object)$f['receipts'];
  return $out;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$f=$view['facts'];
  if(in_array($view['state'],['draft','reviewed','approved'],true))return [['rule'=>'quote_expiry','result'=>V::stamp($now)>V::stamp($view['config']['quoteExpiresAt'])?'fail':'pass','reason'=>'quote_valid_until','detail'=>['quoteExpiresAt'=>$view['config']['quoteExpiresAt']]]];
  if(in_array($view['state'],['ordered','partial'],true)){$due=V::stamp($f['purchasedAt'])+(int)$d['leadDays']*86400000;return [['rule'=>'late_delivery','result'=>V::stamp($now)>$due?'fail':'pass','reason'=>'supplier_lead_time','detail'=>['dueAt'=>V::isoMs($due),'receivedUnits'=>$f['receivedUnits']]]];}
  return [['rule'=>'late_delivery','result'=>'pass','reason'=>'received']];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
