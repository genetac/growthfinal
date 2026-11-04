<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Classes;
use Alma\Growth\{ModuleError,ScopedStore,Time,V};

/** Classes (PHP twin of ../store.ts and ../api.ts): class types, dated sessions in the business time zone, capacity enforced by the
 * database, a waitlist that promotes one person per freed place, and attendance. Members-only sessions read the memberships view. */
final class Store extends ScopedStore {
 private static function linkHash(string $k):string{return V::sha('class-booking-v1:'.$k);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS class_settings (tenant_id TEXT PRIMARY KEY, zone TEXT NOT NULL, published INTEGER NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS class_types (tenant_id TEXT NOT NULL, id TEXT NOT NULL, type_json TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS class_sessions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, type_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, capacity INTEGER NOT NULL CHECK(capacity>=0),
    instructor TEXT, state TEXT NOT NULL CHECK(state IN ('scheduled','cancelled')), revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,type_id,start_ms));
   CREATE INDEX IF NOT EXISTS class_sessions_time ON class_sessions(tenant_id,start_ms);
   CREATE TABLE IF NOT EXISTS class_enrolments (tenant_id TEXT NOT NULL, id TEXT NOT NULL, session_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('booked','waitlisted','cancelled','attended','no_show')),
    position INTEGER, name TEXT, email TEXT, link_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,link_hash));
   CREATE INDEX IF NOT EXISTS class_enrolments_session ON class_enrolments(tenant_id,session_id,state,position);
   CREATE UNIQUE INDEX IF NOT EXISTS class_enrolments_once ON class_enrolments(tenant_id,session_id,email) WHERE state IN ('booked','waitlisted') AND email IS NOT NULL;
   CREATE TRIGGER IF NOT EXISTS class_capacity_insert BEFORE INSERT ON class_enrolments WHEN NEW.state='booked' AND (SELECT count(*) FROM class_enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.session_id=NEW.session_id AND e.state IN ('booked','attended','no_show'))>=(SELECT capacity FROM class_sessions s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.session_id)
    BEGIN SELECT RAISE(ABORT,'class_full'); END;
   CREATE TRIGGER IF NOT EXISTS class_capacity_update BEFORE UPDATE OF state ON class_enrolments WHEN NEW.state='booked' AND OLD.state<>'booked' AND (SELECT count(*) FROM class_enrolments e WHERE e.tenant_id=NEW.tenant_id AND e.session_id=NEW.session_id AND e.state IN ('booked','attended','no_show'))>=(SELECT capacity FROM class_sessions s WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.session_id)
    BEGIN SELECT RAISE(ABORT,'class_full'); END;");
 }
 protected function translate(\Throwable $e):\Throwable{return str_contains($e->getMessage(),'class_full')?new ModuleError('taken','The class is full.'):parent::translate($e);}
 public function saveSettings(string $zone,mixed $published,string $now):array{$z=Time::validZone($zone);if(!is_bool($published))V::bad('invalid_settings','Published must be true or false.');$this->run('INSERT INTO class_settings(tenant_id,zone,published,updated_at) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET zone=excluded.zone,published=excluded.published,updated_at=excluded.updated_at',$this->tenant,$z,$published?1:0,V::iso($now));return ['zone'=>$z,'published'=>$published];}
 private function settings():array{$r=$this->get('SELECT zone,published FROM class_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','Classes are not configured.');return ['zone'=>$r['zone'],'published'=>(bool)(int)$r['published']];}
 public function saveType(string $typeId,mixed $input,mixed $expected):array{
  V::id($typeId);$t=V::onlyKeys(V::plain($input,'invalid_class'),['title','durationMin','capacity','instructor','membersOnly','notice'],'invalid_class');
  if(!is_bool($t['membersOnly']??null))V::bad('invalid_class','Members-only must be true or false.');
  $type=['title'=>V::text($t['title']??null,120,'invalid_class','Title'),'durationMin'=>V::whole($t['durationMin']??null,5,600,'invalid_class','Duration'),'capacity'=>V::whole($t['capacity']??null,1,1000,'invalid_class','Capacity'),'instructor'=>V::optionalText($t['instructor']??null,120,'invalid_class'),'membersOnly'=>$t['membersOnly'],'notice'=>V::text($t['notice']??null,2000,'invalid_class','A privacy notice')];
  if($type['instructor']===null)unset($type['instructor']);
  return $this->tx(function()use($typeId,$type,$expected){$old=$this->get('SELECT revision FROM class_types WHERE tenant_id=? AND id=?',$this->tenant,$typeId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The class type changed; reload it.');
   if($old)$this->run('UPDATE class_types SET type_json=?,revision=revision+1 WHERE tenant_id=? AND id=?',V::json($type),$this->tenant,$typeId);else $this->run('INSERT INTO class_types(tenant_id,id,type_json,revision) VALUES(?,?,?,1)',$this->tenant,$typeId,V::json($type));return ['id'=>$typeId,'revision'=>$expected+1];});
 }
 private function type(string $typeId):array{$r=$this->get('SELECT type_json FROM class_types WHERE tenant_id=? AND id=?',$this->tenant,$typeId);if(!$r)V::bad('not_found','Class type not found.');return json_decode($r['type_json'],true);}
 /** Create weekly sessions for a date range; existing sessions at the same time are kept, not duplicated. */
 public function schedule(array $in,string $now):array{
  V::iso($now);$s=$this->settings();$t=$this->type(V::id($in['typeId']??null));$days=['mon','tue','wed','thu','fri','sat','sun'];$wd=$in['weekdays']??null;
  if(!is_array($wd)||!array_is_list($wd)||!$wd||array_filter($wd,fn($d)=>!in_array($d,$days,true)))V::bad('invalid_schedule','Choose weekdays.');
  $from=$in['from']??null;$to=$in['to']??null;
  if(Time::clockMinutes($in['time']??null)<0||!V::isDate($from)||!V::isDate($to)||$to<$from||(V::stamp($to)-V::stamp($from))>366*86400000)V::bad('invalid_schedule','Choose a time and a date range of up to a year.');
  $capacity=array_key_exists('capacity',$in)?V::whole($in['capacity'],1,1000,'invalid_schedule','Capacity'):$t['capacity'];$instructor=V::optionalText($in['instructor']??null,120)??$t['instructor']??null;
  return $this->tx(function()use($in,$wd,$from,$to,$s,$t,$capacity,$instructor){$created=0;
   for($d=$from;$d<=$to;$d=Time::addDays($d,1)){if(!in_array(Time::weekdayOf($d),$wd,true))continue;$start=Time::zonedInstant($s['zone'],$d,$in['time']);
    $created+=$this->run("INSERT INTO class_sessions(tenant_id,id,type_id,start_ms,end_ms,capacity,instructor,state,revision) VALUES(?,?,?,?,?,?,?,'scheduled',1) ON CONFLICT DO NOTHING",$this->tenant,V::newId(),$in['typeId'],$start,$start+$t['durationMin']*60000,$capacity,$instructor);}
   return ['created'=>$created];});
 }
 private function session(mixed $id):array{$r=$this->get('SELECT * FROM class_sessions WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Session not found.');return $r;}
 private function counts(string $id):array{$r=$this->get("SELECT sum(state IN ('booked','attended','no_show')) b,sum(state='waitlisted') w FROM class_enrolments WHERE tenant_id=? AND session_id=?",$this->tenant,$id);return ['booked'=>(int)($r['b']??0),'waitlisted'=>(int)($r['w']??0)];}
 public function timetable(string $from,mixed $days,string $now):array{
  $s=$this->settings();$n=V::whole($days,1,62,'invalid_request','Days');if(!V::isDate($from))V::bad('invalid_request','Choose a start date.');
  $a=Time::zonedInstant($s['zone'],$from,'00:00');$b=Time::zonedInstant($s['zone'],Time::addDays($from,$n),'00:00');$at=V::stamp($now);
  return array_map(function($r)use($s,$at){$t=$this->type($r['type_id']);$c=$this->counts($r['id']);
   return ['id'=>$r['id'],'typeId'=>$r['type_id'],'title'=>$t['title'],'instructor'=>$r['instructor']?:null,'start'=>V::isoMs((int)$r['start_ms']),'local'=>Time::localParts($s['zone'],(int)$r['start_ms']),'capacity'=>(int)$r['capacity'],'booked'=>$c['booked'],'waitlisted'=>$c['waitlisted'],'placesLeft'=>max(0,(int)$r['capacity']-$c['booked']),'state'=>$r['state'],'membersOnly'=>$t['membersOnly'],'past'=>(int)$r['start_ms']<=$at,'revision'=>(int)$r['revision']];},
   $this->all('SELECT * FROM class_sessions WHERE tenant_id=? AND start_ms>=? AND start_ms<? ORDER BY start_ms',$this->tenant,$a,$b));
 }
 private function memberValid(string $email,string $date):?bool{
  if(!$this->get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_member_entitlements_v1'"))return null;
  return (bool)$this->get("SELECT 1 FROM growth_member_entitlements_v1 WHERE tenant_id=? AND email=? AND state='active' AND starts_on<=? AND ends_on>=? AND (visits_left IS NULL OR visits_left>0)",$this->tenant,$email,$date,$date);
 }
 /** Book a place, or join the waitlist when full. The caller's key is the private manage link; only its hash is stored. */
 /** $verifiedBy: the staff member who checked identity. A members-only session is never booked on a typed email alone. */
 public function book(mixed $input,string $now,?string $verifiedBy=null):array{
  $v=V::onlyKeys(V::plain($input,'invalid_booking'),['sessionId','name','email','key'],'invalid_booking');$key=V::requestKey($v['key']??null);$name=V::text($v['name']??null,120,'invalid_booking','Name');$email=mb_strtolower(V::text($v['email']??null,254,'invalid_booking','Email'));
  if(!V::isEmail($email))V::bad('invalid_booking','The email is invalid.');$at=V::iso($now);
  return $this->tx(function()use($v,$key,$name,$email,$at,$now,$verifiedBy){
   $prior=$this->get('SELECT id,state,position FROM class_enrolments WHERE tenant_id=? AND link_hash=?',$this->tenant,self::linkHash($key));if($prior)return ['id'=>$prior['id'],'state'=>$prior['state'],'position'=>$prior['position']===null?null:(int)$prior['position'],'replayed'=>true];
   $s=$this->settings();if(!$s['published'])V::bad('unavailable','Bookings are not open.');
   $r=$this->session(V::field($v,'sessionId'));if($r['state']!=='scheduled'||(int)$r['start_ms']<=V::stamp($now))V::bad('unavailable','This session cannot be booked.');
   $t=$this->type($r['type_id']);
   if($t['membersOnly']&&!$verifiedBy)V::bad('unavailable','Members-only classes are booked by the team after checking your membership, until member sign-in is available.');
   if($t['membersOnly']){$ok=$this->memberValid($email,Time::localParts($s['zone'],(int)$r['start_ms'])['date']);if($ok===false)V::bad('not_entitled','This class is for members with a valid membership on that day.');if($ok===null)V::bad('unavailable','Members-only classes need the memberships module.');}
   if($this->get("SELECT 1 FROM class_enrolments WHERE tenant_id=? AND session_id=? AND email=? AND state IN ('booked','waitlisted')",$this->tenant,$r['id'],$email))V::bad('conflict','You already have a place or waitlist spot for this session.');
   $c=$this->counts($r['id']);$full=$c['booked']>=(int)$r['capacity'];$id=V::newId();
   $position=$full?(int)$this->get("SELECT coalesce(max(position),0)+1 n FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state='waitlisted'",$this->tenant,$r['id'])['n']:null;
   $this->run('INSERT INTO class_enrolments(tenant_id,id,session_id,state,position,name,email,link_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$r['id'],$full?'waitlisted':'booked',$position,$name,$email,self::linkHash($key),$at,$at);
   return ['id'=>$id,'state'=>$full?'waitlisted':'booked','position'=>$position];
  });
 }
 /** Promote the first waitlisted person into each free place, in one transaction with the change that freed it. */
 private function promote(string $sessionId,string $at):array{
  $r=$this->session($sessionId);$promoted=[];
  while(true){$c=$this->counts($sessionId);if($c['booked']>=(int)$r['capacity'])break;$next=$this->get("SELECT id FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state='waitlisted' ORDER BY position LIMIT 1",$this->tenant,$sessionId);if(!$next)break;
   $this->run("UPDATE class_enrolments SET state='booked',position=NULL,updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$next['id']);$promoted[]=$next['id'];}
  return $promoted;
 }
 private function cancelEnrolment(array $e,string $at):array{
  if(!in_array($e['state'],['booked','waitlisted'],true))return ['state'=>$e['state'],'changed'=>false,'promoted'=>[]];
  $this->run("UPDATE class_enrolments SET state='cancelled',position=NULL,updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$e['id']);
  return ['state'=>'cancelled','changed'=>true,'promoted'=>$e['state']==='booked'?$this->promote($e['session_id'],$at):[]];
 }
 public function cancelByKey(string $key,string $now):array{$at=V::iso($now);return $this->tx(function()use($key,$at,$now){$e=$this->get('SELECT * FROM class_enrolments WHERE tenant_id=? AND link_hash=?',$this->tenant,self::linkHash(V::requestKey($key)));if(!$e)V::bad('not_found','Booking not found.');
  if((int)$this->session($e['session_id'])['start_ms']<=V::stamp($now))V::bad('invalid_state','The session has started; ask the team.');return $this->cancelEnrolment($e,$at);});}
 public function view(string $key):array{$e=$this->get('SELECT e.*,s.start_ms,s.type_id FROM class_enrolments e JOIN class_sessions s ON s.tenant_id=e.tenant_id AND s.id=e.session_id WHERE e.tenant_id=? AND e.link_hash=?',$this->tenant,self::linkHash(V::requestKey($key)));if(!$e)V::bad('not_found','Booking not found.');
  $s=$this->settings();return ['state'=>$e['state'],'position'=>$e['position']===null?null:(int)$e['position'],'title'=>$this->type($e['type_id'])['title'],'local'=>Time::localParts($s['zone'],(int)$e['start_ms'])];}
 public function staffCancel(string $id,string $by,string $now):array{V::actor($by);$at=V::iso($now);return $this->tx(function()use($id,$at){$e=$this->get('SELECT * FROM class_enrolments WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$e)V::bad('not_found','Booking not found.');return $this->cancelEnrolment($e,$at);});}
 public function mark(string $id,mixed $state,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);V::oneOf($state,['attended','no_show']);
  return $this->tx(function()use($id,$state,$at){$e=$this->get('SELECT * FROM class_enrolments WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$e)V::bad('not_found','Booking not found.');
   if(!in_array($e['state'],['booked','attended','no_show'],true))V::bad('invalid_state','Only booked places can be marked.');$this->run('UPDATE class_enrolments SET state=?,updated_at=? WHERE tenant_id=? AND id=?',$state,$at,$this->tenant,$id);return ['state'=>$state];});
 }
 /** Changing capacity never removes booked people; raising it promotes from the waitlist. */
 public function setCapacity(string $sessionId,mixed $capacity,mixed $expected,string $now):array{
  $n=V::whole($capacity,0,1000,'invalid_request','Capacity');$at=V::iso($now);
  return $this->tx(function()use($sessionId,$n,$expected,$at){$r=$this->session($sessionId);if((int)$r['revision']!==$expected)V::bad('stale_revision','The session changed; reload it.');
   if($n<$this->counts($sessionId)['booked'])V::bad('invalid_state','Capacity cannot go below the number already booked.');
   $this->run('UPDATE class_sessions SET capacity=?,revision=revision+1 WHERE tenant_id=? AND id=?',$n,$this->tenant,$sessionId);return ['revision'=>$expected+1,'promoted'=>$this->promote($sessionId,$at)];});
 }
 public function cancelSession(string $sessionId,mixed $expected,string $now):array{
  $at=V::iso($now);return $this->tx(function()use($sessionId,$expected,$at){$r=$this->session($sessionId);if((int)$r['revision']!==$expected)V::bad('stale_revision','The session changed; reload it.');
   $this->run("UPDATE class_sessions SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$sessionId);
   $affected=$this->all("SELECT name,email FROM class_enrolments WHERE tenant_id=? AND session_id=? AND state IN ('booked','waitlisted')",$this->tenant,$sessionId);
   $this->run("UPDATE class_enrolments SET state='cancelled',position=NULL,updated_at=? WHERE tenant_id=? AND session_id=? AND state IN ('booked','waitlisted')",$at,$this->tenant,$sessionId);
   return ['cancelled'=>count($affected),'toInform'=>array_map(fn($a)=>['name'=>V::str($a['name']),'email'=>V::str($a['email'])],$affected)];});
 }
 public function roster(string $sessionId):array{$this->session($sessionId);return array_map(fn($r)=>['id'=>$r['id'],'state'=>$r['state'],'position'=>$r['position']===null?null:(int)$r['position'],'name'=>$r['name']?:null,'email'=>$r['email']?:null],
  $this->all("SELECT id,state,position,name,email FROM class_enrolments WHERE tenant_id=? AND session_id=? ORDER BY CASE state WHEN 'booked' THEN 0 WHEN 'attended' THEN 0 WHEN 'no_show' THEN 0 WHEN 'waitlisted' THEN 1 ELSE 2 END,position,created_at",$this->tenant,$sessionId));}
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));return array_map(fn($r)=>['state'=>$r['state'],'start'=>V::isoMs((int)$r['start_ms']),'class'=>$this->type($r['type_id'])['title']],$this->all('SELECT e.state,e.created_at,s.start_ms,s.type_id FROM class_enrolments e JOIN class_sessions s ON s.tenant_id=e.tenant_id AND s.id=e.session_id WHERE e.tenant_id=? AND e.email=? ORDER BY s.start_ms',$this->tenant,$e));}
 public function eraseFor(string $email,string $now):array{V::iso($now);$e=mb_strtolower(V::text($email,254));return $this->tx(function()use($e,$now){
  foreach($this->all("SELECT * FROM class_enrolments WHERE tenant_id=? AND email=? AND state IN ('booked','waitlisted')",$this->tenant,$e) as $r)$this->cancelEnrolment($r,V::iso($now));
  return ['erased'=>$this->run("UPDATE class_enrolments SET name='[erased]',email=NULL WHERE tenant_id=? AND email=?",$this->tenant,$e)];});}
}
$days=fn(array $p)=>($p['days']??'')===''?7:(is_numeric($p['days'])?+$p['days']:NAN);
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'timetable'=>fn($c,$p)=>['sessions'=>$c['store']->timetable(($p['from']??'')?:substr($c['now'],0,10),$days($p),$c['now'])],
  'roster'=>fn($c,$p)=>['roster'=>$c['store']->roster((string)($p['sessionId']??''))],
  'export'=>fn($c,$p)=>['bookings'=>$c['store']->exportFor((string)($p['email']??''))],
 ],
 'commands'=>[
  'save-settings'=>fn($c,$b)=>$c['store']->saveSettings(V::field($b,'zone'),$b['published']??null,$c['now']),
  'save-type'=>fn($c,$b)=>$c['store']->saveType(V::field($b,'id'),$b['type']??null,$b['revision']??null),
  'schedule'=>function($c,$b){unset($b['action']);return $c['store']->schedule($b,$c['now']);},
  'set-capacity'=>fn($c,$b)=>$c['store']->setCapacity(V::field($b,'sessionId'),$b['capacity']??null,$b['revision']??null,$c['now']),
  'cancel-session'=>fn($c,$b)=>$c['store']->cancelSession(V::field($b,'sessionId'),$b['revision']??null,$c['now']),
  'book'=>function($c,$b){unset($b['action']);return $c['store']->book($b,$c['now'],$c['actor']);},
  'cancel'=>fn($c,$b)=>$c['store']->staffCancel(V::field($b,'id'),$c['actor'],$c['now']),
  'mark'=>fn($c,$b)=>$c['store']->mark(V::field($b,'id'),$b['state']??null,$c['actor'],$c['now']),
  'erase-person'=>fn($c,$b)=>$c['store']->eraseFor(V::field($b,'email'),$c['now']),
 ],
 'publicQueries'=>['timetable'=>function($c,$p)use($days){$d=$days($p);$d=is_float($d)&&is_nan($d)?$d:min(14,$d);
  return ['sessions'=>array_values(array_map(function($s){unset($s['revision']);return $s;},array_filter($c['store']->timetable(($p['from']??'')?:substr($c['now'],0,10),$d,$c['now']),fn($s)=>$s['state']==='scheduled'&&!$s['past'])))];}],
 'publicCommands'=>[
  'book'=>function($c,$b){unset($b['action']);return $c['store']->book($b,$c['now']);},
  'view'=>fn($c,$b)=>$c['store']->view(V::field($b,'key')),
  'cancel'=>fn($c,$b)=>$c['store']->cancelByKey(V::field($b,'key'),$c['now']),
 ]];
