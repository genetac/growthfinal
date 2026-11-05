<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\SpendControl;
use Alma\Growth\{V,RecordWorkflowStore};

/** Spend control (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 /** C06, as spendPosition in ../store.ts. */
 public static function position(array $d,array $f):array{
  $commit=(int)$d['commitmentsMinor'];foreach((array)($f['commitments']??[]) as $x){$x=(array)$x;if($x['state']==='active')$commit+=(int)($x['remainingMinor']??$x['amountMinor']);}
  $exp=(int)$d['actualMinor'];foreach((array)($f['expenses']??[]) as $x)$exp+=(int)((array)$x)['amountMinor'];
  $cred=0;foreach((array)($f['creditNotes']??[]) as $x)$cred+=(int)((array)$x)['amountMinor'];
  if($cred>$exp)V::bad('invalid_state','Credits exceed the recorded expenses.');
  return ['currency'=>$d['currency'],'availableMinor'=>(int)$d['budgetMinor']-($exp-$cred)-$commit,'actualMinor'=>$exp-$cred,'commitmentsMinor'=>$commit];
 }
 private static function amount(mixed $v):int{return V::whole($v,1,1000000000000,'invalid_amount','The amount');}
 private static function ref(mixed $v,string $l):string{return V::text($v,120,'invalid_input',$l);}
 protected function initialFacts(array $d,array $c,string $now):array{return ['commitments'=>new \stdClass,'expenses'=>new \stdClass];}
 protected function validateInput(string $action,array $i):array{
  if($action==='reserve'||$action==='increase-reservation')return ['commitmentId'=>self::ref($i['commitmentId']??null,'The commitment'),'amountMinor'=>self::amount($i['amountMinor']??null)];
  if($action==='release')return ['commitmentId'=>self::ref($i['commitmentId']??null,'The commitment')];
  if($action==='record-expense'||$action==='invoice-part')return ['commitmentId'=>self::ref($i['commitmentId']??null,'The commitment'),'expenseId'=>self::ref($i['expenseId']??null,'The expense'),'amountMinor'=>self::amount($i['amountMinor']??null)];
  if($action==='record-credit')return ['creditId'=>self::ref($i['creditId']??null,'The credit note'),'expenseId'=>self::ref($i['expenseId']??null,'The expense'),'amountMinor'=>self::amount($i['amountMinor']??null)];
  if($action==='reopen')return ['reason'=>V::text($i['reason']??null,500,'invalid_input','A reason')];
  return $i;
 }
 private function checkClaim(string $id,int $amount,string $currency):string{
  if(!$this->integration('expenses','growth_expense_claims_v1'))return 'manual';
  $c=$this->get('SELECT state,amount_minor,currency FROM growth_expense_claims_v1 WHERE tenant_id=? AND claim_id=?',$this->tenant,$id);
  if(!$c||!in_array($c['state'],['approved','reimbursed'],true)||(int)$c['amount_minor']!==$amount||$c['currency']!==$currency)V::bad('invalid_input','The expense must be an approved claim in the expenses module with the same amount and currency.');
  return 'expenses';
 }
 protected function onAction(array &$c):?string{
  $d=(array)$this->record($c['recordId'])['data'];$f=&$c['facts'];$i=$c['input'];
  $f['commitments']=array_map(fn($x)=>(array)$x,(array)($f['commitments']??[]));$f['expenses']=array_map(fn($x)=>(array)$x,(array)($f['expenses']??[]));
  if(isset($f['creditNotes']))$f['creditNotes']=array_map(fn($x)=>(array)$x,(array)$f['creditNotes']);
  $pos=fn()=>self::position($d,$f);$cid=(string)($i['commitmentId']??'');
  $active=function()use(&$f,$cid){if((($f['commitments'][$cid]??[])['state']??null)!=='active')V::bad('invalid_state','This commitment is not active.');};
  if($c['action']==='reserve'){
   if(array_key_exists($cid,$f['commitments']))V::bad('conflict','This commitment is already recorded.');
   if(count($f['commitments'])>=1000)V::bad('invalid_state','The budget holds at most 1000 commitments.');
   if($pos()['availableMinor']<$i['amountMinor'])V::bad('invalid_state','The budget does not have enough left for this commitment.');
   $f['commitments'][$cid]=['amountMinor'=>$i['amountMinor'],'state'=>'active'];
  }
  if($c['action']==='release'){$active();$f['commitments'][$cid]['state']='released';}
  if($c['action']==='increase-reservation'){$active();if($i['amountMinor']>$pos()['availableMinor'])V::bad('invalid_state','The budget does not have enough left for this increase.');
   $p=$f['commitments'][$cid];$f['commitments'][$cid]['remainingMinor']=($p['remainingMinor']??$p['amountMinor'])+$i['amountMinor'];$f['commitments'][$cid]['amountMinor']=$p['amountMinor']+$i['amountMinor'];}
  if($c['action']==='record-expense'||$c['action']==='invoice-part'){
   $active();$p=$f['commitments'][$cid];$remaining=$p['remainingMinor']??$p['amountMinor'];$a=$i['amountMinor'];$eid=(string)$i['expenseId'];
   if(array_key_exists($eid,$f['expenses']))V::bad('conflict','This expense is already recorded.');
   if(count($f['expenses'])>=1000)V::bad('invalid_state','The budget holds at most 1000 expenses.');
   if($a>$remaining)V::bad('invalid_input','The expense is more than what remains of the commitment.');
   if($c['action']==='record-expense'&&$a>$pos()['availableMinor']+$remaining)V::bad('invalid_state','The budget does not have enough left for this expense.');
   $source=$this->checkClaim($eid,$a,(string)$d['currency']);
   if($c['action']==='record-expense')$f['commitments'][$cid]['state']='invoiced';else{$f['commitments'][$cid]['remainingMinor']=$remaining-$a;if($remaining===$a)$f['commitments'][$cid]['state']='invoiced';}
   $f['expenses'][$eid]=['amountMinor'=>$a,'commitmentId'=>$cid]+($source==='expenses'?['source'=>$source]:[]);
  }
  if($c['action']==='record-credit'){
   $eid=(string)$i['expenseId'];$e=$f['expenses'][$eid]??null;if(!$e)V::bad('invalid_input','This expense is not recorded on the budget.');
   $credits=$f['creditNotes']??[];$crid=(string)$i['creditId'];
   if(array_key_exists($crid,$credits))V::bad('conflict','This credit note is already recorded.');
   if(count($credits)>=1000)V::bad('invalid_state','The budget holds at most 1000 credit notes.');
   $before=0;foreach($credits as $x)if($x['expenseId']===$eid)$before+=$x['amountMinor'];
   if($before+$i['amountMinor']>$e['amountMinor'])V::bad('invalid_input','Credits cannot exceed the expense.');
   $credits[$crid]=['expenseId'=>$eid,'amountMinor'=>$i['amountMinor']];$f['creditNotes']=$credits;
  }
  if($c['action']==='submit-close'){
   foreach($f['commitments'] as $x)if($x['state']==='active')V::bad('invalid_state','Release or invoice every active commitment first.');
   if((int)$d['commitmentsMinor']!==0)V::bad('invalid_state','Opening commitments must be settled in a new budget.');
   $f['position']=$pos();
  }
  if($c['action']==='approve-close'&&$f['position']['availableMinor']<0)V::bad('invalid_state','An overspent budget needs a reviewed new budget before closing.');
  if($c['action']==='reopen'){$cp=$f['closedPeriods']??[];$cp[]=['at'=>$c['now'],'position'=>$f['position']??null,'reason'=>$i['reason']];$f['closedPeriods']=$cp;unset($f['position']);}
  foreach(['commitments','expenses','creditNotes'] as $k)if(isset($f[$k]))$f[$k]=(object)$f[$k];
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$p=self::position($d,$view['facts']);
  return [['rule'=>'over_budget','result'=>$p['availableMinor']<0?'fail':'pass','reason'=>'budget_position','detail'=>$p],
   ['rule'=>'period_end','result'=>$view['state']==='open'&&strcmp(substr($now,0,10),(string)$d['periodEnd'])>0?'fail':'pass','reason'=>'close_after_period','detail'=>['periodEnd'=>$d['periodEnd']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
