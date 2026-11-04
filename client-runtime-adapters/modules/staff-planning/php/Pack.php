<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\StaffPlanning;
use Alma\Growth\{ModuleError,ScopedStore,Time,V};

/** Staff planning (PHP twin of ../store.ts and ../api.ts): shifts in the business time zone, time records, owner approval and an
 * approved-hours export. The database refuses overlapping shifts or time records for one person. Payroll is not included. */
final class Store extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $overlap=fn(string $t,string $s,string $e,string $live)=>"CREATE TRIGGER IF NOT EXISTS {$t}_no_overlap_insert BEFORE INSERT ON $t WHEN NEW.state IN ($live) AND EXISTS (SELECT 1 FROM $t o WHERE o.tenant_id=NEW.tenant_id AND o.staff_id=NEW.staff_id AND o.state IN ($live) AND o.$s<coalesce(NEW.$e,9e15) AND coalesce(o.$e,9e15)>NEW.$s) BEGIN SELECT RAISE(ABORT,'staff_overlap'); END;
   CREATE TRIGGER IF NOT EXISTS {$t}_no_overlap_update BEFORE UPDATE ON $t WHEN NEW.state IN ($live) AND EXISTS (SELECT 1 FROM $t o WHERE o.id<>NEW.id AND o.tenant_id=NEW.tenant_id AND o.staff_id=NEW.staff_id AND o.state IN ($live) AND o.$s<coalesce(NEW.$e,9e15) AND coalesce(o.$e,9e15)>NEW.$s) BEGIN SELECT RAISE(ABORT,'staff_overlap'); END;";
  $this->db->exec("CREATE TABLE IF NOT EXISTS staff_settings (tenant_id TEXT PRIMARY KEY, zone TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS staff_people (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS staff_shifts (tenant_id TEXT NOT NULL, id TEXT NOT NULL, staff_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, role TEXT, location TEXT,
    state TEXT NOT NULL CHECK(state IN ('draft','published','cancelled')), revision INTEGER NOT NULL, CHECK(end_ms>start_ms AND end_ms-start_ms<=86400000), PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS staff_time (tenant_id TEXT NOT NULL, id TEXT NOT NULL, staff_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER, break_min INTEGER NOT NULL DEFAULT 0, note TEXT,
    state TEXT NOT NULL CHECK(state IN ('open','submitted','approved','rejected')), decided_by TEXT, revision INTEGER NOT NULL, CHECK(end_ms IS NULL OR end_ms>start_ms), PRIMARY KEY(tenant_id,id));
   ".$overlap('staff_shifts','start_ms','end_ms',"'draft','published'")."
   ".$overlap('staff_time','start_ms','end_ms',"'open','submitted','approved'"));
 }
 protected function translate(\Throwable $e):\Throwable{return str_contains($e->getMessage(),'staff_overlap')?new ModuleError('taken','This overlaps another shift or time record for the same person.'):parent::translate($e);}
 /** JSON numbers as JavaScript prints them: a whole float is written without ".0". */
 private static function num(int|float $v):int|float{return is_float($v)&&floor($v)==$v&&abs($v)<1e15?(int)$v:$v;}
 public function setZone(string $zone):array{$z=Time::validZone($zone);$this->run('INSERT INTO staff_settings(tenant_id,zone) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET zone=excluded.zone',$this->tenant,$z);return ['zone'=>$z];}
 private function zone():string{$r=$this->get('SELECT zone FROM staff_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','Set the business time zone first.');return $r['zone'];}
 public function savePerson(string $personId,mixed $input,mixed $expected):array{
  V::id($personId);$in=is_array($input)?$input:[];$name=V::text($in['name']??null,120,'invalid_staff','Name');$role=V::text($in['role']??null,60,'invalid_staff','Role');if(!is_bool($in['active']??null))V::bad('invalid_staff','Active must be true or false.');$active=$in['active'];
  return $this->tx(function()use($personId,$expected,$name,$role,$active){$old=$this->get('SELECT revision FROM staff_people WHERE tenant_id=? AND id=?',$this->tenant,$personId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','This person changed; reload.');
   if($old)$this->run('UPDATE staff_people SET name=?,role=?,active=?,revision=revision+1 WHERE tenant_id=? AND id=?',$name,$role,$active?1:0,$this->tenant,$personId);else $this->run('INSERT INTO staff_people(tenant_id,id,name,role,active,revision) VALUES(?,?,?,?,?,1)',$this->tenant,$personId,$name,$role,$active?1:0);return ['id'=>$personId,'revision'=>$expected+1];});
 }
 private function person(string $staffId):array{$r=$this->get('SELECT * FROM staff_people WHERE tenant_id=? AND id=?',$this->tenant,$staffId);if(!$r)V::bad('not_found','Staff member not found.');if(!(int)$r['active'])V::bad('invalid_state','This staff member is inactive.');return $r;}
 private function span(string $zone,mixed $date,mixed $start,mixed $end):array{$a=Time::zonedInstant($zone,$date,$start);$b=Time::zonedInstant($zone,$date,$end);if($b<=$a)$b=Time::zonedInstant($zone,Time::addDays($date,1),$end);return [$a,$b];}
 /** A shift is entered in local time; the end may be after midnight. */
 public function addShift(array $in,string $now):array{
  V::iso($now);$zone=$this->zone();$this->person(V::id($in['staffId']??null));if(!V::isDate($in['date']??null))V::bad('invalid_shift','Choose a date.');
  [$a,$b]=$this->span($zone,$in['date'],$in['start']??null,$in['end']??null);$id=V::newId();
  return $this->tx(function()use($id,$in,$a,$b){$this->run("INSERT INTO staff_shifts(tenant_id,id,staff_id,start_ms,end_ms,role,location,state,revision) VALUES(?,?,?,?,?,?,?,'draft',1)",$this->tenant,$id,$in['staffId'],$a,$b,V::optionalText($in['role']??null,60),V::optionalText($in['location']??null,80));return ['id'=>$id,'start'=>V::isoMs($a),'end'=>V::isoMs($b),'hours'=>self::num(($b-$a)/3600000)];});
 }
 /** Publish all drafts in a date range so staff can see them. */
 public function publish(string $from,string $to):array{
  $zone=$this->zone();if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');
  return $this->tx(fn()=>['published'=>$this->run("UPDATE staff_shifts SET state='published',revision=revision+1 WHERE tenant_id=? AND state='draft' AND start_ms>=? AND start_ms<?",$this->tenant,Time::zonedInstant($zone,$from,'00:00'),Time::zonedInstant($zone,Time::addDays($to,1),'00:00'))]);
 }
 public function cancelShift(string $id,mixed $expected):array{return $this->tx(function()use($id,$expected){$r=$this->get('SELECT revision FROM staff_shifts WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$r)V::bad('not_found','Shift not found.');if((int)$r['revision']!==$expected)V::bad('stale_revision','The shift changed; reload.');
  $this->run("UPDATE staff_shifts SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$id);return ['revision'=>$expected+1];});}
 public function rota(string $from,mixed $days,bool $publishedOnly=false):array{
  $zone=$this->zone();$n=V::whole($days,1,62,'invalid_request','Days');if(!V::isDate($from))V::bad('invalid_request','Choose a date.');
  return array_map(fn($r)=>['id'=>$r['id'],'staffId'=>$r['staff_id'],'name'=>$r['name'],'date'=>Time::localParts($zone,(int)$r['start_ms'])['date'],'start'=>Time::localParts($zone,(int)$r['start_ms'])['time'],'end'=>Time::localParts($zone,(int)$r['end_ms'])['time'],'hours'=>self::num(((int)$r['end_ms']-(int)$r['start_ms'])/3600000),'role'=>$r['role']?:null,'location'=>$r['location']?:null,'state'=>$r['state'],'revision'=>(int)$r['revision']],
   $this->all('SELECT s.*,p.name FROM staff_shifts s JOIN staff_people p ON p.tenant_id=s.tenant_id AND p.id=s.staff_id WHERE s.tenant_id=? AND s.state IN ('.($publishedOnly?"'published'":"'draft','published'").') AND s.start_ms>=? AND s.start_ms<? ORDER BY s.start_ms',$this->tenant,Time::zonedInstant($zone,$from,'00:00'),Time::zonedInstant($zone,Time::addDays($from,$n),'00:00')));
 }
 public function clockIn(string $staffId,string $now,string $key):array{
  $at=V::stamp($now);$this->person(V::id($staffId));
  return $this->command('staff:clock-in',$key,['staffId'=>$staffId],$now,function()use($staffId,$at){if($this->get("SELECT 1 FROM staff_time WHERE tenant_id=? AND staff_id=? AND state='open'",$this->tenant,$staffId))V::bad('conflict','Already clocked in.');$id=V::newId();
   $this->run("INSERT INTO staff_time(tenant_id,id,staff_id,start_ms,state,revision) VALUES(?,?,?,?,'open',1)",$this->tenant,$id,$staffId,$at);return ['id'=>$id,'start'=>V::isoMs($at)];});
 }
 public function clockOut(string $staffId,mixed $breakMin,mixed $note,string $now):array{
  $at=V::stamp($now);$br=V::whole($breakMin,0,600,'invalid_request','Break');
  return $this->tx(function()use($staffId,$at,$br,$note){$r=$this->get("SELECT * FROM staff_time WHERE tenant_id=? AND staff_id=? AND state='open'",$this->tenant,V::id($staffId));if(!$r)V::bad('invalid_state','Not clocked in.');
   if($br*60000>=$at-(int)$r['start_ms'])V::bad('invalid_request','The break is longer than the time worked.');
   $this->run("UPDATE staff_time SET end_ms=?,break_min=?,note=?,state='submitted',revision=revision+1 WHERE tenant_id=? AND id=?",$at,$br,V::optionalText($note,500),$this->tenant,$r['id']);return ['id'=>$r['id'],'minutes'=>(int)floor(($at-(int)$r['start_ms'])/60000+0.5)-$br];});
 }
 /** A missed clocking is entered afterwards and goes straight to approval. */
 public function addTime(array $in,string $now):array{
  V::iso($now);$zone=$this->zone();$this->person(V::id($in['staffId']??null));$note=V::text($in['note']??null,500,'invalid_request','A reason for the manual entry');
  [$a,$b]=$this->span($zone,$in['date']??null,$in['start']??null,$in['end']??null);$br=V::whole($in['breakMin']??null,0,600,'invalid_request','Break');
  if($br*60000>=$b-$a)V::bad('invalid_request','The break is longer than the time worked.');
  $id=V::newId();return $this->tx(function()use($id,$in,$a,$b,$br,$note){$this->run("INSERT INTO staff_time(tenant_id,id,staff_id,start_ms,end_ms,break_min,note,state,revision) VALUES(?,?,?,?,?,?,?,'submitted',1)",$this->tenant,$id,$in['staffId'],$a,$b,$br,$note);return ['id'=>$id];});
 }
 public function decide(string $timeId,mixed $decision,mixed $expected,string $by):array{
  $who=V::actor($by);V::oneOf($decision,['approved','rejected']);
  return $this->tx(function()use($timeId,$decision,$expected,$who){$r=$this->get('SELECT t.*,p.name FROM staff_time t JOIN staff_people p ON p.tenant_id=t.tenant_id AND p.id=t.staff_id WHERE t.tenant_id=? AND t.id=?',$this->tenant,$timeId);if(!$r)V::bad('not_found','Time record not found.');
   if((int)$r['revision']!==$expected)V::bad('stale_revision','The record changed; reload.');if($r['state']!=='submitted')V::bad('invalid_state','Only submitted time can be decided.');
   $this->run('UPDATE staff_time SET state=?,decided_by=?,revision=revision+1 WHERE tenant_id=? AND id=?',$decision,$who,$this->tenant,$timeId);return ['state'=>$decision];});
 }
 public function timesheet(string $from,string $to,?string $state=null):array{
  $zone=$this->zone();if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');if($state)V::oneOf($state,['open','submitted','approved','rejected']);
  $p=[$this->tenant,Time::zonedInstant($zone,$from,'00:00'),Time::zonedInstant($zone,Time::addDays($to,1),'00:00')];if($state)$p[]=$state;
  return array_map(fn($r)=>['id'=>$r['id'],'staffId'=>$r['staff_id'],'name'=>$r['name'],'date'=>Time::localParts($zone,(int)$r['start_ms'])['date'],'start'=>Time::localParts($zone,(int)$r['start_ms'])['time'],'end'=>$r['end_ms']===null?null:Time::localParts($zone,(int)$r['end_ms'])['time'],'breakMin'=>(int)$r['break_min'],
   'minutes'=>$r['end_ms']===null?null:(int)floor(((int)$r['end_ms']-(int)$r['start_ms'])/60000+0.5)-(int)$r['break_min'],'state'=>$r['state'],'note'=>$r['note']?:null,'decidedBy'=>$r['decided_by']?:null,'revision'=>(int)$r['revision']],
   $this->all('SELECT t.*,p.name FROM staff_time t JOIN staff_people p ON p.tenant_id=t.tenant_id AND p.id=t.staff_id WHERE t.tenant_id=? AND t.start_ms>=? AND t.start_ms<? '.($state?'AND t.state=? ':'').'ORDER BY t.start_ms',...$p));
 }
 /** Approved minutes per person for payroll or the accountant. Open or unapproved time is listed separately, never silently included. */
 public function approvedHours(string $from,string $to):array{
  $rows=$this->timesheet($from,$to);$out=[];
  foreach($rows as $r)if($r['state']==='approved'){$out[$r['staffId']]??=['name'=>$r['name'],'minutes'=>0,'entries'=>0];$out[$r['staffId']]['minutes']+=$r['minutes'];$out[$r['staffId']]['entries']++;}
  $approved=[];foreach($out as $id=>$v)$approved[]=['staffId'=>(string)$id]+$v+['hours'=>self::num(floor($v['minutes']/6+0.5)/10)];
  return ['approved'=>$approved,'pending'=>count(array_filter($rows,fn($r)=>$r['state']==='open'||$r['state']==='submitted'))];
 }
}
$days=fn(array $p)=>($p['days']??'')===''?7:(is_numeric($p['days'])?+$p['days']:NAN);
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'rota'=>fn($c,$p)=>['shifts'=>$c['store']->rota(($p['from']??'')?:substr($c['now'],0,10),$days($p),!$c['owner'])],
  'timesheet'=>fn($c,$p)=>['entries'=>$c['store']->timesheet(($p['from']??'')?:substr($c['now'],0,10),($p['to']??'')?:substr($c['now'],0,10),($p['state']??'')?:null)],
  'approved-hours'=>fn($c,$p)=>$c['store']->approvedHours((string)($p['from']??''),(string)($p['to']??'')),
 ],
 'commands'=>[
  'set-zone'=>fn($c,$b)=>$c['store']->setZone(V::field($b,'zone')),
  'save-person'=>fn($c,$b)=>$c['store']->savePerson(V::field($b,'id'),$b['person']??null,$b['revision']??null),
  'add-shift'=>function($c,$b){unset($b['action']);return $c['store']->addShift($b,$c['now']);},
  'publish'=>fn($c,$b)=>$c['store']->publish(V::field($b,'from'),V::field($b,'to')),
  'cancel-shift'=>fn($c,$b)=>$c['store']->cancelShift(V::field($b,'id'),$b['revision']??null),
  'clock-in'=>fn($c,$b)=>$c['store']->clockIn(V::field($b,'staffId'),$c['now'],V::field($b,'requestKey')),
  'clock-out'=>fn($c,$b)=>$c['store']->clockOut(V::field($b,'staffId'),$b['breakMin']??0,$b['note']??null,$c['now']),
  'add-time'=>function($c,$b){unset($b['action']);return $c['store']->addTime($b,$c['now']);},
  'decide'=>fn($c,$b)=>$c['store']->decide(V::field($b,'id'),$b['decision']??null,$b['revision']??null,$c['actor']),
 ]];
