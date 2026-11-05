<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\TradeWatch;
use Alma\Growth\{V,RecordWorkflowStore};

/** Trade watch (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 public static function publicHttps(string $u):bool{
  if(preg_match('~^https://[^\s/?#@]+(?:[/?#]\S*)?$~i',$u)!==1)return false;
  $p=parse_url($u);return is_array($p)&&strtolower($p['scheme']??'')==='https'&&($p['host']??'')!==''&&!isset($p['user'])&&!isset($p['pass']);
 }
 protected function checkRecord(array $d,array $c,string $now):void{
  if(($c['jurisdiction']??null)!==($d['jurisdiction']??null))V::bad('invalid_config','The jurisdiction must match the observation.');
  if(substr((string)$c['observedAt'],0,10)!==$d['observedDate'])V::bad('invalid_config','The observation time must fall on the observed date (UTC).');
  if(!self::publicHttps((string)$c['sourceUrl']))V::bad('invalid_config','Give the public https address of the source, without a sign-in.');
 }
 protected function validateInput(string $action,array $i):array{
  if($action!=='assess-applicability')return $i;
  if(!is_bool($i['applicable']??null))V::bad('invalid_input','Say whether it applies to the business.');
  return ['applicable'=>$i['applicable'],'reason'=>V::text($i['reason']??null,1000,'invalid_input','A reason')];
 }
 private function fresh(array $c):bool{$age=V::stamp($c['now'])-V::stamp($c['config']['observedAt']);if($age<0)V::bad('invalid_state','The observation is in the future.');return $age<=(int)$c['config']['freshnessMinutes']*60000;}
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];
  if($c['action']==='expire'){if($this->fresh($c))V::bad('invalid_state','The observation is still current.');return null;}
  if(!$this->fresh($c))V::bad('invalid_state','The observation is stale; record a new one from the source.');
  if($c['action']==='assess-applicability'){if($c['actor']!==($d['reviewerId']??null))V::bad('forbidden','Only the assigned jurisdiction reviewer can assess this.');$c['facts']['applicability']=$c['input'];}
  return null;
 }
 protected function careRules(array $view,string $now):array{
  if($view['state']==='expired')return [['rule'=>'observation_freshness','result'=>'pass','reason'=>'expired']];
  return [['rule'=>'observation_freshness','result'=>V::stamp($now)-V::stamp($view['config']['observedAt'])>(int)$view['config']['freshnessMinutes']*60000?'fail':'pass','reason'=>'source_freshness','detail'=>['observedAt'=>$view['config']['observedAt'],'freshnessMinutes'=>$view['config']['freshnessMinutes']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
