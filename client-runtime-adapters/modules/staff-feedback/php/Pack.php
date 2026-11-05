<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\StaffFeedback;
use Alma\Growth\{V,RecordFields,RecordWorkflowStore};

/** Staff feedback (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 private const TOTALS=['key'=>'totals','label'=>'Totals','kind'=>'rows','max'=>100,'columns'=>[['key'=>'questionId','label'=>'Question','kind'=>'text','max'=>120],['key'=>'sum','label'=>'Sum of ratings','kind'=>'whole','min'=>0,'max'=>5000000],['key'=>'respondents','label'=>'Respondents','kind'=>'whole','min'=>1,'max'=>1000000]]];
 protected function initialFacts(array $d,array $c,string $now):array{return ['collectionMode'=>'aggregate-only','anonymityClaim'=>'No individual responses are accepted; the collecting tool must be reviewed separately.'];}
 protected function validateInput(string $action,array $i):array{
  if($action!=='record-aggregate')return $i;
  return ['participants'=>V::whole($i['participants']??null,1,1000000,'invalid_input','The number of participants'),'totals'=>RecordFields::value(self::TOTALS,$i['totals']??null,'invalid_input')];
 }
 protected function onAction(array &$c):?string{
  if($c['action']!=='record-aggregate')return null;
  $d=(array)$this->record($c['recordId'])['data'];$min=(int)$d['minimumGroupSize'];$qs=$c['config']['questionRefs'];$t=$c['input']['totals'];$n=$c['input']['participants'];
  if($n<$min)V::bad('invalid_input','The group is smaller than the minimum size, so its results are not shown.');
  $bad=count($t)!==count($qs);foreach($t as $x)if(!in_array($x['questionId'],$qs,true))$bad=true;
  if($bad)V::bad('invalid_input','Give one total for every question of the survey.');
  foreach($t as $x){
   if($x['respondents']<$min||$x['respondents']>$n)V::bad('invalid_input','A question has fewer respondents than the minimum group size, or more than took part.');
   if($x['sum']<$x['respondents']||$x['sum']>5*$x['respondents'])V::bad('invalid_input','A total is outside the 1–5 rating range.');
  }
  $c['facts']['aggregate']=['participants'=>$n,'totals'=>array_map(fn($x)=>$x+['averageHundredths'=>(int)round($x['sum']*100/$x['respondents'])],$t)];
  return null;
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
