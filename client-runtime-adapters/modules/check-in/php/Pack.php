<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\CheckIn;
use Alma\Growth\{ScopedStore,Time,V};

/** Front-desk check-in (PHP twin of ../store.ts and ../api.ts). */
final class Store extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS checkins (tenant_id TEXT NOT NULL, id TEXT NOT NULL, location TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('guest','member')),
    name TEXT, email TEXT, entitlement TEXT NOT NULL, membership_id TEXT, override_reason TEXT, at TEXT NOT NULL, at_ms INTEGER NOT NULL, by_actor TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS checkins_recent ON checkins(tenant_id,email,at_ms);
   CREATE TRIGGER IF NOT EXISTS checkins_no_rewrite BEFORE UPDATE ON checkins WHEN NOT (NEW.erased=1 AND OLD.erased=0 AND NEW.name='[erased]' AND NEW.email IS NULL AND NEW.at=OLD.at AND NEW.kind=OLD.kind AND NEW.entitlement=OLD.entitlement) BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS checkins_no_delete BEFORE DELETE ON checkins BEGIN SELECT RAISE(ABORT,'append_only'); END;");
 }
 private static function valid(?array $r,string $date):bool{return $r&&$r['state']==='active'&&$r['starts_on']<=$date&&$r['ends_on']>=$date&&($r['visits_left']===null||(int)$r['visits_left']>0);}
 /** Membership read model, when the memberships pack is installed in the same client database. */
 private function entitlement(string $email,string $date):array{
  if(!$this->get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_member_entitlements_v1'"))return ['available'=>false];
  $rows=$this->all('SELECT * FROM growth_member_entitlements_v1 WHERE tenant_id=? AND email=? ORDER BY ends_on DESC',$this->tenant,$email);
  foreach($rows as $r)if(self::valid($r,$date))return ['available'=>true,'row'=>$r];
  return ['available'=>true,'row'=>$rows[0]??null];
 }
 /** Record arrival. A repeat for the same person within the window returns the first check-in instead of counting twice. */
 public function checkIn(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$ms=V::stamp($now);$location=V::text($in['location']??null,80,'invalid_request','Location');
  $email=V::optionalText($in['email']??null,254,'invalid_request');$email=$email===null?null:mb_strtolower($email);$name=V::optionalText($in['name']??null,120,'invalid_request');
  if($email&&!V::isEmail($email))V::bad('invalid_request','The email is invalid.');
  if(!$email&&!$name)V::bad('invalid_request','Record a name or email.');$windowMs=V::whole($in['windowMinutes']??30,0,24*60,'invalid_request','Window')*60000;
  $override=V::optionalText($in['override']??null,300,'invalid_request','Override reason');$member=V::truthy($in['member']??null);
  return $this->tx(function()use($email,$windowMs,$location,$ms,$at,$member,$override,$name,$who){
   if($email&&$windowMs){$prior=$this->get('SELECT id,at,entitlement FROM checkins WHERE tenant_id=? AND email=? AND location=? AND at_ms>? AND erased=0 ORDER BY at_ms DESC LIMIT 1',$this->tenant,$email,$location,$ms-$windowMs);
    if($prior)return ['id'=>$prior['id'],'duplicate'=>true,'entitlement'=>$prior['entitlement'],'at'=>$prior['at']];}
   $entitlement='not_checked';$membershipId=null;$day=substr($at,0,10);
   if($member){
    if(!$email)V::bad('invalid_request','A member check-in needs the member email.');
    $e=$this->entitlement($email,$day);$row=$e['row']??null;
    if(!$e['available'])$entitlement='manual';
    elseif(self::valid($row,$day)){$entitlement='valid';$membershipId=$row['membership_id'];}
    else{
     if(!$override)V::bad('not_entitled',$row?'The membership is not valid today ('.($row['state']!=='active'?$row['state']:($row['ends_on']<$day?'expired':($row['visits_left']!==null&&(int)$row['visits_left']===0?'no visits left':'not started'))).'). A staff override needs a reason.':'No membership was found. A staff override needs a reason.');
     $entitlement='override';
    }
   }
   $id=V::newId();
   $this->run('INSERT INTO checkins(tenant_id,id,location,kind,name,email,entitlement,membership_id,override_reason,at,at_ms,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$location,$member?'member':'guest',$name,$email,$entitlement,$membershipId,$override,$at,$ms,$who);
   return ['id'=>$id,'duplicate'=>false,'entitlement'=>$entitlement,'membershipId'=>$membershipId];
  });
 }
 /** Check-ins on one local day in the business time zone. */
 public function list(string $date,?string $location=null,string $zone='UTC'):array{
  $z=Time::validZone($zone);$from=Time::zonedInstant($z,$date,'00:00');$to=Time::zonedInstant($z,Time::addDays($date,1),'00:00');
  $rows=$location?$this->all('SELECT * FROM checkins WHERE tenant_id=? AND at_ms>=? AND at_ms<? AND location=? ORDER BY at_ms',$this->tenant,$from,$to,$location):$this->all('SELECT * FROM checkins WHERE tenant_id=? AND at_ms>=? AND at_ms<? ORDER BY at_ms',$this->tenant,$from,$to);
  return array_map(fn($r)=>['id'=>$r['id'],'at'=>$r['at'],'location'=>$r['location'],'kind'=>$r['kind'],'name'=>$r['name']?:null,'email'=>$r['email']?:null,'entitlement'=>$r['entitlement'],'override'=>$r['override_reason']?:null,'by'=>$r['by_actor']],$rows);
 }
 public function counts(string $date,string $zone='UTC'):array|\stdClass{$out=[];foreach($this->list($date,null,$zone) as $r)$out[$r['entitlement']]=($out[$r['entitlement']]??0)+1;return $out?:new \stdClass;}
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));return array_map(fn($r)=>['at'=>$r['at'],'location'=>$r['location'],'kind'=>$r['kind'],'entitlement'=>$r['entitlement']],$this->all('SELECT at,location,kind,entitlement FROM checkins WHERE tenant_id=? AND email=? ORDER BY at_ms',$this->tenant,$e));}
 public function eraseFor(string $email,string $by,string $now):array{V::actor($by);V::iso($now);$e=mb_strtolower(V::text($email,254));return $this->tx(fn()=>['erased'=>$this->run("UPDATE checkins SET name='[erased]',email=NULL,erased=1 WHERE tenant_id=? AND email=? AND erased=0",$this->tenant,$e)]);}
}
$day=fn(string $now,array $p)=>($p['date']??'')?:substr($now,0,10);
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'today'=>fn($c,$p)=>['checkins'=>$c['store']->list($day($c['now'],$p),($p['location']??'')?:null,($p['zone']??'')?:'UTC'),'counts'=>$c['store']->counts($day($c['now'],$p),($p['zone']??'')?:'UTC')],
  'export'=>fn($c,$p)=>['checkins'=>$c['store']->exportFor((string)($p['email']??''))],
 ],
 'commands'=>[
  'check-in'=>function($c,$b){unset($b['action']);return $c['store']->checkIn($b,$c['actor'],$c['now']);},
  'erase-person'=>fn($c,$b)=>$c['store']->eraseFor(V::field($b,'email'),$c['actor'],$c['now']),
 ]];
