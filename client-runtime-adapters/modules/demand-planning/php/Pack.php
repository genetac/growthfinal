<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\DemandPlanning;
use Alma\Growth\{V,RecordWorkflowStore};

/** Demand planning (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private const MODELS=['naive','moving_average','seasonal'];
 public static function predict(string $model,array $h,array $c):int{
  if($model==='naive')return $h[count($h)-1];
  if($model==='seasonal')return $h[count($h)-$c['seasonLength']];
  $xs=array_slice($h,-$c['movingWindow']);$n=count($xs);return intdiv(array_sum($xs)+intdiv($n,2),$n);
 }
 private static function fixed(int $n,int $d):string{$r=intdiv($n*100*2+$d,2*$d);$s=str_pad((string)$r,3,'0',STR_PAD_LEFT);return substr($s,0,-2).'.'.substr($s,-2);}
 /** C09, as forecastAccuracy in ../store.ts. */
 public static function accuracy(array $actual,array $forecast):array{
  $total=0;$error=0;$bias=0;foreach($actual as $i=>$a){$total+=$a;$error+=abs($forecast[$i]-$a);$bias+=$forecast[$i]-$a;}
  return ['wapePercent'=>$total===0?null:self::fixed($error*100,$total),'wapeStatus'=>$total===0?'undefined':'computed','mae'=>self::fixed($error,count($actual)),'bias'=>(string)$bias,'sampleSize'=>count($actual)];
 }
 protected function checkRecord(array $d,array $c,string $now):void{
  $n=count($d['history']);$hold=(int)$c['holdoutPeriods'];
  if($n<=$hold)V::bad('invalid_config','Keep more history than the held-out periods.');
  if($n-$hold<max((int)$c['seasonLength'],(int)$c['movingWindow']))V::bad('invalid_config','There is not enough history before the held-out periods for the season and window.');
  if($this->integration('inventory','growth_inventory_available_v1')&&!$this->get('SELECT 1 FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',$this->tenant,$d['itemRef']))V::bad('invalid_record','This SKU is not an active inventory item.');
 }
 protected function validateInput(string $action,array $i):array{
  if($action==='review-forecast')return ['model'=>V::oneOf($i['model']??null,self::MODELS,'invalid_input','The model'),'forecastUnits'=>V::whole($i['forecastUnits']??null,0,100000000,'invalid_input','The forecast units'),'justification'=>V::text($i['justification']??null,1000,'invalid_input','A justification')];
  if($action==='close')return ['actualUnits'=>V::whole($i['actualUnits']??null,0,100000000,'invalid_input','The actual units')];
  return $i;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];$h=array_map(fn($x)=>(int)$x['units'],$d['history']);$s=['seasonLength'=>(int)$c['config']['seasonLength'],'movingWindow'=>(int)$c['config']['movingWindow']];$n=count($h)-(int)$c['config']['holdoutPeriods'];
  if($c['action']==='backtest'){
   $out=[];foreach(self::MODELS as $m){$f=[];for($i=$n;$i<count($h);$i++)$f[]=self::predict($m,array_slice($h,0,$i),$s);$out[$m]=['nextPeriodUnits'=>self::predict($m,$h,$s),'backtest'=>self::accuracy(array_slice($h,$n),$f)];}
   $c['facts']['models']=$out;$c['facts']['assumptions']='The history must be complete periods in one unit, with stockouts and promotions noted; sales are not automatically demand.';
  }
  if($c['action']==='review-forecast'){if($c['input']['forecastUnits']!==(int)$c['facts']['models'][$c['input']['model']]['nextPeriodUnits'])V::bad('invalid_input','The forecast must be the tested baseline of the chosen model.');$c['facts']['selected']=$c['input'];}
  if($c['action']==='close')$c['facts']['outcome']=self::accuracy([$c['input']['actualUnits']],[(int)$c['facts']['selected']['forecastUnits']]);
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];
  return [['rule'=>'forecast_due','result'=>!in_array($view['state'],['approved','closed'],true)&&strcmp(substr($now,0,10),(string)$d['reviewBy'])>0?'fail':'pass','reason'=>'forecast_deadline','detail'=>['reviewBy'=>$d['reviewBy']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
