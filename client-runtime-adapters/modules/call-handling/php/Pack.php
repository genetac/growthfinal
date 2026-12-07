<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\CallHandling;
use Alma\Growth\{Queue,QueueStore,Signatures,Time,V};

/** Call handling (PHP twin of ../store.ts and ../api.ts): a scripted Twilio Voice menu with greeting, opening hours, forwarding during
 * opening hours with a daily cap, voicemail with a recording disclosure and a callback queue. Every reply is TwiML from the owner's
 * settings; no AI voice is used. Runs with $contract (contract.json) in scope. */
function x(string $s):string{return strtr($s,['&'=>'&amp;','<'=>'&lt;','>'=>'&gt;','"'=>'&quot;',"'"=>'&apos;']);}
function e164(mixed $v):string{$s=(string)preg_replace('/[\s()-]/u','',V::str($v??''));if(preg_match('/^\+[1-9]\d{6,14}$/',$s)!==1)V::bad('invalid_settings','Use an international number like +37060000000.');return $s;}
final class Store extends QueueStore {
 public function migrate():void{
  parent::migrate();
  $this->db->exec("CREATE TABLE IF NOT EXISTS call_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS call_log (tenant_id TEXT NOT NULL, call_sid TEXT NOT NULL, caller TEXT, day TEXT NOT NULL, path TEXT NOT NULL, forwarded INTEGER NOT NULL DEFAULT 0, callback_id TEXT, started_at TEXT NOT NULL, PRIMARY KEY(tenant_id,call_sid));");
 }
 public function configure(mixed $input):array{
  $s=V::onlyKeys(V::plain($input,'invalid_settings'),['greeting','hoursMessage','language','zone','weekly','forwardTo','maxForwardsPerDay','recording','recordingDisclosure','closingMessage','enabled'],'invalid_settings');
  foreach(['recording','enabled'] as $k)if(!is_bool($s[$k]??null))V::bad('invalid_settings',$k.' must be true or false.');
  $weekly=V::plain($s['weekly']??null,'invalid_settings');
  foreach($weekly as $d=>$ranges){if(!in_array($d,['mon','tue','wed','thu','fri','sat','sun'],true)||!is_array($ranges)||!array_is_list($ranges))V::bad('invalid_settings','Weekly hours are invalid.');
   foreach($ranges as $r){$a=is_array($r)?($r[0]??null):null;$b=is_array($r)?($r[1]??null):null;if(Time::clockMinutes($a)<0||Time::clockMinutes($b)<=Time::clockMinutes($a))V::bad('invalid_settings','Each range needs a start before its end.');}}
  $v=['greeting'=>V::text($s['greeting']??null,500,'invalid_settings','Greeting'),'hoursMessage'=>V::text($s['hoursMessage']??null,500,'invalid_settings','Opening hours message'),'language'=>V::text($s['language']??null,10,'invalid_settings','Voice language'),'zone'=>Time::validZone($s['zone']??null),'weekly'=>$weekly?:new \stdClass,
   'forwardTo'=>V::truthy($s['forwardTo']??null)?e164($s['forwardTo']):null,'maxForwardsPerDay'=>V::whole($s['maxForwardsPerDay']??null,0,500,'invalid_settings','Forwards per day'),'recording'=>$s['recording'],'recordingDisclosure'=>$s['recording']?V::text($s['recordingDisclosure']??null,300,'invalid_settings','A recording disclosure'):'','closingMessage'=>V::text($s['closingMessage']??null,300,'invalid_settings','Closing message'),'enabled'=>$s['enabled']];
  $this->run('INSERT INTO call_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',$this->tenant,V::json($v));return $v;
 }
 public function settings():array{$r=$this->get('SELECT settings_json FROM call_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','Call handling is not configured.');return json_decode($r['settings_json'],true);}
 public function open(string $now):bool{$s=$this->settings();$p=Time::localParts($s['zone'],V::stamp(V::iso($now)));$m=Time::clockMinutes($p['time']);foreach(($s['weekly'][$p['weekday']]??[]) as [$a,$b])if($m>=Time::clockMinutes($a)&&$m<Time::clockMinutes($b))return true;return false;}
 private function say(array $s,string $t):string{return '<Say language="'.x($s['language']).'">'.x($t).'</Say>';}
 private function twiml(string $body):string{return '<?xml version="1.0" encoding="UTF-8"?><Response>'.$body.'</Response>';}
 private function voicemail(array $s,string $base):string{return $s['recording']?$this->say($s,$s['recordingDisclosure']).'<Record maxLength="120" playBeep="true" action="'.x($base).'?step=recorded"/>'.$this->say($s,$s['closingMessage']):$this->say($s,$s['closingMessage']).'<Hangup/>';}
 /** One TwiML reply per step. Steps and the caller come only from a verified Twilio request. */
 public function handle(string $step,array $params,string $base,string $now):string{
  $s=$this->settings();$at=V::iso($now);$sid=V::str($params['CallSid']??'');if(preg_match('/^CA[0-9a-f]{32}$/i',$sid)!==1)V::bad('invalid_call','Missing call.');
  if(!$s['enabled'])return $this->twiml($this->say($s,$s['closingMessage']).'<Hangup/>');
  $caller=mb_substr(V::str($params['From']??'unknown'),0,40);$day=Time::localParts($s['zone'],V::stamp($at))['date'];
  if($step==='incoming'){
   $this->run('INSERT INTO call_log(tenant_id,call_sid,caller,day,path,started_at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',$this->tenant,$sid,$caller,$day,'incoming',$at);
   return $this->twiml('<Gather numDigits="1" timeout="6" action="'.x($base).'?step=menu">'.$this->say($s,$s['greeting']).'</Gather>'.$this->voicemail($s,$base));
  }
  $mark=fn(string $p)=>$this->run("UPDATE call_log SET path=path||'>'||? WHERE tenant_id=? AND call_sid=?",$p,$this->tenant,$sid);
  if($step==='menu'){
   $d=V::str($params['Digits']??'');$mark('menu:'.$d);
   if($d==='1')return $this->twiml($this->say($s,$s['hoursMessage']).'<Hangup/>');
   if($d==='0'&&$s['forwardTo']&&$this->open($now)){
    $used=(int)$this->get('SELECT coalesce(sum(forwarded),0) n FROM call_log WHERE tenant_id=? AND day=?',$this->tenant,$day)['n'];
    if($used<$s['maxForwardsPerDay']){$this->run('UPDATE call_log SET forwarded=1 WHERE tenant_id=? AND call_sid=?',$this->tenant,$sid);return $this->twiml('<Dial timeout="20" action="'.x($base).'?step=dialed">'.x($s['forwardTo']).'</Dial>');}
   }
   return $this->twiml($this->voicemail($s,$base));
  }
  if($step==='dialed'){$status=V::str($params['DialCallStatus']??'');$mark('dialed:'.$status);return V::str($params['DialCallStatus']??null)==='completed'?$this->twiml('<Hangup/>'):$this->twiml($this->voicemail($s,$base));}
  if($step==='recorded'){
   $url=V::str($params['RecordingUrl']??'');$dur=$params['RecordingDuration']??0;$secs=max(0,min(3600,is_numeric($dur)?(int)(float)$dur:0));$mark('recorded');
   $prior=$this->get('SELECT callback_id FROM call_log WHERE tenant_id=? AND call_sid=?',$this->tenant,$sid);
   if(empty($prior['callback_id'])&&preg_match('#^https://api\.twilio\.com/#',$url)===1&&$secs>0){$log=$this->get('SELECT path,caller FROM call_log WHERE tenant_id=? AND call_sid=?',$this->tenant,$sid);$who=!empty($log['caller'])?$log['caller']:$caller;
    $item=$this->create(['title'=>'Call back '.$who,'data'=>['caller'=>$who,'recordingUrl'=>$url,'seconds'=>$secs,'reason'=>str_contains((string)($log['path']??''),'dialed:')?'missed-forward':($this->open($now)?'voicemail':'after-hours')]],'system',$now,'call-'.substr(V::sha($sid),0,40));
    $this->run('UPDATE call_log SET callback_id=? WHERE tenant_id=? AND call_sid=?',$item['id'],$this->tenant,$sid);}
   return $this->twiml($this->say($s,$s['closingMessage']).'<Hangup/>');
  }
  V::bad('invalid_call','Unknown step.');
 }
 public function calls(string $day):array{return array_map(fn($r)=>['callSid'=>$r['call_sid'],'caller'=>$r['caller']?:null,'path'=>$r['path'],'forwarded'=>(bool)(int)$r['forwarded'],'callbackId'=>$r['callback_id']?:null,'at'=>$r['started_at']],$this->all('SELECT call_sid,caller,path,forwarded,callback_id,started_at FROM call_log WHERE tenant_id=? AND day=? ORDER BY started_at DESC,rowid DESC LIMIT 500',$this->tenant,$day));}
 /** Erasure selects every callback for the caller by subject (no page limit) and erases them with the call log in one transaction. */
 public function eraseCaller(string $caller,string $by,string $now):array{$c=V::text($caller,40);V::iso($now);return $this->tx(function()use($c,$by,$now){
  $ids=array_column($this->all("SELECT id FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 AND json_extract(data_json,'$.caller')=?",$this->tenant,$this->kind(),$c),'id');foreach($ids as $id)$this->erase($id,$by,$now);
  return ['calls'=>$this->run('UPDATE call_log SET caller=NULL WHERE tenant_id=? AND caller=?',$this->tenant,$c),'callbacks'=>count($ids),'note'=>'Delete the Twilio-hosted recordings in the Twilio console as well.'];});}
}
$xml=fn(string $body,int $status=200)=>['status'=>$status,'text'=>$body,'contentType'=>'text/xml; charset=utf-8'];
$pack=Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['calls'=>fn($c,$p)=>['calls'=>$c['store']->calls(($p['day']??'')?:substr($c['now'],0,10))],'settings'=>fn($c,$p)=>['settings'=>$c['store']->settings()]],
 ['configure'=>fn($c,$b)=>$c['store']->configure($b['settings']??null),'erase-caller'=>fn($c,$b)=>$c['store']->eraseCaller(V::field($b,'caller'),$c['actor'],$c['now'])]);
unset($pack['publicCommands']);
/** Twilio Voice webhook: verify the signature on the exact public URL, then return TwiML for the step. */
$pack['webhook']=function(Store $s,array $req,array $e,int $nowMs)use($xml){
 $raw=$req['raw'];if(mb_strlen($raw)>65536)return $xml('<Response/>',413);
 $u=parse_url($req['url']);$query=V::parseForm((string)($u['query']??''));$step=($query['step']??'')?:'incoming';$params=V::parseForm($raw);
 $origin=$u['scheme'].'://'.$u['host'].(isset($u['port'])?':'.$u['port']:'');$base=(!empty($e['CALLS_PUBLIC_URL'])?rtrim($e['CALLS_PUBLIC_URL'],'/'):$origin).'/api/call-handling/webhook';$signed=$base.(isset($u['query'])&&$u['query']!==''?'?'.$u['query']:'');
 if(!Signatures::twilio($signed,$params,$req['headers']['x-twilio-signature']??null,$e['TWILIO_AUTH_TOKEN']??''))return $xml('<Response><Reject/></Response>',403);
 try{return $xml($s->handle($step,$params,$base,V::isoMs($nowMs)));}catch(\Throwable){return $xml('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');}
};
return $pack;
