<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Memberships;
use Alma\Growth\{ScopedStore,Time,V};

/** Memberships (PHP twin of ../store.ts and ../api.ts): plans, members, terms, pause/resume, cancellation and a visits ledger, with
 * the same versioned view growth_member_entitlements_v1 for other packs. No gateway or billing is required. */
final class Store extends ScopedStore {
 /** Plan JSON in Node's key order; an absent note is left out, as JSON.stringify drops undefined. */
 private static function plan(mixed $v):array{
  $p=V::onlyKeys(V::plain($v,'invalid_plan'),['title','kind','visits','durationDays','active','notes'],'invalid_plan');$kind=V::oneOf($p['kind']??null,['unlimited','visits'],'invalid_plan','Plan kind');
  if(!is_bool($p['active']??null))V::bad('invalid_plan','Active must be true or false.');
  $o=['title'=>V::text($p['title']??null,120,'invalid_plan','Title'),'kind'=>$kind];if($kind==='visits')$o['visits']=V::whole($p['visits']??null,1,10000,'invalid_plan','Visits');
  $o['durationDays']=V::whole($p['durationDays']??null,1,3660,'invalid_plan','Duration');$o['active']=$p['active'];$n=V::optionalText($p['notes']??null,1000,'invalid_plan');if($n!==null)$o['notes']=$n;return $o;
 }
 private static function days(string $a,string $b):int{return (int)round((V::stamp($b.'T00:00:00Z')-V::stamp($a.'T00:00:00Z'))/86400000);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS membership_plans (tenant_id TEXT NOT NULL, id TEXT NOT NULL, plan_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS members (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT, email TEXT, phone TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS members_email ON members(tenant_id,email) WHERE email IS NOT NULL;
   CREATE TABLE IF NOT EXISTS memberships (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, member_id TEXT NOT NULL, plan_id TEXT NOT NULL, plan_snapshot TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('active','paused','cancelled')), starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, paused_on TEXT,
    revision INTEGER NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, CHECK(ends_on>=starts_on), PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS memberships_member ON memberships(tenant_id,member_id);
   CREATE TABLE IF NOT EXISTS membership_visits (tenant_id TEXT NOT NULL, id TEXT NOT NULL, membership_id TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL, reference TEXT, on_date TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS membership_events (tenant_id TEXT NOT NULL, membership_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,membership_id,seq));
   DROP VIEW IF EXISTS growth_member_entitlements_v1;
   CREATE VIEW growth_member_entitlements_v1 AS SELECT m.tenant_id, m.id membership_id, m.member_id, lower(p.email) email, m.state, m.starts_on, m.ends_on,
     json_extract(m.plan_snapshot,'$.kind') plan_kind, json_extract(m.plan_snapshot,'$.title') plan_title,
     CASE WHEN json_extract(m.plan_snapshot,'$.kind')='visits' THEN json_extract(m.plan_snapshot,'$.visits')+coalesce((SELECT sum(v.delta) FROM membership_visits v WHERE v.tenant_id=m.tenant_id AND v.membership_id=m.id),0) END visits_left
    FROM memberships m JOIN members p ON p.tenant_id=m.tenant_id AND p.id=m.member_id WHERE p.erased=0;");
  self::appendOnly($this->db,'membership_visits');self::appendOnly($this->db,'membership_events');
 }
 private function event(string $id,string $event,string $by,string $at,?string $detail=null):void{$seq=(int)$this->get('SELECT coalesce(max(seq),0)+1 n FROM membership_events WHERE tenant_id=? AND membership_id=?',$this->tenant,$id)['n'];$this->run('INSERT INTO membership_events(tenant_id,membership_id,seq,event,detail,at,by_actor) VALUES(?,?,?,?,?,?,?)',$this->tenant,$id,$seq,$event,$detail,$at,$by);}
 public function savePlan(string $planId,mixed $input,mixed $expected,string $now):array{
  V::id($planId);$p=self::plan($input);$at=V::iso($now);
  return $this->tx(function()use($planId,$p,$expected,$at){$old=$this->get('SELECT revision FROM membership_plans WHERE tenant_id=? AND id=?',$this->tenant,$planId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The plan changed; reload it.');
   if($old)$this->run('UPDATE membership_plans SET plan_json=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',V::json($p),$at,$this->tenant,$planId);else $this->run('INSERT INTO membership_plans(tenant_id,id,plan_json,revision,updated_at) VALUES(?,?,?,1,?)',$this->tenant,$planId,V::json($p),$at);
   return ['id'=>$planId,'revision'=>$expected+1];});
 }
 public function plans():array{return array_map(fn($r)=>['id'=>$r['id'],'revision'=>(int)$r['revision']]+json_decode($r['plan_json'],true),$this->all('SELECT id,plan_json,revision FROM membership_plans WHERE tenant_id=? ORDER BY id',$this->tenant));}
 /** Add a member and start a membership in one step; staff record the payment outside this module. */
 public function enrol(mixed $input,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$v=V::onlyKeys(V::plain($input,'invalid_member'),['name','email','phone','planId','startsOn','requestKey'],'invalid_member');
  $name=V::text($v['name']??null,120,'invalid_member','Name');$email=V::optionalText($v['email']??null,254,'invalid_member');if($email&&!V::isEmail($email))V::bad('invalid_member','The email is invalid.');
  $phone=V::optionalText($v['phone']??null,40,'invalid_member');if(!V::isDate($v['startsOn']??null))V::bad('invalid_member','The start date is invalid.');
  return $this->command('memberships:enrol',V::field($v,'requestKey'),$v,$now,function()use($v,$name,$email,$phone,$at,$who){
   $pr=$this->get('SELECT plan_json FROM membership_plans WHERE tenant_id=? AND id=?',$this->tenant,V::id($v['planId']??null));if(!$pr)V::bad('not_found','Plan not found.');
   $p=json_decode($pr['plan_json'],true);if(!$p['active'])V::bad('invalid_state','The plan is not offered.');
   $member=$email?$this->get('SELECT id FROM members WHERE tenant_id=? AND email=? AND erased=0',$this->tenant,mb_strtolower($email)):null;
   $memberId=$member?$member['id']:V::newId();if(!$member)$this->run('INSERT INTO members(tenant_id,id,name,email,phone,revision,created_at) VALUES(?,?,?,?,?,1,?)',$this->tenant,$memberId,$name,$email===null?null:mb_strtolower($email),$phone,$at);
   $id=V::newId();$startsOn=$v['startsOn'];$endsOn=Time::addDays($startsOn,$p['durationDays']-1);
   $this->run("INSERT INTO memberships(tenant_id,id,member_id,plan_id,plan_snapshot,state,starts_on,ends_on,revision,updated_at,updated_by) VALUES(?,?,?,?,?,'active',?,?,1,?,?)",$this->tenant,$id,$memberId,$v['planId'],V::json($p),$startsOn,$endsOn,$at,$who);
   $this->event($id,'enrolled',$who,$at,$v['planId']);return ['membershipId'=>$id,'memberId'=>$memberId,'startsOn'=>$startsOn,'endsOn'=>$endsOn];
  });
 }
 private function row(mixed $id):array{$r=$this->get('SELECT * FROM memberships WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Membership not found.');return $r;}
 private function rev(array $r,mixed $expected):void{if((int)$r['revision']!==$expected)V::bad('stale_revision','The membership changed; reload it.');}
 /** Status on a given local date: expiry is computed, never a stored flag that can drift. */
 public function status(array $r,string $date):string{
  if($r['state']==='cancelled')return 'cancelled';if($r['state']==='paused')return 'paused';if($date<$r['starts_on'])return 'upcoming';if($date>$r['ends_on'])return 'expired';
  $p=json_decode($r['plan_snapshot'],true);if($p['kind']==='visits'&&$this->visitsLeft($r['id'],$p)<=0)return 'used_up';return 'active';
 }
 private function visitsLeft(string $id,array $p):int{return (int)($p['visits']??0)+(int)$this->get('SELECT coalesce(sum(delta),0) n FROM membership_visits WHERE tenant_id=? AND membership_id=?',$this->tenant,$id)['n'];}
 public function renew(string $id,mixed $extraDays,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$n=V::whole($extraDays,1,3660,'invalid_request','Days');$today=substr($at,0,10);
  return $this->tx(function()use($id,$expected,$n,$today,$at,$who){$r=$this->row($id);$this->rev($r,$expected);if($r['state']==='cancelled')V::bad('invalid_state','A cancelled membership cannot be renewed; enrol again.');
   $from=$r['ends_on']<$today?Time::addDays($today,-1):$r['ends_on'];$ends=Time::addDays($from,$n);
   $this->run('UPDATE memberships SET ends_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$ends,$at,$who,$this->tenant,$id);$this->event($id,'renewed',$who,$at,$ends);return ['endsOn'=>$ends,'revision'=>$expected+1];});
 }
 /** Pausing stops use; resuming extends the end date by the paused days. */
 public function pause(string $id,string $on,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);if(!V::isDate($on))V::bad('invalid_request','The date is invalid.');
  return $this->tx(function()use($id,$on,$expected,$at,$who){$r=$this->row($id);$this->rev($r,$expected);if($r['state']!=='active')V::bad('invalid_state','Only an active membership can be paused.');if($on<$r['starts_on']||$on>$r['ends_on'])V::bad('invalid_request','Pause within the membership term.');
   $this->run("UPDATE memberships SET state='paused',paused_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$on,$at,$who,$this->tenant,$id);$this->event($id,'paused',$who,$at,$on);return ['revision'=>$expected+1];});
 }
 public function resume(string $id,string $on,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);if(!V::isDate($on))V::bad('invalid_request','The date is invalid.');
  return $this->tx(function()use($id,$on,$expected,$at,$who){$r=$this->row($id);$this->rev($r,$expected);if($r['state']!=='paused')V::bad('invalid_state','The membership is not paused.');if($on<$r['paused_on'])V::bad('invalid_request','Resume after the pause started.');
   $ends=Time::addDays($r['ends_on'],self::days($r['paused_on'],$on));
   $this->run("UPDATE memberships SET state='active',paused_on=NULL,ends_on=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$ends,$at,$who,$this->tenant,$id);$this->event($id,'resumed',$who,$at,$on.'→'.$ends);return ['endsOn'=>$ends,'revision'=>$expected+1];});
 }
 public function cancel(string $id,string $reason,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$why=V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($id,$expected,$why,$at,$who){$r=$this->row($id);$this->rev($r,$expected);if($r['state']==='cancelled')return ['changed'=>false];
   $this->run("UPDATE memberships SET state='cancelled',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$id);$this->event($id,'cancelled',$who,$at,$why);return ['changed'=>true,'revision'=>$expected+1];});
 }
 /** Use one visit. Eligibility is checked at the moment of use; a retried key uses one visit. */
 public function useVisit(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$on=$in['onDate']??null;if(!V::isDate($on))V::bad('invalid_request','The date is invalid.');$ref=V::optionalText($in['reference']??null,120);
  return $this->command('memberships:visit',$in['requestKey']??null,$in,$now,function()use($in,$on,$ref,$at,$who){
   $r=$this->row($in['membershipId']??null);$state=$this->status($r,$on);if($state!=='active')V::bad('invalid_state','The membership is '.preg_replace('/_/',' ',$state,1).'.');
   $p=json_decode($r['plan_snapshot'],true);
   $this->run('INSERT INTO membership_visits(tenant_id,id,membership_id,delta,reason,reference,on_date,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$r['id'],$p['kind']==='visits'?-1:0,'visit',$ref,$on,$at,$who);
   return ['visitsLeft'=>$p['kind']==='visits'?$this->visitsLeft($r['id'],$p):null];
  });
 }
 /** A correction adds visits back with a reason; history is never edited. */
 public function adjustVisits(string $membershipId,mixed $delta,string $reason,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$d=V::whole($delta,-1000,1000,'invalid_request','Change');if($d===0)V::bad('invalid_request','The change cannot be zero.');$why=V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($membershipId,$d,$why,$at,$who){$r=$this->row($membershipId);$p=json_decode($r['plan_snapshot'],true);if($p['kind']!=='visits')V::bad('invalid_state','Only visit plans have a balance.');
   if($this->visitsLeft($membershipId,$p)+$d<0)V::bad('insufficient','The balance cannot go below zero.');
   $this->run("INSERT INTO membership_visits(tenant_id,id,membership_id,delta,reason,reference,on_date,at,by_actor) VALUES(?,?,?,?,'correction',?,?,?,?)",$this->tenant,V::newId(),$membershipId,$d,$why,substr($at,0,10),$at,$who);return ['visitsLeft'=>$this->visitsLeft($membershipId,$p)];});
 }
 public function list(string $onDate):array{
  if(!V::isDate($onDate))V::bad('invalid_request','Choose a date.');
  return array_map(function($r)use($onDate){$p=json_decode($r['plan_snapshot'],true);
   return ['id'=>$r['id'],'memberId'=>$r['member_id'],'name'=>$r['name'],'email'=>$r['email']?:null,'plan'=>$p['title'],'status'=>$this->status($r,$onDate),'startsOn'=>$r['starts_on'],'endsOn'=>$r['ends_on'],'visitsLeft'=>$p['kind']==='visits'?$this->visitsLeft($r['id'],$p):null,'revision'=>(int)$r['revision']];},
   $this->all('SELECT m.*,p.name,p.email FROM memberships m JOIN members p ON p.tenant_id=m.tenant_id AND p.id=m.member_id WHERE m.tenant_id=? AND p.erased=0 ORDER BY m.ends_on LIMIT 1000',$this->tenant));
 }
 public function history(string $id):array{$this->row($id);return ['events'=>array_map(fn($e)=>['seq'=>(int)$e['seq'],'event'=>$e['event'],'detail'=>$e['detail']?:null,'at'=>$e['at'],'by'=>$e['by_actor']],$this->all('SELECT seq,event,detail,at,by_actor FROM membership_events WHERE tenant_id=? AND membership_id=? ORDER BY seq',$this->tenant,$id)),
  'visits'=>array_map(fn($v)=>['delta'=>(int)$v['delta'],'reason'=>$v['reason'],'reference'=>$v['reference']?:null,'onDate'=>$v['on_date']],$this->all('SELECT delta,reason,reference,on_date FROM membership_visits WHERE tenant_id=? AND membership_id=? ORDER BY at,rowid',$this->tenant,$id))];}
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));$m=$this->get('SELECT * FROM members WHERE tenant_id=? AND email=? AND erased=0',$this->tenant,$e);if(!$m)return ['member'=>null,'memberships'=>[]];
  return ['member'=>['id'=>$m['id'],'name'=>$m['name'],'email'=>$m['email'],'phone'=>$m['phone']?:null],'memberships'=>array_map(fn($r)=>['id'=>$r['id']]+$this->history($r['id']),$this->all('SELECT id FROM memberships WHERE tenant_id=? AND member_id=?',$this->tenant,$m['id']))];}
 /** Erasure removes the person's details; membership terms and visit counts stay without identity. */
 public function eraseMember(string $email,string $by,string $now):array{
  V::actor($by);V::iso($now);$e=mb_strtolower(V::text($email,254));
  return $this->tx(function()use($e){$m=$this->get('SELECT id FROM members WHERE tenant_id=? AND email=? AND erased=0',$this->tenant,$e);if(!$m)return ['erased'=>false];
   $this->run("UPDATE members SET name='[erased]',email=NULL,phone=NULL,erased=1,revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$m['id']);
   $this->run("UPDATE memberships SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND member_id=? AND state<>'cancelled'",$this->tenant,$m['id']);return ['erased'=>true];});
 }
}
$today=fn(string $now,array $p)=>($p['date']??'')?:substr($now,0,10);
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'list'=>fn($c,$p)=>['memberships'=>$c['store']->list($today($c['now'],$p))],'plans'=>fn($c,$p)=>['plans'=>$c['store']->plans()],
  'history'=>fn($c,$p)=>$c['store']->history((string)($p['id']??'')),'export'=>fn($c,$p)=>$c['store']->exportFor((string)($p['email']??'')),
 ],
 'commands'=>[
  'save-plan'=>fn($c,$b)=>$c['store']->savePlan(V::field($b,'id'),$b['plan']??null,$b['revision']??null,$c['now']),
  'enrol'=>function($c,$b){unset($b['action']);return $c['store']->enrol($b,$c['actor'],$c['now']);},
  'renew'=>fn($c,$b)=>$c['store']->renew(V::field($b,'id'),$b['days']??null,$b['revision']??null,$c['actor'],$c['now']),
  'pause'=>fn($c,$b)=>$c['store']->pause(V::field($b,'id'),V::field($b,'on'),$b['revision']??null,$c['actor'],$c['now']),
  'resume'=>fn($c,$b)=>$c['store']->resume(V::field($b,'id'),V::field($b,'on'),$b['revision']??null,$c['actor'],$c['now']),
  'cancel'=>fn($c,$b)=>$c['store']->cancel(V::field($b,'id'),V::field($b,'reason'),$b['revision']??null,$c['actor'],$c['now']),
  'use-visit'=>fn($c,$b)=>$c['store']->useVisit($b,$c['actor'],$c['now']),
  'adjust-visits'=>fn($c,$b)=>$c['store']->adjustVisits(V::field($b,'membershipId'),$b['delta']??null,V::field($b,'reason'),$c['actor'],$c['now']),
  'erase-member'=>fn($c,$b)=>$c['store']->eraseMember(V::field($b,'email'),$c['actor'],$c['now']),
 ]];
