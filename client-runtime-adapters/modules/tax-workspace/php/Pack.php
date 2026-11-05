<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\TaxWorkspace;
use Alma\Growth\{V,RecordWorkflowStore};

/** Tax workspace (PHP twin of ../store.ts). Runs with $contract (contract.json) in scope. */
final class Store extends RecordWorkflowStore {
 protected function checkRecord(array $d,array $c,string $now):void{
  if(strcmp((string)$d['periodEnd'],(string)$d['periodStart'])<0)V::bad('invalid_record','The period ends before it starts.');
  if(strcmp((string)$d['dueDate'],(string)$d['periodEnd'])<0)V::bad('invalid_record','The filing is due before the period ends.');
  if(($c['qualifiedReviewerRef']??null)!==($d['reviewerId']??null))V::bad('invalid_config','The qualified reviewer must be the reviewer named on the obligation.');
 }
 protected function validateInput(string $action,array $i):array{
  if($action!=='record-filing')return $i;
  return ['filingReference'=>V::text($i['filingReference']??null,120,'invalid_input','The filing reference'),'filedAt'=>V::iso($i['filedAt']??null)];
 }
 protected function onAction(array &$c):?string{
  $r=$this->record($c['recordId']);$d=(array)$r['data'];
  if($c['action']==='review'&&$c['actor']!==($d['reviewerId']??null))V::bad('forbidden','Only the assigned qualified reviewer can review this obligation.');
  if($c['action']==='record-filing'){if(V::stamp($c['input']['filedAt'])>V::stamp($c['now']))V::bad('invalid_input','The filing time cannot be in the future.');$c['facts']['filing']=$c['input'];}
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $d=(array)$this->record($view['recordId'])['data'];$open=in_array($view['state'],['draft','prepared','reviewed'],true);
  return [['rule'=>'filing_due','result'=>$open&&strcmp(substr($now,0,10),(string)$d['dueDate'])>0?'fail':'pass','reason'=>'filing_deadline','detail'=>['dueDate'=>$d['dueDate'],'state'=>$view['state']]]];
 }
}
return Store::handlers(fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow'],$contract['records']));
