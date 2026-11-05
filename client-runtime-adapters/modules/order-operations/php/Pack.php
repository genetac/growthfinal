<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\OrderOperations;
use Alma\Growth\{V,RecordWorkflowStore};

/** Order operations (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private static function units(mixed $v,string $l='The units'):int{return V::whole($v,1,1000000,'invalid_input',$l);}
 private static function ref(mixed $v,string $l):string{return V::text($v,120,'invalid_input',$l);}
 private function storeOrder(string $number):?array{
  if(!$this->integration('online-store','growth_store_orders_v1'))V::bad('invalid_record','The online store module is not enabled; choose a manual order.');
  return $this->get('SELECT order_id,state FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',$this->tenant,$number);
 }
 protected function completeConfig(array $d,array $c,string $now):array{
  if($d['sourceSystem']==='manual'){if(!array_key_exists('lines',$c))V::bad('invalid_config','List the lines of a manual order.');return $c;}
  $o=$this->storeOrder((string)$d['sourceOrderId']);if(!$o)V::bad('invalid_record','There is no store order with this number.');
  if(!in_array($o['state'],['placed','confirmed'],true))V::bad('invalid_record','Only a placed or confirmed store order can start fulfilment.');
  $lines=array_map(fn($l)=>['lineId'=>$l['sku']!==null&&$l['sku']!==''?(string)$l['sku']:'line-'.(int)$l['line_no'],'orderedUnits'=>(int)$l['quantity']],$this->all('SELECT line_no,sku,quantity FROM growth_store_order_lines_v1 WHERE tenant_id=? AND order_id=? ORDER BY line_no',$this->tenant,$o['order_id']));
  if(array_key_exists('lines',$c)&&V::json($c['lines'])!==V::json($lines))V::bad('invalid_config','The lines must be the store order’s lines; leave them empty.');
  if(count(array_unique(array_column($lines,'lineId')))!==count($lines))V::bad('invalid_record','The store order lists the same item twice.');
  return ['lines'=>$lines]+$c;
 }
 protected function initialFacts(array $d,array $c,string $now):array{$f=new \stdClass;foreach($c['lines'] as $l)$f->{$l['lineId']}=0;return ['fulfilled'=>$f,'fulfillments'=>new \stdClass];}
 protected function validateInput(string $action,array $i):array{
  if($action==='fulfill')return ['fulfillmentId'=>self::ref($i['fulfillmentId']??null,'The fulfilment'),'lineId'=>self::ref($i['lineId']??null,'The line'),'units'=>self::units($i['units']??null)];
  if($action==='cancel'||$action==='deny-return')return ['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  if($action==='request-return')return ['returnId'=>self::ref($i['returnId']??null,'The return'),'fulfillmentId'=>self::ref($i['fulfillmentId']??null,'The fulfilment'),'units'=>self::units($i['units']??null),'reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  if($action==='record-return')return ['receiptId'=>self::ref($i['receiptId']??null,'The return receipt'),'units'=>self::units($i['units']??null),'returnedAt'=>V::iso($i['returnedAt']??null)];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];$f=&$c['facts'];$i=$c['input'];$lines=$c['config']['lines'];
  foreach(['fulfilled','fulfillments','returnRequests','returnReceipts'] as $k)if(isset($f[$k]))$f[$k]=(array)$f[$k];
  $out=null;
  if(($c['action']==='accept'||$c['action']==='fulfill')&&$d['sourceSystem']==='online-store'){$o=$this->storeOrder((string)$d['sourceOrderId']);if(!$o||$o['state']==='cancelled')V::bad('invalid_state','The store order was cancelled.');}
  if($c['action']==='fulfill'){
   $line=null;foreach($lines as $l)if($l['lineId']===$i['lineId'])$line=$l;if(!$line)V::bad('invalid_input','This line is not on the order.');
   if(array_key_exists((string)$i['fulfillmentId'],$f['fulfillments']))V::bad('conflict','This fulfilment is already recorded.');
   if(count($f['fulfillments'])>=1000)V::bad('invalid_state','The order holds at most 1000 fulfilments.');
   $total=$f['fulfilled'][$line['lineId']]+$i['units'];if($total>$line['orderedUnits'])V::bad('invalid_input','That is more than was ordered.');
   $f['fulfilled'][$line['lineId']]=$total;$f['fulfillments'][(string)$i['fulfillmentId']]=['lineId'=>$line['lineId'],'units'=>$i['units']];
   $out='fulfilled';foreach($lines as $l)if($f['fulfilled'][$l['lineId']]!==$l['orderedUnits'])$out='partial';
  }
  if($c['action']==='cancel')$f['cancellationReason']=$i['reason'];
  if($c['action']==='request-return'){
   $ff=$f['fulfillments'][(string)$i['fulfillmentId']]??null;if(!$ff)V::bad('invalid_input','This fulfilment is not recorded.');$ff=(array)$ff;
   $req=$f['returnRequests']??[];if(array_key_exists((string)$i['returnId'],$req))V::bad('conflict','This return is already requested.');
   if(count($req)>=1000)V::bad('invalid_state','The order holds at most 1000 returns.');
   $returned=0;foreach(($f['returnReceipts']??[]) as $x){$x=(array)$x;if($x['fulfillmentId']===$i['fulfillmentId'])$returned+=$x['units'];}
   if($i['units']>$ff['units']-$returned)V::bad('invalid_input','That is more than was fulfilled.');
   $req[(string)$i['returnId']]=['returnId'=>$i['returnId'],'fulfillmentId'=>$i['fulfillmentId'],'units'=>$i['units'],'reason'=>$i['reason'],'originalState'=>$c['state'],'originalEvidenceIds'=>$c['appliedEvidence'],'state'=>'pending','receivedUnits'=>0];
   $f['returnRequests']=$req;$f['pendingReturnId']=(string)$i['returnId'];
  }
  if($c['action']==='approve-return')$f['returnRequests'][$f['pendingReturnId']]['state']='authorized';
  if($c['action']==='deny-return'){$pid=$f['pendingReturnId'];$f['returnRequests'][$pid]['state']='denied';$f['returnRequests'][$pid]['denialReason']=$i['reason'];$c['restoreEvidenceIds']=$f['returnRequests'][$pid]['originalEvidenceIds'];$out=$f['returnRequests'][$pid]['originalState'];unset($f['pendingReturnId']);}
  if($c['action']==='record-return'){
   if(V::stamp($i['returnedAt'])>V::stamp($c['now']))V::bad('invalid_input','The return time cannot be in the future.');
   $pid=$f['pendingReturnId'];$ret=(array)$f['returnRequests'][$pid];$rec=$f['returnReceipts']??[];
   if(array_key_exists((string)$i['receiptId'],$rec))V::bad('conflict','This return receipt is already recorded.');
   if(count($rec)>=1000)V::bad('invalid_state','The order holds at most 1000 return receipts.');
   if($ret['receivedUnits']+$i['units']>$ret['units'])V::bad('invalid_input','That is more than the approved return.');
   $line=((array)$f['fulfillments'][$ret['fulfillmentId']])['lineId'];if($f['fulfilled'][$line]<$i['units'])V::bad('invalid_input','That would make the fulfilled units negative.');
   $ret['receivedUnits']+=$i['units'];$f['fulfilled'][$line]-=$i['units'];
   $rec[(string)$i['receiptId']]=['returnId'=>$ret['returnId'],'fulfillmentId'=>$ret['fulfillmentId'],'lineId'=>$line,'units'=>$i['units'],'returnedAt'=>$i['returnedAt']];$f['returnReceipts']=$rec;
   if($ret['receivedUnits']===$ret['units']){$ret['state']='received';unset($f['pendingReturnId']);$out='accepted';foreach($f['fulfilled'] as $x)if($x>0)$out='partial';}
   $f['returnRequests'][$pid]=$ret;
  }
  foreach(['fulfilled','fulfillments','returnRequests','returnReceipts'] as $k)if(isset($f[$k]))$f[$k]=(object)$f[$k];
  return $out;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  if($d['sourceSystem']!=='online-store'||in_array($view['state'],['complete','cancelled'],true))return [['rule'=>'source_order','result'=>'unknown','reason'=>$d['sourceSystem']==='online-store'?'workflow_finished':'manual_order']];
  if(!$this->integration('online-store','growth_store_orders_v1'))return [['rule'=>'source_order','result'=>'unknown','reason'=>'store_not_enabled']];
  $o=$this->get('SELECT state FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',$this->tenant,(string)$d['sourceOrderId']);
  return [['rule'=>'source_order','result'=>!$o||$o['state']==='cancelled'?'fail':'pass','reason'=>'store_order_state','detail'=>['state'=>$o?$o['state']:null]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
