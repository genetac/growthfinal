<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Spend budgets for the PHP client. Mirrors client-runtime-adapters/kernel/node/budget.ts: a monthly limit per scope,
 * atomic reservation (decided inside BEGIN IMMEDIATE), commit of the actual cost, release, expiry and owner overrides. */
class BudgetLedger extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS growth_budgets (tenant_id TEXT NOT NULL, scope TEXT NOT NULL, currency TEXT NOT NULL, monthly_limit_minor INTEGER NOT NULL, alert_bp INTEGER NOT NULL, paused INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,scope));
   CREATE TABLE IF NOT EXISTS growth_budget_reservations (tenant_id TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, month TEXT NOT NULL, reserved_minor INTEGER NOT NULL CHECK(reserved_minor>=0), actual_minor INTEGER,
    state TEXT NOT NULL CHECK(state IN ('reserved','committed','released')), reference TEXT, expires_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS growth_budget_month ON growth_budget_reservations(tenant_id,scope,month,state);
   CREATE TABLE IF NOT EXISTS growth_budget_overrides (tenant_id TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, month TEXT NOT NULL, extra_minor INTEGER NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
  self::appendOnly($this->db,'growth_budget_overrides');
 }
 private function scopeName(mixed $v):string{if(!is_string($v)||preg_match('/^[a-z][a-z0-9:_-]{1,80}$/',$v)!==1)V::bad('invalid_budget','Use a scope like web-chat:ai.');return $v;}
 public function setBudget(string $scope,mixed $input,mixed $expected):array{
  $s=$this->scopeName($scope);$in=is_array($input)?$input:[];$cur=Money::currency($in['currency']??null);$lim=Money::minor($in['monthlyLimitMinor']??null,'Monthly limit');$alert=V::whole($in['alertBasisPoints']??null,0,10000,'invalid_budget','Alert threshold');
  if(!is_bool($in['paused']??null))V::bad('invalid_budget','Paused must be true or false.');$paused=$in['paused'];
  return $this->tx(function()use($s,$cur,$lim,$alert,$paused,$expected){
   $old=$this->get('SELECT revision,currency FROM growth_budgets WHERE tenant_id=? AND scope=?',$this->tenant,$s);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The budget changed; reload.');
   if($old&&$old['currency']!==$cur&&$this->get('SELECT 1 FROM growth_budget_reservations WHERE tenant_id=? AND scope=? LIMIT 1',$this->tenant,$s))V::bad('invalid_state','A budget with spending cannot change currency.');
   if($old)$this->run('UPDATE growth_budgets SET currency=?,monthly_limit_minor=?,alert_bp=?,paused=?,revision=revision+1 WHERE tenant_id=? AND scope=?',$cur,$lim,$alert,$paused?1:0,$this->tenant,$s);
   else $this->run('INSERT INTO growth_budgets(tenant_id,scope,currency,monthly_limit_minor,alert_bp,paused,revision) VALUES(?,?,?,?,?,?,1)',$this->tenant,$s,$cur,$lim,$alert,$paused?1:0);
   return ['scope'=>$s,'revision'=>$expected+1];
  });
 }
 private function budget(string $scope):array{$r=$this->get('SELECT * FROM growth_budgets WHERE tenant_id=? AND scope=?',$this->tenant,$scope);if(!$r)V::bad('unavailable','No budget is set for '.$scope.'; costly actions stay off.');return $r;}
 private function expire(string $scope,string $at):void{$this->run("UPDATE growth_budget_reservations SET state='released',actual_minor=0,updated_at=? WHERE tenant_id=? AND scope=? AND state='reserved' AND expires_at<=?",$at,$this->tenant,$scope,$at);}
 private function used(string $scope,string $month):int{return (int)$this->get("SELECT coalesce(sum(CASE state WHEN 'reserved' THEN reserved_minor WHEN 'committed' THEN actual_minor ELSE 0 END),0) n FROM growth_budget_reservations WHERE tenant_id=? AND scope=? AND month=?",$this->tenant,$scope,$month)['n'];}
 private function allowance(string $scope,string $month,int $limit):int{return $limit+(int)$this->get('SELECT coalesce(sum(extra_minor),0) n FROM growth_budget_overrides WHERE tenant_id=? AND scope=? AND month=?',$this->tenant,$scope,$month)['n'];}
 /** Reserve before spending. Refused when paused or when the reservation would exceed this month's allowance. */
 public function reserve(string $scope,mixed $amountMinor,mixed $reference,string $now,mixed $holdMinutes=15):array{
  $s=$this->scopeName($scope);$amount=Money::minor($amountMinor,'Amount',1);$at=V::iso($now);$month=substr($at,0,7);$ref=V::text($reference,120,'invalid_budget','Reference');$hold=V::whole($holdMinutes,1,1440,'invalid_budget','Hold');
  return $this->tx(function()use($s,$amount,$at,$month,$ref,$hold,$now){
   $b=$this->budget($s);if((int)$b['paused'])V::bad('over_budget','Spending for '.$s.' is paused.');$this->expire($s,$at);
   $used=$this->used($s,$month);$allowed=$this->allowance($s,$month,(int)$b['monthly_limit_minor']);if($used+$amount>$allowed)V::bad('over_budget','This would exceed the monthly budget for '.$s.'.');
   $id=V::newId();$this->run("INSERT INTO growth_budget_reservations(tenant_id,id,scope,month,reserved_minor,state,reference,expires_at,created_at,updated_at) VALUES(?,?,?,?,?,'reserved',?,?,?,?)",$this->tenant,$id,$s,$month,$amount,$ref,V::isoMs(V::stamp($now)+$hold*60000),$at,$at);
   return ['reservationId'=>$id,'remainingMinor'=>$allowed-$used-$amount];
  });
 }
 /** Record the actual cost; an actual above the reservation is kept (never hidden) and counted. */
 public function commit(string $reservationId,mixed $actualMinor,string $now):array{
  $actual=Money::minor($actualMinor,'Actual cost');$at=V::iso($now);
  return $this->tx(function()use($reservationId,$actual,$at){
   $r=$this->get('SELECT * FROM growth_budget_reservations WHERE tenant_id=? AND id=?',$this->tenant,$reservationId);if(!$r)V::bad('not_found','Reservation not found.');
   if($r['state']==='committed')return ['state'=>'committed','changed'=>false];if($r['state']!=='reserved')V::bad('invalid_state','The reservation was released.');
   $this->run("UPDATE growth_budget_reservations SET state='committed',actual_minor=?,updated_at=? WHERE tenant_id=? AND id=?",$actual,$at,$this->tenant,$reservationId);
   return ['state'=>'committed','changed'=>true,'overReservation'=>$actual>(int)$r['reserved_minor']];
  });
 }
 public function release(string $reservationId,string $now):array{
  $at=V::iso($now);
  return $this->tx(function()use($reservationId,$at){
   $r=$this->get('SELECT state FROM growth_budget_reservations WHERE tenant_id=? AND id=?',$this->tenant,$reservationId);if(!$r)V::bad('not_found','Reservation not found.');
   if($r['state']!=='reserved')return ['state'=>$r['state'],'changed'=>false];
   $this->run("UPDATE growth_budget_reservations SET state='released',actual_minor=0,updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$reservationId);return ['state'=>'released','changed'=>true];
  });
 }
 /** Owner-approved extra allowance for one month, with a reason; recorded permanently. */
 public function override(string $scope,mixed $extraMinor,mixed $reason,string $by,string $now):array{
  $s=$this->scopeName($scope);$extra=Money::minor($extraMinor,'Extra',1);$why=V::text($reason,300,'invalid_budget','A reason');$who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($s,$extra,$why,$who,$at){$this->budget($s);$this->run('INSERT INTO growth_budget_overrides(tenant_id,id,scope,month,extra_minor,reason,at,by_actor) VALUES(?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$s,substr($at,0,7),$extra,$why,$at,$who);return ['scope'=>$s,'month'=>substr($at,0,7),'extraMinor'=>$extra];});
 }
 public function status(string $now):array{
  $at=V::iso($now);$month=substr($at,0,7);
  return array_map(function($b)use($at,$month){$s=$b['scope'];$this->tx(fn()=>$this->expire($s,$at));$used=$this->used($s,$month);$allowed=$this->allowance($s,$month,(int)$b['monthly_limit_minor']);
   return ['scope'=>$s,'currency'=>$b['currency'],'month'=>$month,'limitMinor'=>(int)$b['monthly_limit_minor'],'allowanceMinor'=>$allowed,'usedMinor'=>$used,'remainingMinor'=>max(0,$allowed-$used),'alert'=>$allowed>0&&$used*10000>=$allowed*(int)$b['alert_bp'],'paused'=>(bool)(int)$b['paused'],'revision'=>(int)$b['revision']];},
   $this->all('SELECT * FROM growth_budgets WHERE tenant_id=? ORDER BY scope',$this->tenant));
 }
 public function history(mixed $scope):array{
  $s=$this->scopeName($scope);
  return ['reservations'=>array_map(fn($r)=>['id'=>$r['id'],'month'=>$r['month'],'reservedMinor'=>(int)$r['reserved_minor'],'actualMinor'=>$r['actual_minor']===null?null:(int)$r['actual_minor'],'state'=>$r['state'],'reference'=>$r['reference']?:null,'at'=>$r['created_at']],$this->all('SELECT id,month,reserved_minor,actual_minor,state,reference,created_at FROM growth_budget_reservations WHERE tenant_id=? AND scope=? ORDER BY created_at DESC LIMIT 500',$this->tenant,$s)),
   'overrides'=>array_map(fn($o)=>['month'=>$o['month'],'extraMinor'=>(int)$o['extra_minor'],'reason'=>$o['reason'],'at'=>$o['at'],'by'=>$o['by_actor']],$this->all('SELECT month,extra_minor,reason,at,by_actor FROM growth_budget_overrides WHERE tenant_id=? AND scope=? ORDER BY at DESC',$this->tenant,$s))];
 }
}
