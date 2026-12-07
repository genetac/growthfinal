<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Citations;
use Alma\Growth\{Queue,QueueStore,V};

/** Directory listings (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope. */
final class Store extends QueueStore {
 public function migrate():void{parent::migrate();$this->db->exec('CREATE TABLE IF NOT EXISTS citation_identity (tenant_id TEXT PRIMARY KEY, identity_json TEXT NOT NULL, confirmed_by TEXT NOT NULL, confirmed_at TEXT NOT NULL)');}
 /** The owner confirms the exact name, address and phone that every listing must match. */
 public function confirmIdentity(mixed $input,string $by,string $now):array{
  $v=V::onlyKeys(V::plain($input,'invalid_identity'),['name','address','phone'],'invalid_identity');
  $identity=['name'=>V::text($v['name']??null,200,'invalid_identity','Name'),'address'=>V::text($v['address']??null,300,'invalid_identity','Address'),'phone'=>V::optionalText($v['phone']??null,40,'invalid_identity')??''];
  $this->run('INSERT INTO citation_identity(tenant_id,identity_json,confirmed_by,confirmed_at) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET identity_json=excluded.identity_json,confirmed_by=excluded.confirmed_by,confirmed_at=excluded.confirmed_at',$this->tenant,V::json($identity),V::text($by,120),V::iso($now));
  return ['identity'=>$identity];
 }
 public function identity():?array{$r=$this->get('SELECT identity_json FROM citation_identity WHERE tenant_id=?',$this->tenant);return $r?json_decode($r['identity_json'],true):null;}
 private static function norm(mixed $v):string{return (string)preg_replace('/[^a-z0-9ąčęėįšųūž]+/u','',mb_strtolower($v===null?'':(is_string($v)?$v:V::json($v))));}
 /** A listing is verified only when its recorded details match the confirmed identity and evidence exists. */
 protected function beforeMove(array $item,string $to,array $data):void{
  if($to==='submitted'&&!$this->identity())V::bad('invalid_state','Confirm the business identity before submitting listings.');
  if($to==='verified'){
   $id=$this->identity();
   if(!V::truthy($data['evidence']??null)||!V::truthy($data['listingUrl']??null))V::bad('invalid_state','Record the listing link and evidence before verifying.');
   $checks=[['name',$data['listedName']??null,$id['name']],['address',$data['listedAddress']??null,$id['address']]];if($id['phone'])$checks[]=['phone',$data['listedPhone']??null,$id['phone']];
   $mismatched=array_map(fn($c)=>$c[0],array_values(array_filter($checks,fn($c)=>self::norm($c[1])!==self::norm($c[2]))));
   if($mismatched)V::bad('invalid_state','The listing does not match the confirmed '.implode(', ',$mismatched).'; mark it needs update instead.');
  }
 }
}
return Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['identity'=>fn($c,$p)=>['identity'=>$c['store']->identity()]],
 ['confirm-identity'=>fn($c,$b)=>$c['store']->confirmIdentity($b['identity']??null,$c['actor'],$c['now'])]);
