<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Expenses;
use Alma\Growth\{Money,Queue,QueueStore,V};

/** Expense claims (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 /** Versioned read view for budgets (spend-control), as in ../store.ts. */
 public function migrate():void{parent::migrate();$this->db->exec("DROP VIEW IF EXISTS growth_expense_claims_v1; CREATE VIEW growth_expense_claims_v1 AS SELECT tenant_id, id claim_id, state, json_extract(data_json,'\$.amountMinor') amount_minor, json_extract(data_json,'\$.currency') currency, json_extract(data_json,'\$.spentOn') spent_on FROM work_items WHERE kind='expense' AND erased=0;");}
 protected function beforeSave(array &$data,?array $existing,array &$input,?string $now=null):void{
  $data['currency']=Money::currency($data['currency']??null);$other=fn($i)=>$i['id']!==($existing['id']??null);
  $same=array_filter($this->list(['limit'=>500]),fn($i)=>$other($i)&&$i['state']!=='rejected'&&($i['data']['vendor']??null)===($data['vendor']??null)&&($i['data']['amountMinor']??null)===($data['amountMinor']??null)&&($i['data']['spentOn']??null)===($data['spentOn']??null)&&($i['data']['currency']??null)===$data['currency']);
  $receipt=V::truthy($data['receiptRef']??null)?array_filter($this->list(['limit'=>500]),fn($i)=>$other($i)&&($i['data']['receiptRef']??null)===$data['receiptRef']):[];
  if(($same||$receipt)&&($data['confirmDuplicate']??null)!==true)V::bad('conflict','A claim with the same vendor, amount and date or receipt already exists. Confirm it is not a duplicate to continue.');
 }
 /** Approval totals by state and currency, for the owner's review. */
 public function summary():array|\stdClass{$out=[];foreach($this->list(['limit'=>500]) as $i){$c=V::field((array)$i['data'],'currency');$out[$i['state']][$c]=($out[$i['state']][$c]??0)+(int)($i['data']['amountMinor']??0);}return $out?:new \stdClass;}
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['summary'=>fn($c,$p)=>['totals'=>$c['store']->summary()]]);
