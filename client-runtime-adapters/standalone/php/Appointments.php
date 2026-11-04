<?php
declare(strict_types=1);
namespace Alma\Growth;

// In a kit this file sits next to the PHP module kernel (src/Growth); tests load the kernel themselves.
if(is_file(__DIR__.'/Route.php'))require_once __DIR__.'/Route.php';

/** PHP twin of ../appointments-node.ts on the PHP module kernel: the same tables and overlap triggers (a client database
 * moves between runtimes unchanged), DST rules (Time), slot generation, error codes, stored JSON and replay rules. */
final class AppointmentError extends \RuntimeException {
 public function __construct(public readonly string $codeName,string $message){parent::__construct($message);}
}
final class AppointmentsStore extends ScopedStore {
 private const MIN=60000,DAY=86400000;
 private const DAYS=['sun','mon','tue','wed','thu','fri','sat'];
 private static function bad(string $code,string $message):never{throw new AppointmentError($code,$message);}
 private static function key(mixed $v):bool{return is_string($v)&&preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$v)===1;}
 private static function units(string $v):int{return intdiv(strlen((string)mb_convert_encoding($v,'UTF-16LE','UTF-8')),2);}
 private static function bounded(mixed $v,int $n):bool{return is_string($v)&&V::trim($v)!==''&&self::units($v)<=$n&&preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v)!==1;}
 private static function whole(mixed $v,int $min,int $max):bool{return is_int($v)&&$v>=$min&&$v<=$max;}
 /** Date.parse; the stored value keeps the caller's string where Node stores it unchanged. */
 private static function stamp(mixed $v):int{if(!is_string($v)||($t=V::parse($v))===null)self::bad('invalid_time','A valid timestamp is required.');return $t;}
 private static function actor(mixed $v):string{if(!self::bounded($v,120))self::bad('invalid_actor','A valid staff identity is required.');return V::trim($v);}
 private static function validZone(mixed $z):bool{if(!is_string($z)||strlen($z)>64||$z==='')return false;try{Time::validZone($z);return true;}catch(\Throwable){return false;}}
 private static function validDate(mixed $v):bool{return V::isDate($v);}
 private static function obj(mixed $v):?array{return $v instanceof \stdClass?get_object_vars($v):null;}

 private static function settingsDefinition(mixed $in):array{
  $s=self::obj($in);
  if(!$s||!self::validZone($s['timeZone']??null)||!self::whole($s['slotStepMin']??null,5,120)||$s['slotStepMin']%5!==0||!self::whole($s['minNoticeMin']??null,0,10080)||!self::whole($s['horizonDays']??null,1,365)||!is_string($s['notice']??null)||self::units($s['notice'])>2000||!is_bool($s['published']??null))self::bad('invalid_settings','Provide a valid time zone, slot step, notice period and horizon.');
  if($s['published']&&V::trim($s['notice'])==='')self::bad('notice_required','Published booking needs a privacy notice.');
  return ['timeZone'=>$s['timeZone'],'slotStepMin'=>$s['slotStepMin'],'minNoticeMin'=>$s['minNoticeMin'],'horizonDays'=>$s['horizonDays'],'notice'=>V::trim($s['notice']),'published'=>$s['published']];
 }
 private static function resourceDefinition(mixed $in):array{
  $r=self::obj($in);$weekly=$r?($r['weekly']??null):null;$closed=$r?($r['closedDates']??null):null;
  if(!$r||!self::bounded($r['name']??null,120)||!is_bool($r['active']??null)||!$weekly instanceof \stdClass||!is_array($closed)||!array_is_list($closed)||count($closed)>366||array_filter($closed,fn($d)=>!self::validDate($d)))self::bad('invalid_resource','Provide a name, weekly hours and valid closed dates.');
  $out=new \stdClass;
  foreach(get_object_vars($weekly) as $day=>$ranges){
   if(!in_array((string)$day,self::DAYS,true)||!is_array($ranges)||!array_is_list($ranges)||count($ranges)>4)self::bad('invalid_resource','Weekly hours contain an invalid day.');
   $sorted=array_map(function($x){if(!is_array($x)||!array_is_list($x)||count($x)!==2)self::bad('invalid_resource','Each range needs a start and end.');[$a,$b]=$x;$s=Time::clockMinutes($a);$e=Time::clockMinutes($b);if($s<0||$e<0||$s>=$e)self::bad('invalid_resource','A range must start before it ends on the same day.');return [$a,$b,$s,$e];},$ranges);
   usort($sorted,fn($x,$y)=>$x[2]<=>$y[2]);
   for($i=1;$i<count($sorted);$i++)if($sorted[$i][2]<$sorted[$i-1][3])self::bad('invalid_resource','Ranges on one day must not overlap.');
   if($sorted)$out->{$day}=array_map(fn($x)=>[$x[0],$x[1]],$sorted);
  }
  $dates=array_values(array_unique($closed));sort($dates,SORT_STRING);
  return ['name'=>V::trim($r['name']),'active'=>$r['active'],'weekly'=>$out,'closedDates'=>$dates];
 }
 private static function serviceDefinition(mixed $in):array{
  $s=self::obj($in);$ids=$s?($s['resourceIds']??null):null;
  if(!$s||!self::bounded($s['title']??null,120)||!self::whole($s['durationMin']??null,5,480)||$s['durationMin']%5!==0||!self::whole($s['bufferBeforeMin']??null,0,120)||!self::whole($s['bufferAfterMin']??null,0,120)||!is_array($ids)||!array_is_list($ids)||count($ids)<1||count($ids)>20||array_filter($ids,fn($x)=>!self::key($x))||count(array_unique($ids))!==count($ids)||!is_bool($s['published']??null))self::bad('invalid_service','Provide a title, a 5–480 minute duration, buffers and 1–20 resources.');
  return ['title'=>V::trim($s['title']),'durationMin'=>$s['durationMin'],'bufferBeforeMin'=>$s['bufferBeforeMin'],'bufferAfterMin'=>$s['bufferAfterMin'],'resourceIds'=>array_values($ids),'published'=>$s['published']];
 }
 private static function customerDefinition(mixed $v):array{
  $c=self::obj($v);if($c===null)self::bad('invalid_customer','Customer details are required.');
  $phone=array_key_exists('phone',$c)?$c['phone']:null;$note=array_key_exists('note',$c)?$c['note']:null;
  if(array_diff(array_keys($c),['name','email','phone','note'])||!self::bounded($c['name']??null,120)||!self::bounded($c['email']??null,254)||preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u',V::trim((string)$c['email']))!==1
   ||(array_key_exists('phone',$c)&&$phone!==''&&(!self::bounded($phone,40)||preg_match('/^[+0-9 ()-]+$/',(string)$phone)!==1))||(array_key_exists('note',$c)&&$note!==''&&!self::bounded($note,1000)))self::bad('invalid_customer','Customer details are invalid.');
  $out=['name'=>V::trim($c['name']),'email'=>V::trim($c['email'])];
  if(V::truthy($phone))$out['phone']=V::trim((string)$phone);if(V::truthy($note))$out['note']=V::trim((string)$note);
  return $out;
 }
 /** Stored definitions decode with an empty weekly map kept as {}, as JSON.parse gives it. */
 private static function decode(string $json):array{$d=json_decode($json,true);if(array_key_exists('weekly',$d)&&$d['weekly']===[])$d['weekly']=new \stdClass;return $d;}

 public function __construct(\PDO $db,string $tenant){if(!self::bounded($tenant,120))self::bad('invalid_tenant','A business scope is required.');parent::__construct($db,$tenant);}
 public function migrate():void{
  $this->db->exec("CREATE TABLE IF NOT EXISTS appointment_settings (
    tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, definition_json TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS appointment_resources (
    tenant_id TEXT NOT NULL, resource_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,resource_id));
   CREATE TABLE IF NOT EXISTS appointment_services (
    tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,service_id));
   CREATE TABLE IF NOT EXISTS appointment_bookings (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, service_id TEXT NOT NULL, resource_id TEXT NOT NULL,
    start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, block_start_ms INTEGER NOT NULL, block_end_ms INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('confirmed','cancelled','erased')), request_key TEXT NOT NULL, request_hash TEXT,
    service_snapshot TEXT NOT NULL, customer_json TEXT, notice_snapshot TEXT NOT NULL, revision INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    CHECK(start_ms<end_ms AND block_start_ms<=start_ms AND block_end_ms>=end_ms), UNIQUE(tenant_id,request_key));
   CREATE INDEX IF NOT EXISTS appointment_calendar ON appointment_bookings(tenant_id,resource_id,state,block_start_ms);
   CREATE INDEX IF NOT EXISTS appointment_day ON appointment_bookings(tenant_id,start_ms,id);
   CREATE TRIGGER IF NOT EXISTS appointment_no_overlap_insert BEFORE INSERT ON appointment_bookings
    WHEN NEW.state='confirmed' AND EXISTS (SELECT 1 FROM appointment_bookings b WHERE b.tenant_id=NEW.tenant_id AND b.resource_id=NEW.resource_id AND b.state='confirmed' AND b.block_start_ms<NEW.block_end_ms AND b.block_end_ms>NEW.block_start_ms)
    BEGIN SELECT RAISE(ABORT,'appointment_overlap'); END;
   CREATE TRIGGER IF NOT EXISTS appointment_no_overlap_update BEFORE UPDATE OF state,resource_id,block_start_ms,block_end_ms ON appointment_bookings
    WHEN NEW.state='confirmed' AND EXISTS (SELECT 1 FROM appointment_bookings b WHERE b.id<>NEW.id AND b.tenant_id=NEW.tenant_id AND b.resource_id=NEW.resource_id AND b.state='confirmed' AND b.block_start_ms<NEW.block_end_ms AND b.block_end_ms>NEW.block_start_ms)
    BEGIN SELECT RAISE(ABORT,'appointment_overlap'); END;
   CREATE TABLE IF NOT EXISTS appointment_rate_windows (
    tenant_id TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY(tenant_id,minute));");
 }
 protected function translate(\Throwable $e):\Throwable{return str_contains($e->getMessage(),'appointment_overlap')?new AppointmentError('slot_taken','That time is no longer available.'):$e;}
 private function read(string $table,string $column,string $id):?array{return $this->get("SELECT * FROM $table WHERE tenant_id=? AND $column=?",$this->tenant,$id);}
 private function settingsRow():?array{return $this->get('SELECT * FROM appointment_settings WHERE tenant_id=?',$this->tenant);}
 private function booking(string $id):?array{return $this->get('SELECT * FROM appointment_bookings WHERE tenant_id=? AND id=?',$this->tenant,$id);}
 private function save(string $kind,string $id,array $definition,mixed $expected,string $by,string $now):array{
  if(!is_int($expected)||$expected<0)self::bad('invalid_request','The revision is invalid.');
  $who=self::actor($by);self::stamp($now);
  return $this->tx(function()use($kind,$id,$definition,$expected,$who,$now){
   [$table,$column]=$kind==='resource'?['appointment_resources','resource_id']:['appointment_services','service_id'];
   $old=$kind==='settings'?$this->settingsRow():$this->read($table,$column,$id);
   if(($old?(int)$old['revision']:0)!==$expected)self::bad('stale_revision','This changed; reload it before saving.');
   $json=V::json($definition);
   if($kind==='settings'){
    if($old)$this->run('UPDATE appointment_settings SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=?',$json,$now,$who,$this->tenant);
    else $this->run('INSERT INTO appointment_settings(tenant_id,revision,definition_json,updated_at,updated_by) VALUES(?,1,?,?,?)',$this->tenant,$json,$now,$who);
   }elseif($old)$this->run("UPDATE $table SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=? AND $column=?",$json,$now,$who,$this->tenant,$id);
   else $this->run("INSERT INTO $table(tenant_id,$column,revision,definition_json,updated_at,updated_by) VALUES(?,?,1,?,?,?)",$this->tenant,$id,$json,$now,$who);
   return ['id'=>$id,'revision'=>$expected+1];
  });
 }
 public function saveSettings(mixed $in,mixed $expected,string $by,string $now):array{return $this->save('settings','settings',self::settingsDefinition($in),$expected,$by,$now);}
 public function saveResource(string $id,mixed $in,mixed $expected,string $by,string $now):array{if(!self::key($id))self::bad('invalid_resource','The resource ID is invalid.');return $this->save('resource',$id,self::resourceDefinition($in),$expected,$by,$now);}
 public function saveService(string $id,mixed $in,mixed $expected,string $by,string $now):array{
  if(!self::key($id))self::bad('invalid_service','The service ID is invalid.');
  $d=self::serviceDefinition($in);
  foreach($d['resourceIds'] as $r)if(!$this->read('appointment_resources','resource_id',$r))self::bad('invalid_service','Every service resource must exist first.');
  return $this->save('service',$id,$d,$expected,$by,$now);
 }
 public function getSettings():?array{$r=$this->settingsRow();return $r?['revision'=>(int)$r['revision']]+self::decode($r['definition_json']):null;}
 public function getResource(string $id):?array{$r=$this->read('appointment_resources','resource_id',$id);return $r?['id'=>$id,'revision'=>(int)$r['revision']]+self::decode($r['definition_json']):null;}
 public function getService(string $id,bool $includeDraft=false):?array{
  $r=$this->read('appointment_services','service_id',$id);if(!$r)return null;$d=self::decode($r['definition_json']);
  return !$includeDraft&&!$d['published']?null:['id'=>$id,'revision'=>(int)$r['revision']]+$d;
 }
 /** The public catalogue exposes only titles, durations and resource names. */
 public function publicCatalogue():?array{
  $s=$this->getSettings();if(!$s||!$s['published'])return null;
  $services=array_values(array_filter(array_map(fn($r)=>$this->getService($r['service_id']),$this->all('SELECT service_id FROM appointment_services WHERE tenant_id=? ORDER BY service_id LIMIT 200',$this->tenant))));
  return ['timeZone'=>$s['timeZone'],'notice'=>$s['notice'],'horizonDays'=>$s['horizonDays'],'services'=>array_map(fn($x)=>['id'=>$x['id'],'title'=>$x['title'],'durationMin'=>$x['durationMin'],
   'resources'=>array_values(array_map(fn($r)=>['id'=>$r['id'],'name'=>$r['name']],array_filter(array_map(fn($id)=>$this->getResource($id),$x['resourceIds']),fn($r)=>$r&&$r['active'])))],$services)];
 }
 public function listConfiguration():array{
  $map=fn(string $table,string $column)=>array_map(fn($r)=>['id'=>$r['id'],'revision'=>(int)$r['revision']]+self::decode($r['definition_json']),$this->all("SELECT $column id,revision,definition_json FROM $table WHERE tenant_id=? ORDER BY $column LIMIT 200",$this->tenant));
  return ['settings'=>$this->getSettings(),'resources'=>$map('appointment_resources','resource_id'),'services'=>$map('appointment_services','service_id')];
 }
 private function bookable(string $serviceId,string $resourceId,bool $includeDraft=false):array{
  $settings=$this->getSettings();if(!$settings||(!$includeDraft&&!$settings['published']))self::bad('booking_unavailable','Booking is unavailable.');
  $service=$this->getService($serviceId,$includeDraft);if(!$service||!in_array($resourceId,$service['resourceIds'],true))self::bad('booking_unavailable','That service is unavailable.');
  $resource=$this->getResource($resourceId);if(!$resource||!$resource['active'])self::bad('booking_unavailable','That resource is unavailable.');
  return ['settings'=>$settings,'service'=>$service,'resource'=>$resource];
 }
 /** Candidate starts for one local date, before removing booked times. */
 private function candidates(array $settings,array $service,array $resource,string $date):array{
  if(in_array($date,$resource['closedDates'],true))return [];
  $weekday=Time::weekdayOf($date);$out=[];$weekly=is_array($resource['weekly'])?$resource['weekly']:get_object_vars($resource['weekly']);
  foreach($weekly[$weekday]??[] as [$from,$to]){
   $open=Time::zonedInstant($settings['timeZone'],$date,$from);$close=Time::zonedInstant($settings['timeZone'],$date,$to);
   for($start=$open;$start+$service['durationMin']*self::MIN<=$close;$start+=$settings['slotStepMin']*self::MIN)$out[]=$start;
  }
  return $out;
 }
 private function taken(string $resourceId,int $blockStart,int $blockEnd,string $except=''):bool{
  return (bool)$this->get("SELECT 1 FROM appointment_bookings WHERE tenant_id=? AND resource_id=? AND state='confirmed' AND id<>? AND block_start_ms<? AND block_end_ms>? LIMIT 1",$this->tenant,$resourceId,$except,$blockEnd,$blockStart);
 }
 private static function window(array $service,int $start):array{
  return ['start'=>$start,'end'=>$start+$service['durationMin']*self::MIN,'blockStart'=>$start-$service['bufferBeforeMin']*self::MIN,'blockEnd'=>$start+($service['durationMin']+$service['bufferAfterMin'])*self::MIN];
 }
 private static function local(string $zone,int $instant):array{$p=Time::localParts($zone,$instant);return ['date'=>$p['date'],'time'=>$p['time'],'offsetMin'=>$p['offsetMin']];}
 /** Free slots for up to 14 local days, honouring notice period and horizon; whole days until about `limit` slots. */
 public function slots(mixed $serviceId,mixed $fromDate,mixed $dayCount,string $now,mixed $resourceId=null,int $limit=2000):array{
  if(!self::key($serviceId)||!self::validDate($fromDate)||!self::whole($dayCount,1,14)||($resourceId!==null&&!self::key($resourceId))||!self::whole($limit,1,20000))self::bad('invalid_request','Choose a service, start date and 1–14 days.');
  $at=self::stamp($now);$service=$this->getService($serviceId);if(!$service)self::bad('booking_unavailable','That service is unavailable.');
  $base=V::parse($fromDate.'T00:00:00Z');$rangeStart=$base-self::DAY;$rangeEnd=$base+($dayCount+1)*self::DAY;$resources=[];
  foreach(array_filter($service['resourceIds'],fn($r)=>$resourceId===null||$r===$resourceId) as $rid){
   try{$ctx=$this->bookable($serviceId,$rid);}catch(\Throwable){continue;}
   $busy=array_map(fn($r)=>[(int)$r['s'],(int)$r['e']],$this->all("SELECT block_start_ms s,block_end_ms e FROM appointment_bookings WHERE tenant_id=? AND resource_id=? AND state='confirmed' AND block_end_ms>? AND block_start_ms<?",$this->tenant,$rid,$rangeStart,$rangeEnd));
   $resources[]=['rid'=>$rid,'ctx'=>$ctx,'busy'=>$busy,'earliest'=>$at+$ctx['settings']['minNoticeMin']*self::MIN,'latest'=>$at+$ctx['settings']['horizonDays']*self::DAY];
  }
  $out=[];
  for($i=0;$i<$dayCount&&count($out)<$limit;$i++){
   $date=substr(V::isoMs($base+$i*self::DAY),0,10);
   foreach($resources as $r)foreach($this->candidates($r['ctx']['settings'],$r['ctx']['service'],$r['ctx']['resource'],$date) as $start){
    $w=self::window($r['ctx']['service'],$start);
    if($start<$r['earliest']||$start>$r['latest']||array_filter($r['busy'],fn($b)=>$b[0]<$w['blockEnd']&&$b[1]>$w['blockStart']))continue;
    $out[]=['resourceId'=>$r['rid'],'start'=>V::isoMs($start),'end'=>V::isoMs($w['end']),'local'=>self::local($r['ctx']['settings']['timeZone'],$start)];
   }
  }
  usort($out,fn($a,$b)=>[$a['start'],$a['resourceId']]<=>[$b['start'],$b['resourceId']]);
  return $out;
 }
 private function checkStart(array $ctx,int $start,int $at,bool $staff):void{
  if(!$staff&&($start<$at+$ctx['settings']['minNoticeMin']*self::MIN||$start>$at+$ctx['settings']['horizonDays']*self::DAY))self::bad('outside_window','That time is outside the booking window.');
  $date=Time::localParts($ctx['settings']['timeZone'],$start)['date'];
  if(!in_array($start,$this->candidates($ctx['settings'],$ctx['service'],$ctx['resource'],$date),true))self::bad('not_a_slot','That time is not an available slot.');
 }
 /** Public booking. The caller-generated token is the customer's manage key; only its hash is stored. */
 public function book(array $in,string $now):array{
  if(!self::key($in['serviceId']??null)||!self::key($in['resourceId']??null)||!is_string($in['start']??null)||!is_string($in['requestKey']??null)||preg_match('/^[A-Za-z0-9_-]{22,128}$/',$in['requestKey'])!==1)self::bad('invalid_request','A service, resource, start and booking token are required.');
  $at=self::stamp($now);$start=self::stamp($in['start']);$customer=self::customerDefinition($in['customer']??null);
  $tokenHash=V::sha('appointment-token-v1:'.$in['requestKey']);$requestHash=V::sha(V::json([$in['serviceId'],$in['resourceId'],$start,$customer]));
  return $this->tx(function()use($in,$at,$start,$customer,$tokenHash,$requestHash){
   $old=$this->get('SELECT id,request_hash,state FROM appointment_bookings WHERE tenant_id=? AND request_key=?',$this->tenant,$tokenHash);
   if($old){if($old['request_hash']===null)self::bad('erased_request','This booking was erased; start a new booking.');if($old['request_hash']!==$requestHash)self::bad('request_conflict','This booking token was used for a different booking.');return ['id'=>$old['id'],'created'=>false,'state'=>$old['state']];}
   $ctx=$this->bookable($in['serviceId'],$in['resourceId']);$this->checkStart($ctx,$start,$at,false);
   $w=self::window($ctx['service'],$start);if($this->taken($in['resourceId'],$w['blockStart'],$w['blockEnd']))self::bad('slot_taken','That time is no longer available.');
   $id=V::newId();$iso=V::isoMs($at);$snapshot=['title'=>$ctx['service']['title'],'durationMin'=>$ctx['service']['durationMin'],'bufferBeforeMin'=>$ctx['service']['bufferBeforeMin'],'bufferAfterMin'=>$ctx['service']['bufferAfterMin'],'resourceName'=>$ctx['resource']['name'],'timeZone'=>$ctx['settings']['timeZone']];
   $this->run("INSERT INTO appointment_bookings(id,tenant_id,service_id,resource_id,start_ms,end_ms,block_start_ms,block_end_ms,state,request_key,request_hash,service_snapshot,customer_json,notice_snapshot,revision,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,'confirmed',?,?,?,?,?,1,?,?,'public')",
    $id,$this->tenant,$in['serviceId'],$in['resourceId'],$w['start'],$w['end'],$w['blockStart'],$w['blockEnd'],$tokenHash,$requestHash,V::json($snapshot),V::json($customer),$ctx['settings']['notice'],$iso,$iso);
   return ['id'=>$id,'created'=>true,'state'=>'confirmed'];
  });
 }
 private function present(array $r,bool $includeCustomer=true):array{
  $snapshot=json_decode($r['service_snapshot'],true);$zone=(string)$snapshot['timeZone'];
  $out=['id'=>$r['id'],'serviceId'=>$r['service_id'],'resourceId'=>$r['resource_id'],'start'=>V::isoMs((int)$r['start_ms']),'end'=>V::isoMs((int)$r['end_ms']),'local'=>self::local($zone,(int)$r['start_ms']),'service'=>$snapshot,'state'=>$r['state'],'revision'=>(int)$r['revision']];
  if($includeCustomer&&$r['customer_json'])$out['customer']=json_decode($r['customer_json'],true);
  return $out+['createdAt'=>$r['created_at'],'updatedAt'=>$r['updated_at']];
 }
 /** Customer self-service view by token; only that booking is revealed. */
 public function findByToken(string $key):?array{
  if(preg_match('/^[A-Za-z0-9_-]{22,128}$/',$key)!==1)self::bad('invalid_request','A valid booking token is required.');
  $r=$this->get("SELECT * FROM appointment_bookings WHERE tenant_id=? AND request_key=? AND state<>'erased'",$this->tenant,V::sha('appointment-token-v1:'.$key));
  return $r?$this->present($r):null;
 }
 public function cancelByToken(string $key,string $now):array{$f=$this->findByToken($key);if(!$f)self::bad('not_found','Booking not found.');return $this->cancel($f['id'],$f['revision'],'customer',$now,true);}
 public function getBooking(string $id):?array{$r=$this->booking($id);return !$r||$r['state']==='erased'?null:$this->present($r);}
 /** Staff calendar for up to 62 days; erased bookings are omitted. */
 public function list(string $from,string $to,?string $resourceId=null):array{
  $a=self::stamp($from);$b=self::stamp($to);if($b<=$a||$b-$a>62*self::DAY||($resourceId!==null&&!self::key($resourceId)))self::bad('invalid_request','Choose a range of up to 62 days.');
  $rows=$resourceId!==null?$this->all("SELECT * FROM appointment_bookings WHERE tenant_id=? AND state<>'erased' AND resource_id=? AND start_ms>=? AND start_ms<? ORDER BY start_ms,id LIMIT 1000",$this->tenant,$resourceId,$a,$b)
   :$this->all("SELECT * FROM appointment_bookings WHERE tenant_id=? AND state<>'erased' AND start_ms>=? AND start_ms<? ORDER BY start_ms,id LIMIT 1000",$this->tenant,$a,$b);
  return array_map(fn($r)=>$this->present($r),$rows);
 }
 public function cancel(string $id,mixed $expected,string $by,string $now,bool $customer=false):array{
  if(!is_int($expected)||$expected<1)self::bad('invalid_request','A valid revision is required.');
  $who=$customer?'customer':self::actor($by);$at=V::isoMs(self::stamp($now));
  return $this->tx(function()use($id,$expected,$who,$at){
   $r=$this->booking($id);if(!$r||$r['state']==='erased')self::bad('not_found','Booking not found.');
   if((int)$r['revision']!==$expected)self::bad('stale_revision','The booking changed; reload it before saving.');
   if($r['state']==='cancelled')return ['revision'=>$expected,'changed'=>false];
   $this->run("UPDATE appointment_bookings SET state='cancelled',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$id);
   return ['revision'=>$expected+1,'changed'=>true];
  });
 }
 /** Staff move to another configured slot (draft services allowed); the old time is released in the same transaction. */
 public function reschedule(string $id,string $resourceId,string $start,mixed $expected,string $by,string $now):array{
  if(!self::key($resourceId)||!is_int($expected)||$expected<1)self::bad('invalid_request','A resource, start and revision are required.');
  $who=self::actor($by);$at=self::stamp($now);$begin=self::stamp($start);
  return $this->tx(function()use($id,$resourceId,$begin,$expected,$who,$at){
   $r=$this->booking($id);if(!$r||$r['state']==='erased')self::bad('not_found','Booking not found.');
   if((int)$r['revision']!==$expected)self::bad('stale_revision','The booking changed; reload it before saving.');
   if($r['state']!=='confirmed')self::bad('not_confirmed','Only a confirmed booking can be moved.');
   $ctx=$this->bookable($r['service_id'],$resourceId,true);$this->checkStart($ctx,$begin,$at,true);
   $w=self::window($ctx['service'],$begin);if($this->taken($resourceId,$w['blockStart'],$w['blockEnd'],$id))self::bad('slot_taken','That time is no longer available.');
   $snapshot=json_decode($r['service_snapshot'],true);$snapshot['resourceName']=$ctx['resource']['name'];
   $this->run('UPDATE appointment_bookings SET resource_id=?,start_ms=?,end_ms=?,block_start_ms=?,block_end_ms=?,service_snapshot=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$resourceId,$w['start'],$w['end'],$w['blockStart'],$w['blockEnd'],V::json($snapshot),V::isoMs($at),$who,$this->tenant,$id);
   return ['revision'=>$expected+1,'start'=>V::isoMs($w['start'])];
  });
 }
 /** Access request: bookings whose customer email matches, within this business only. */
 public function exportFor(string $email):array{
  if(!self::bounded($email,254))self::bad('invalid_request','An email address is required.');
  $target=mb_strtolower(V::trim($email));
  return array_values(array_map(fn($r)=>$this->present($r),array_filter($this->all('SELECT * FROM appointment_bookings WHERE tenant_id=? AND customer_json IS NOT NULL ORDER BY start_ms,id',$this->tenant),fn($r)=>mb_strtolower((string)json_decode($r['customer_json'],true)['email'])===$target)));
 }
 /** Erasure removes customer details and the replay hash, and releases the time. */
 public function erase(string $id,string $by,string $now):array{
  $who=self::actor($by);$at=V::isoMs(self::stamp($now));
  return $this->tx(function()use($id,$who,$at){
   $r=$this->booking($id);if(!$r)self::bad('not_found','Booking not found.');
   if($r['state']==='erased')return ['erased'=>false];
   $this->run("UPDATE appointment_bookings SET customer_json=NULL,request_hash=NULL,state='erased',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$id);
   return ['erased'=>true];
  });
 }
 /** Durable business-wide cap. It does not trust client-supplied IP headers. */
 public function consumePublicLimit(string $now,int $maximum=30):array{
  $millis=self::stamp($now);if($maximum<1||$maximum>10000)self::bad('invalid_limit','The request limit is invalid.');
  $minute=intdiv($millis,self::MIN);
  return $this->tx(function()use($minute,$maximum,$millis){
   $this->run('DELETE FROM appointment_rate_windows WHERE tenant_id=? AND minute<?',$this->tenant,$minute-2);
   $changed=$this->run('INSERT INTO appointment_rate_windows(tenant_id,minute,attempts) VALUES(?,?,1) ON CONFLICT(tenant_id,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?',$this->tenant,$minute,$maximum);
   return ['limited'=>$changed===0,'retryAfterSec'=>max(1,(int)ceil((($minute+1)*self::MIN-$millis)/1000))];
  });
 }
}

/** The three routes of ../appointments-*-route.ts as pure functions with Node's guard order, status codes and bodies. */
final class AppointmentsHttp {
 private const H=['Cache-Control'=>'no-store'];
 private const STATUS=['body_too_large'=>413,'content_type'=>415,'booking_unavailable'=>404,'not_found'=>404,'stale_revision'=>409,'request_conflict'=>409,'erased_request'=>409,'slot_taken'=>409,'not_confirmed'=>409];
 private const OWNER=['save-settings','save-resource','save-service','erase','export'];
 private const FIELDS=['save-settings'=>['action','settings','revision'],'save-resource'=>['action','id','resource','revision'],'save-service'=>['action','id','service','revision'],'cancel'=>['action','id','revision'],'reschedule'=>['action','id','resourceId','start','revision'],'erase'=>['action','id'],'export'=>['action','email']];
 private static function json(mixed $v,int $status=200,array $extra=[]):array{return ['status'=>$status,'body'=>$v,'headers'=>self::H+$extra];}
 private static function disabled():array{return self::json(['error'=>'This module is not enabled for this client.'],404);}
 public static function failure(\Throwable $e):array{
  if(!$e instanceof AppointmentError)return self::json(['error'=>'The request could not be completed.'],500);
  return self::json(['error'=>$e->getMessage(),'code'=>$e->codeName],self::STATUS[$e->codeName]??400);
 }
 /** readAppointmentJson: JSON object only, declared and actual size bounds, strict UTF-8. */
 private static function body(array $req,int $max):\stdClass{
  if(preg_match('/^application\/json(?:\s*;|$)/i',(string)($req['contentType']??''))!==1)throw new AppointmentError('content_type','Use a JSON request.');
  $len=$req['contentLength']??null;if($len!==null&&$len!==''&&(preg_match('/^\d+$/',(string)$len)!==1||(int)$len>$max))throw new AppointmentError('body_too_large','The request is too large.');
  $raw=$req['body'];if($raw===null)throw new AppointmentError('invalid_body','The request body is missing.');
  if(strlen($raw)>$max)throw new AppointmentError('body_too_large','The request is too large.');
  try{$v=json_decode($raw,false,512,JSON_THROW_ON_ERROR);}catch(\JsonException){throw new AppointmentError('invalid_body','The request body is invalid.');}
  if(!mb_check_encoding($raw,'UTF-8')||!$v instanceof \stdClass)throw new AppointmentError('invalid_body','The request body is invalid.');
  return $v;
 }
 private static function only(\stdClass $b,array $allowed):void{if(array_diff(array_keys(get_object_vars($b)),$allowed))throw new AppointmentError('invalid_request','The request contains unexpected fields.');}
 private static function field(\stdClass $b,string $k):string{return V::field(json_decode(json_encode($b),true)??[],$k);}
 /** JavaScript Number() for a query string value: decimal or hex, otherwise NaN (here null). */
 private static function number(string $v):int|float|null{$t=V::trim($v);if($t==='')return 0;if(preg_match('/^0x[0-9a-f]+$/i',$t))return hexdec(substr($t,2));if(preg_match('/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i',$t)!==1)return null;$f=(float)$t;return floor($f)===$f&&abs($f)<=9007199254740991?(int)$f:$f;}
 public static function adminGet(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  if(!($d['can'])('orders'))return self::json(['error'=>'Unauthorized.'],401);
  try{
   $store=($d['store'])();$q=$req['query'];$id=(string)($q['booking']??'');
   if($id!==''){$b=$store->getBooking($id);return $b?self::json(['booking'=>$b]):self::json(['error'=>'Booking not found.'],404);}
   $from=(string)($q['from']??'');if($from==='')$from=($d['clock'])();
   $to=(string)($q['to']??'');if($to===''){$f=V::parse($from);if($f===null)return self::failure(new \RangeError('Invalid time value'));$to=V::isoMs($f+7*86400000);}
   $resource=(string)($q['resource']??'');
   return self::json(['configuration'=>$store->listConfiguration(),'bookings'=>$store->list($from,$to,$resource===''?null:$resource)]);
  }catch(\Throwable $e){return self::failure($e);}
 }
 public static function adminPost(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  if(!($d['can'])('orders'))return self::json(['error'=>'Unauthorized.'],401);
  if(!$req['sameOrigin'])return self::json(['error'=>'Invalid request origin.'],403);
  try{
   $b=self::body($req,32768);$action=self::field($b,'action');
   if(!isset(self::FIELDS[$action]))return self::json(['error'=>'Invalid action.'],400);
   self::only($b,self::FIELDS[$action]);
   if(in_array($action,self::OWNER,true)&&!($d['owner'])())return self::json(['error'=>'Owner permission required.'],403);
   $store=($d['store'])();$by=($d['actor'])();$now=($d['clock'])();$id=(property_exists($b,'id')&&$b->id!==null)?self::field($b,'id'):'';$rev=$b->revision??null;
   $r=match($action){
    'save-settings'=>$store->saveSettings($b->settings??null,$rev,$by,$now),
    'save-resource'=>$store->saveResource($id,$b->resource??null,$rev,$by,$now),
    'save-service'=>$store->saveService($id,$b->service??null,$rev,$by,$now),
    'cancel'=>$store->cancel($id,$rev,$by,$now),
    'reschedule'=>$store->reschedule($id,self::field($b,'resourceId'),self::field($b,'start'),$rev,$by,$now),
    'erase'=>$store->erase($id,$by,$now),
    default=>['bookings'=>$store->exportFor(self::field($b,'email'))],
   };
   return self::json($r);
  }catch(\Throwable $e){return self::failure($e);}
 }
 /** Public catalogue, or free slots when a service is given. Never exposes customer details. */
 public static function catalogue(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  try{
   $store=($d['store'])();$q=$req['query'];$service=(string)($q['service']??'');
   if($service===''){$c=$store->publicCatalogue();return $c?self::json(['catalogue'=>$c]):self::json(['error'=>'Booking is unavailable.'],404);}
   if(!$store->publicCatalogue())return self::json(['error'=>'Booking is unavailable.'],404);
   $days=self::number((string)(($q['days']??'')===''?'7':$q['days']));$resource=(string)($q['resource']??'');
   return self::json(['slots'=>$store->slots((string)$service,(string)($q['from']??''),$days,($d['clock'])(),$resource===''?null:$resource)]);
  }catch(\Throwable $e){return self::failure($e);}
 }
 /** Book, view or cancel. The caller-generated token is the customer's private manage key and stays out of URLs. */
 public static function book(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  try{
   $store=($d['store'])();$now=($d['clock'])();$limit=$store->consumePublicLimit($now);
   if($limit['limited'])return self::json(['error'=>'Too many requests. Please try again shortly.'],429,['Retry-After'=>(string)$limit['retryAfterSec']]);
   $b=self::body($req,8192);$action=$b->action??null;
   if($action==='view'||$action==='cancel'){
    self::only($b,['action','requestKey']);
    if($action==='view'){$f=$store->findByToken(self::field($b,'requestKey'));return $f?self::json(['booking'=>$f]):self::json(['error'=>'Booking not found.'],404);}
    return self::json($store->cancelByToken(self::field($b,'requestKey'),$now));
   }
   self::only($b,['serviceId','resourceId','start','requestKey','customer','website']);
   if(property_exists($b,'website')&&$b->website!=='')return self::json(['error'=>'Invalid request.'],400);
   return self::json($store->book(['serviceId'=>self::field($b,'serviceId'),'resourceId'=>self::field($b,'resourceId'),'start'=>self::field($b,'start'),'requestKey'=>self::field($b,'requestKey'),'customer'=>$b->customer??null],$now));
  }catch(\Throwable $e){return self::failure($e);}
 }
 public static function request():array{
  $origin=\Alma\Http::header('Origin');$site=rtrim(\Alma\Config::siteUrl(),'/');$method=\Alma\Http::method();
  return ['method'=>$method,'query'=>$_GET,'contentType'=>$_SERVER['CONTENT_TYPE']??'','contentLength'=>$_SERVER['CONTENT_LENGTH']??null,
   'body'=>$method==='POST'?(string)file_get_contents('php://input',false,null,0,32769):null,'sameOrigin'=>$origin!==''&&$origin===$site];
 }
 public static function deps():array{
  return ['enabled'=>\Alma\GrowthModules::enabled('appointments'),'can'=>fn(string $p)=>\Alma\Auth::can($p),'owner'=>fn()=>\Alma\Auth::isOwner(),'actor'=>fn()=>\Alma\Auth::actor(),
   'store'=>fn()=>Runtime::store('appointments',fn(\PDO $db,string $t)=>new AppointmentsStore($db,$t)),'clock'=>fn()=>V::isoMs((int)floor(microtime(true)*1000))];
 }
 public static function send(array $r):never{\Alma\Http::send($r['status'],$r['body'],$r['headers']);}
}
