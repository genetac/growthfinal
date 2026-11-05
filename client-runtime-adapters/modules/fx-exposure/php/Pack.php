<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\FxExposure;
use Alma\Growth\{V,Money,RecordWorkflowStore};

/** Exact integer arithmetic on decimal strings for C05, so PHP gives Node's BigInt result without bcmath or GMP. */
final class Exact {
 private const MAX_SAFE=9007199254740991;
 /** Non-negative decimal string times a non-negative int up to 1e9. */
 public static function mul(string $a,int $b):string{
  $out='';$carry=0;for($i=strlen($a)-1;$i>=0;$i--){$p=(int)$a[$i]*$b+$carry;$out=($p%10).$out;$carry=intdiv($p,10);}
  while($carry>0){$out=($carry%10).$out;$carry=intdiv($carry,10);}return ltrim($out,'0')?:'0';
 }
 /** Non-negative decimal string divided by an int up to 1e12: [quotient string, remainder]. */
 public static function div(string $a,int $d):array{
  $q='';$r=0;for($i=0;$i<strlen($a);$i++){$r=$r*10+(int)$a[$i];$q.=intdiv($r,$d);$r%=$d;}return [ltrim($q,'0')?:'0',$r];
 }
 /** C05: source × denominator × 10^targetExponent ÷ (numerator × 10^sourceExponent), half away from zero. */
 public static function convert(array $i):array{
  $src=(int)$i['sourceMinor'];$n=self::mul((string)abs($src),(int)$i['rateDenominator']).str_repeat('0',(int)$i['targetExponent']);
  $d=(int)$i['rateNumerator']*(10**(int)$i['sourceExponent']);[$q,$r]=self::div($n,$d);
  if(strlen($q)>16||(int)$q+($r*2>=$d?1:0)>self::MAX_SAFE)V::bad('invalid_amount','The converted amount is too large.');
  $m=(int)$q+($r*2>=$d?1:0);if($src<0)$m=-$m;
  return ['sourceCurrency'=>$i['sourceCurrency'],'targetCurrency'=>$i['targetCurrency'],'targetMinor'=>$m,'rateDirection'=>'source major units per target major unit','quality'=>'scenario'];
 }
}
/** FX exposure (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if($d['sourceCurrency']===$d['targetCurrency'])V::bad('invalid_record','The two currencies must differ.');
  if(($c['sourceExponent']??null)!==Money::exponent($d['sourceCurrency'])||($c['targetExponent']??null)!==Money::exponent($d['targetCurrency']))V::bad('invalid_config','The decimals must match the currencies.');
 }
 protected function validateInput(string $action,array $i):array{
  if($action!=='record-outcome')return $i;
  return ['actualTargetMinor'=>V::whole($i['actualTargetMinor']??null,-10_000_000_000_000,10_000_000_000_000,'invalid_amount','The actual home amount')];
 }
 private function fresh(array $config,string $now):bool{
  $age=V::stamp($now)-V::stamp($config['rateObservedAt']);
  if($age<0)V::bad('invalid_state','The rate observation is in the future.');
  return $age<=(int)$config['maxRateAgeMinutes']*60000;
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];
  if(($c['action']==='review'||$c['action']==='approve-plan')&&!$this->fresh($c['config'],$c['now']))V::bad('invalid_state','The exchange rate is stale; start a new exposure with a fresh rate.');
  if($c['action']==='review')$c['facts']['estimate']=Exact::convert($d+['sourceExponent'=>$c['config']['sourceExponent'],'targetExponent'=>$c['config']['targetExponent']]);
  if($c['action']==='record-outcome'){$c['facts']['actualTargetMinor']=$c['input']['actualTargetMinor'];$c['facts']['varianceMinor']=$c['input']['actualTargetMinor']-(int)$c['facts']['estimate']['targetMinor'];}
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if(!in_array($view['state'],['draft','reviewed'],true))return [['rule'=>'rate_age','result'=>'pass','reason'=>'rate_used']];
  $age=V::stamp($now)-V::stamp($view['config']['rateObservedAt']);
  return [['rule'=>'rate_age','result'=>$age>(int)$view['config']['maxRateAgeMinutes']*60000?'fail':'pass','reason'=>'rate_freshness','detail'=>['rateObservedAt'=>$view['config']['rateObservedAt'],'maxRateAgeMinutes'=>$view['config']['maxRateAgeMinutes']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
