<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\SustainabilityRecords;
use Alma\Growth\{V,Exact,RecordWorkflowStore};

/** Sustainability records (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 /** quantity × numerator ÷ denominator, exact, rounded half up (kernel decimal-string arithmetic). */
 public static function convert(int $quantity,int $numerator,int $denominator,string $unit):array{
  $n=Exact::mul((string)$quantity,$numerator);[$q]=Exact::div(Exact::add($n,intdiv($denominator,2)),$denominator);
  return ['numerator'=>$n,'denominator'=>(string)$denominator,'roundedUnits'=>$q,'unit'=>$unit,'policy'=>'nonnegative; round half up; no certification implied'];
 }
 protected function checkRecord(array $d,array $c,string $now):void{
  if(($d['unit']??null)!==($c['inputUnit']??null))V::bad('invalid_config','The factor’s input unit must be the measurement unit.');
  if(($d['methodRef']??null)!==($c['factorSource']??null))V::bad('invalid_config','The factor source must be the measurement method.');
  if(V::stamp($c['factorValidUntil'])<=V::stamp($now))V::bad('invalid_config','The factor is no longer valid.');
 }
 protected function onAction(array &$c):?string{
  if(V::stamp($c['config']['factorValidUntil'])<=V::stamp($c['now']))V::bad('invalid_state','The factor is no longer valid; record the measurement again with a current factor.');
  if($c['action']==='calculate'){$d=(array)$this->record($c['recordId'])['data'];$c['facts']['result']=self::convert((int)$d['quantity'],(int)$c['config']['factorNumerator'],(int)$c['config']['factorDenominator'],(string)$c['config']['outputUnit']);}
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if($view['state']==='approved')return [['rule'=>'factor_validity','result'=>'pass','reason'=>'approved']];
  return [['rule'=>'factor_validity','result'=>V::stamp($now)>V::stamp($view['config']['factorValidUntil'])?'fail':'pass','reason'=>'factor_valid_until','detail'=>['factorValidUntil'=>$view['config']['factorValidUntil']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
