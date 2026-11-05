<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Logistics;
use Alma\Growth\{V,RecordWorkflowStore};

/** Logistics (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if(array_key_exists('orderRef',$d)&&$this->integration('online-store','growth_store_orders_v1')&&!$this->get('SELECT 1 FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',$this->tenant,$d['orderRef']))V::bad('invalid_record','There is no store order with this number.');
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='book')return ['carrierReference'=>V::text($i['carrierReference']??null,120,'invalid_input','The carrier reference')];
  if($action==='dispatch')return ['dispatchedAt'=>V::iso($i['dispatchedAt']??null)];
  if($action==='exception')return ['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  if($action==='deliver')return ['deliveredAt'=>V::iso($i['deliveredAt']??null),'deliveredUnits'=>V::whole($i['deliveredUnits']??null,0,1000000,'invalid_input','The delivered units')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $f=&$c['facts'];$i=$c['input'];
  if($c['action']==='book')$f['carrierReference']=$i['carrierReference'];
  if($c['action']==='dispatch'){if(V::stamp($i['dispatchedAt'])>V::stamp($c['now']))V::bad('invalid_input','The dispatch time cannot be in the future.');$f['dispatchedAt']=$i['dispatchedAt'];}
  if($c['action']==='exception')$f['exceptionReason']=$i['reason'];
  if($c['action']==='deliver'){
   $t=V::stamp($i['deliveredAt']);if($t>V::stamp($c['now']))V::bad('invalid_input','The delivery time cannot be in the future.');
   if($t<V::stamp($f['dispatchedAt']))V::bad('invalid_input','The delivery cannot be before the dispatch.');
   if($i['deliveredUnits']>(int)$c['config']['expectedUnits'])V::bad('invalid_input','More units were delivered than shipped.');
   $f['delivery']=$i;$f['onTimeInFull']=$t<=V::stamp($c['config']['promisedAt'])&&$i['deliveredUnits']===(int)$c['config']['expectedUnits'];
  }
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $done=in_array($view['state'],['delivered','closed'],true);
  return [['rule'=>'late_shipment','result'=>!$done&&V::stamp($now)>V::stamp($view['config']['promisedAt'])?'fail':'pass','reason'=>'delivery_promise','detail'=>['promisedAt'=>$view['config']['promisedAt'],'state'=>$view['state']]],
   ['rule'=>'open_exception','result'=>$view['state']==='exception'?'fail':'pass','reason'=>'carrier_exception','detail'=>$view['state']==='exception'?['reason'=>$view['facts']['exceptionReason']??null]:new \stdClass]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
