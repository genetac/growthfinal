<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Messaging;
use Alma\Growth\{Money,ScopedStore,Signatures,Transport,TransportError,V};

/** Messaging (PHP twin of ../store.ts and ../api.ts): SMS (Twilio) and WhatsApp (Meta Cloud API) with purpose-specific permission,
 * suppression, spend caps and signed callbacks. Nothing is sent live until a real provider test passes with the current settings
 * and the owner activates the channel; an unknown outcome is uncertain and never retried automatically. */
const STOP=['stop','stopall','unsubscribe','cancel','end','quit','atsisakyti'];const START=['start','unstop'];
function e164(mixed $v):string{$s=(string)preg_replace('/[\s()-]/u','',V::str($v??''));if(preg_match('/^\+[1-9]\d{6,14}$/',$s)!==1)V::bad('invalid_recipient','Use an international phone number like +37060000000.');return $s;}
/** SMS segments as carriers bill them (same rule as smsSegments in ../store.ts): GSM-7 basic characters cost one septet and extension
 * characters two, 160 in one message or 153 per part; otherwise UCS-2 UTF-16 code units, 70 or 67 per part. Parts are packed greedily. */
function segments(string $body):int{
 $chars=mb_str_split($body);$ext=['^','{','}',chr(92),'[','~',']','|','€',"\f"];
 $gsm=true;foreach($chars as $c)if(!in_array($c,$ext,true)&&preg_match('/^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&\'()*+,\-.\/:;<=>?¡ÄÖÑÜ§¿äöñüà]$/u',$c)!==1){$gsm=false;break;}
 $cost=fn(string $c)=>$gsm?(in_array($c,$ext,true)?2:1):intdiv(strlen((string)mb_convert_encoding($c,'UTF-16BE','UTF-8')),2);
 $total=0;foreach($chars as $c)$total+=$cost($c);if($total<=($gsm?160:70))return 1;
 $part=$gsm?153:67;$parts=1;$used=0;foreach($chars as $c){$k=$cost($c);if($used+$k>$part){$parts++;$used=0;}$used+=$k;}return $parts;
}
/** Meta: X-Hub-Signature-256 = "sha256=" + hex HMAC-SHA256 of the raw body with the app secret. */
function verifyMeta(string $raw,?string $header,string $secret):bool{return Signatures::hmacSha256($raw,$header,$secret);}
/** Real provider adapters. HTTP errors are definite (4xx) or retryable (5xx); a network failure throws and becomes uncertain in dispatch. */
function providerSend(array $e):\Closure{
 return function(array $msg)use($e):array{
  if($msg['channel']==='sms'){
   if(empty($e['TWILIO_ACCOUNT_SID'])||empty($e['TWILIO_AUTH_TOKEN']))return ['ok'=>false,'definite'=>true,'error'=>'Twilio credentials are not configured.'];
   $pairs=['To'=>$msg['to'],'From'=>$msg['sender'],'Body'=>$msg['body']??''];if(!empty($e['TWILIO_STATUS_CALLBACK']))$pairs['StatusCallback']=$e['TWILIO_STATUS_CALLBACK'];
   $r=Transport::fetch('https://api.twilio.com/2010-04-01/Accounts/'.rawurlencode($e['TWILIO_ACCOUNT_SID']).'/Messages.json',['method'=>'POST','headers'=>['authorization'=>'Basic '.base64_encode($e['TWILIO_ACCOUNT_SID'].':'.$e['TWILIO_AUTH_TOKEN']),'content-type'=>'application/x-www-form-urlencoded'],'body'=>V::form($pairs)]);
   $v=is_array($r['json']??null)?$r['json']:[];
   return $r['ok']&&!empty($v['sid'])?['ok'=>true,'providerId'=>$v['sid']]:['ok'=>false,'definite'=>$r['status']>=400&&$r['status']<500&&$r['status']!==429,'status'=>$r['status'],'error'=>$v['message']??('Twilio status '.$r['status'])];
  }
  if(empty($e['WHATSAPP_TOKEN']))return ['ok'=>false,'definite'=>true,'error'=>'WhatsApp credentials are not configured.'];
  $to=preg_replace('/\+/','',$msg['to'],1);
  $payload=isset($msg['template'])?['messaging_product'=>'whatsapp','to'=>$to,'type'=>'template','template'=>['name'=>$msg['template']['name'],'language'=>['code'=>$msg['template']['language']]]]:['messaging_product'=>'whatsapp','to'=>$to,'type'=>'text','text'=>['body'=>$msg['body']]];
  $r=Transport::fetch('https://graph.facebook.com/v20.0/'.rawurlencode($msg['sender']).'/messages',['method'=>'POST','headers'=>['authorization'=>'Bearer '.$e['WHATSAPP_TOKEN'],'content-type'=>'application/json'],'body'=>V::json($payload)]);
  $v=is_array($r['json']??null)?$r['json']:[];
  return $r['ok']&&!empty($v['messages'][0]['id'])?['ok'=>true,'providerId'=>$v['messages'][0]['id']]:['ok'=>false,'definite'=>$r['status']>=400&&$r['status']<500&&$r['status']!==429,'status'=>$r['status'],'error'=>$v['error']['message']??('WhatsApp status '.$r['status'])];
 };
}
final class Store extends ScopedStore {
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS msg_channels (tenant_id TEXT NOT NULL, channel TEXT NOT NULL, config_json TEXT NOT NULL, config_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,channel));
   CREATE TABLE IF NOT EXISTS msg_tests (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, config_hash TEXT NOT NULL, transport TEXT NOT NULL, ok INTEGER NOT NULL, provider_id TEXT, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS msg_recipients (tenant_id TEXT NOT NULL, phone TEXT NOT NULL, name TEXT, suppressed_sms INTEGER NOT NULL DEFAULT 0, suppressed_whatsapp INTEGER NOT NULL DEFAULT 0, last_inbound_whatsapp TEXT, PRIMARY KEY(tenant_id,phone));
   CREATE TABLE IF NOT EXISTS msg_permissions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, phone TEXT NOT NULL, channel TEXT NOT NULL, purpose TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('granted','withdrawn')), source TEXT NOT NULL, wording TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS msg_permissions_lookup ON msg_permissions(tenant_id,phone,channel,purpose,at);
   CREATE TABLE IF NOT EXISTS msg_outbox (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, phone TEXT NOT NULL, purpose TEXT NOT NULL, body TEXT, template_json TEXT,
    state TEXT NOT NULL CHECK(state IN ('queued','sending','sent','delivered','failed','uncertain','suppressed','blocked')), segments INTEGER NOT NULL, cost_minor INTEGER NOT NULL, month TEXT NOT NULL,
    provider_id TEXT, attempts INTEGER NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS msg_outbox_queue ON msg_outbox(tenant_id,state,created_at);
   CREATE UNIQUE INDEX IF NOT EXISTS msg_outbox_provider ON msg_outbox(channel,provider_id) WHERE provider_id IS NOT NULL;
   CREATE TABLE IF NOT EXISTS msg_events (tenant_id TEXT NOT NULL, event_key TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, PRIMARY KEY(tenant_id,event_key));
   CREATE TABLE IF NOT EXISTS msg_inbound (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, phone TEXT NOT NULL, body TEXT, at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
  foreach(['msg_permissions','msg_tests','msg_events'] as $t)self::appendOnly($this->db,$t);
 }
 /** Saving changed settings deactivates the channel until a new real test passes. Secrets stay in the environment. */
 public function configure(mixed $channel,mixed $input,mixed $expected):array{
  V::oneOf($channel,['sms','whatsapp'],'invalid_channel','Channel');
  $c=V::onlyKeys(V::plain($input,'invalid_channel'),['provider','sender','monthlyCapMinor','unitCostMinor','currency','templates'],'invalid_channel');
  $provider=V::oneOf($c['provider']??null,$channel==='sms'?['twilio']:['meta'],'invalid_channel','Provider');
  $sender=$channel==='sms'?(str_starts_with(V::field($c,'sender'),'+')?e164($c['sender']):V::text($c['sender']??null,11,'invalid_channel','Sender ID')):V::text($c['sender']??null,40,'invalid_channel','Phone number ID');
  $templates=null;if($channel==='whatsapp'){$ts=is_array($c['templates']??null)&&array_is_list($c['templates'])?$c['templates']:[];
   $templates=array_map(function($x){$t=V::onlyKeys(V::plain($x,'invalid_channel'),['name','language','purpose'],'invalid_channel');return ['name'=>V::text($t['name']??null,100,'invalid_channel','Template'),'language'=>V::text($t['language']??null,10,'invalid_channel','Language'),'purpose'=>V::oneOf($t['purpose']??null,['service','marketing'],'invalid_channel','Purpose')];},$ts);}
  $config=['provider'=>$provider,'sender'=>$sender,'monthlyCapMinor'=>Money::minor($c['monthlyCapMinor']??null,'Monthly cap'),'unitCostMinor'=>Money::minor($c['unitCostMinor']??null,'Unit cost'),'currency'=>Money::currency($c['currency']??null)];if($templates!==null)$config['templates']=$templates;
  $json=V::json($config);$hash=V::sha($json);
  return $this->tx(function()use($channel,$expected,$json,$hash){$old=$this->get('SELECT revision,config_hash FROM msg_channels WHERE tenant_id=? AND channel=?',$this->tenant,$channel);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','Settings changed; reload.');
   if($old)$this->run('UPDATE msg_channels SET config_json=?,config_hash=?,active=CASE WHEN config_hash=? THEN active ELSE 0 END,revision=revision+1 WHERE tenant_id=? AND channel=?',$json,$hash,$hash,$this->tenant,$channel);
   else $this->run('INSERT INTO msg_channels(tenant_id,channel,config_json,config_hash,active,revision) VALUES(?,?,?,?,0,1)',$this->tenant,$channel,$json,$hash);
   return ['channel'=>$channel,'revision'=>$expected+1,'active'=>(bool)(int)$this->get('SELECT active FROM msg_channels WHERE tenant_id=? AND channel=?',$this->tenant,$channel)['active']];});
 }
 private function channel(mixed $channel):array{$r=$this->get('SELECT * FROM msg_channels WHERE tenant_id=? AND channel=?',$this->tenant,V::str($channel));if(!$r)V::bad('unavailable','This channel is not configured.');return ['config'=>json_decode($r['config_json'],true),'hash'=>$r['config_hash'],'active'=>(bool)(int)$r['active']];}
 /** Send one test message through the real provider to a number the owner controls; recorded against the exact settings. */
 public function providerTest(mixed $channel,string $to,\Closure $send,string $transport,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$phone=e164($to);$ch=$this->channel($channel);$template=null;
  if($channel==='whatsapp'){foreach($ch['config']['templates']??[] as $t)if($t['purpose']==='service'){$template=$t;break;}if(!$template)V::bad('invalid_state','Add an approved service template to test WhatsApp.');}
  $msg=['channel'=>$channel,'to'=>$phone,'sender'=>$ch['config']['sender']]+($template?['template'=>['name'=>$template['name'],'language'=>$template['language']]]:['body'=>'Test message from your booking system. No reply needed.']);
  $result=$send($msg);
  $this->run('INSERT INTO msg_tests(tenant_id,id,channel,config_hash,transport,ok,provider_id,detail,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$channel,$ch['hash'],$transport,$result['ok']?1:0,$result['ok']?$result['providerId']:null,$result['ok']?null:mb_substr((string)$result['error'],0,300),$at,$who);
  return ['ok'=>$result['ok'],'transport'=>$transport];
 }
 /** The owner activates only after a successful live test with the current settings; a recording transport never qualifies. */
 public function activate(mixed $channel,mixed $active):array{
  return $this->tx(function()use($channel,$active){$ch=$this->channel($channel);
   if(V::truthy($active)&&!$this->get("SELECT 1 FROM msg_tests WHERE tenant_id=? AND channel=? AND config_hash=? AND transport='live' AND ok=1",$this->tenant,$channel,$ch['hash']))V::bad('invalid_state','Run a successful live provider test with the current settings first.');
   $this->run('UPDATE msg_channels SET active=? WHERE tenant_id=? AND channel=?',V::truthy($active)?1:0,$this->tenant,$channel);return ['channel'=>$channel,'active'=>$active];});
 }
 private function recipient(string $phone):array{$this->run('INSERT INTO msg_recipients(tenant_id,phone) VALUES(?,?) ON CONFLICT DO NOTHING',$this->tenant,$phone);return $this->get('SELECT * FROM msg_recipients WHERE tenant_id=? AND phone=?',$this->tenant,$phone);}
 /** Record permission evidence for a purpose and channel; the latest record decides. */
 public function recordPermission(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$phone=e164($in['phone']??null);$channel=V::oneOf($in['channel']??null,['sms','whatsapp']);$purpose=V::oneOf($in['purpose']??null,['service','marketing']);$state=V::oneOf($in['state']??null,['granted','withdrawn']);
  $source=V::text($in['source']??null,200,'invalid_permission','Where it was given');$wording=$state==='granted'&&$purpose==='marketing'?V::text($in['wording']??null,1000,'invalid_permission','The wording the customer agreed to'):V::optionalText($in['wording']??null,1000);
  return $this->tx(function()use($phone,$channel,$purpose,$state,$source,$wording,$at,$who){$this->recipient($phone);$this->run('INSERT INTO msg_permissions(tenant_id,id,phone,channel,purpose,state,source,wording,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$phone,$channel,$purpose,$state,$source,$wording,$at,$who);return ['phone'=>$phone,'channel'=>$channel,'purpose'=>$purpose,'state'=>$state];});
 }
 private function permitted(string $phone,string $channel,string $purpose):?string{
  $r=$this->recipient($phone);if((int)$r[$channel==='sms'?'suppressed_sms':'suppressed_whatsapp'])return 'The recipient opted out on this channel.';
  if($purpose==='service')return null;
  $p=$this->get('SELECT state FROM msg_permissions WHERE tenant_id=? AND phone=? AND channel=? AND purpose=? ORDER BY at DESC,rowid DESC LIMIT 1',$this->tenant,$phone,$channel,$purpose);
  return ($p['state']??null)==='granted'?null:'No current marketing permission for this channel.';
 }
 private function spent(string $channel,string $month):int{return (int)$this->get("SELECT coalesce(sum(cost_minor),0) n FROM msg_outbox WHERE tenant_id=? AND channel=? AND month=? AND state IN ('queued','sending','sent','delivered','uncertain')",$this->tenant,$channel,$month)['n'];}
 /** Queue a message after checking activation, permission, the WhatsApp service window and the monthly cap. */
 public function enqueue(array $in,string $now):array{
  $at=V::iso($now);$channel=V::oneOf($in['channel']??null,['sms','whatsapp']);$phone=e164($in['phone']??null);$purpose=V::oneOf($in['purpose']??null,['service','marketing']);
  return $this->command('messaging:enqueue',$in['requestKey']??null,$in,$now,function()use($in,$channel,$phone,$purpose,$at,$now){
   $ch=$this->channel($channel);if(!$ch['active'])V::bad('invalid_state','This channel is not active.');
   $reason=$this->permitted($phone,$channel,$purpose);if($reason)V::bad('forbidden',$reason);
   $body=null;$template=null;
   if(V::truthy($in['template']??null)){$t=null;foreach($ch['config']['templates']??[] as $x)if($x['name']===$in['template']){$t=$x;break;}if(!$t)V::bad('invalid_message','Unknown or unapproved template.');if($t['purpose']!==$purpose)V::bad('invalid_message','That template is approved for '.$t['purpose'].' messages.');$template=['name'=>$t['name'],'language'=>$t['language']];}
   else{$body=V::text($in['body']??null,1600,'invalid_message','A message');
    if($channel==='whatsapp'){$last=$this->recipient($phone)['last_inbound_whatsapp'];if(!$last||V::stamp($now)-V::stamp($last)>24*3600000)V::bad('invalid_message','Outside 24 hours of the customer’s last message, WhatsApp needs an approved template.');}}
   $seg=$channel==='sms'?segments($body):1;$cost=$seg*$ch['config']['unitCostMinor'];$month=substr($at,0,7);
   if($this->spent($channel,$month)+$cost>$ch['config']['monthlyCapMinor'])V::bad('over_budget','The monthly spending cap for this channel would be exceeded.');
   $id=V::newId();$this->run("INSERT INTO msg_outbox(tenant_id,id,channel,phone,purpose,body,template_json,state,segments,cost_minor,month,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?,?,?,?,?)",$this->tenant,$id,$channel,$phone,$purpose,$body,$template?V::json($template):null,$seg,$cost,$month,$at,$at);
   return ['id'=>$id,'state'=>'queued','segments'=>$seg,'costMinor'=>$cost];
  });
 }
 /** Send queued messages. Permission is re-checked at send time; a lost response becomes uncertain, not a retry. */
 public function dispatch(\Closure $send,string $now,int $limit=20):array|\stdClass{
  $at=V::iso($now);$n=V::whole($limit,1,200,'invalid_request','Batch size');$out=[];
  // A message left in "sending" by a process that stopped mid-call may have reached the provider: it becomes uncertain, never queued again.
  $stuck=$this->tx(fn()=>$this->run("UPDATE msg_outbox SET state='uncertain',error='Interrupted while sending; check the provider log before resending.',updated_at=? WHERE tenant_id=? AND state='sending' AND updated_at<?",$at,$this->tenant,V::isoMs(V::stamp($now)-10*60000)));
  if($stuck)$out['interrupted']=$stuck;
  $rows=$this->all("SELECT * FROM msg_outbox WHERE tenant_id=? AND state='queued' ORDER BY created_at LIMIT ?",$this->tenant,$n);
  foreach($rows as $r){
   if(!$this->tx(fn()=>$this->run("UPDATE msg_outbox SET state='sending',attempts=attempts+1,updated_at=? WHERE tenant_id=? AND id=? AND state='queued'",$at,$this->tenant,$r['id'])))continue;
   $channel=$r['channel'];$ch=$this->channel($channel);$reason=$ch['active']?$this->permitted($r['phone'],$channel,$r['purpose']):'The channel was deactivated.';
   if($reason){$this->tx(fn()=>$this->run("UPDATE msg_outbox SET state='suppressed',cost_minor=0,error=?,updated_at=? WHERE tenant_id=? AND id=?",$reason,$at,$this->tenant,$r['id']));$out['suppressed']=($out['suppressed']??0)+1;continue;}
   $msg=['channel'=>$channel,'to'=>$r['phone'],'sender'=>$ch['config']['sender']]+($r['template_json']?['template'=>json_decode($r['template_json'],true)]:['body'=>(string)$r['body']]);
   try{$res=$send($msg);}catch(\Throwable){$res=null;}
   // Only a definite refusal fails and only a rate limit (429, not accepted) is retried; anything else may have been accepted, so it is uncertain.
   $throttled=$res&&!$res['ok']&&($res['status']??null)===429;
   $state=$res===null?'uncertain':($res['ok']?'sent':($res['definite']?'failed':($throttled?((int)$r['attempts']+1>=3?'failed':'queued'):'uncertain')));
   $err=$res===null?'No response from the provider; check before resending.':($res['ok']?null:($state==='uncertain'?mb_substr('Ambiguous provider response: '.$res['error'],0,300).'; check the provider log before resending.':mb_substr((string)$res['error'],0,300)));
   $this->tx(fn()=>$this->run("UPDATE msg_outbox SET state=?,provider_id=?,error=?,cost_minor=CASE WHEN ?='failed' THEN 0 ELSE cost_minor END,updated_at=? WHERE tenant_id=? AND id=?",$state,$res&&$res['ok']?$res['providerId']:null,$err,$state,$at,$this->tenant,$r['id']));
   $out[$state]=($out[$state]??0)+1;
  }
  return $out?:new \stdClass;
 }
 /** Staff decide an uncertain message after checking the provider log; resending is a new, separately approved message. */
 public function resolveUncertain(string $id,mixed $outcome,string $note,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);V::oneOf($outcome,['sent','failed']);V::text($note,300,'invalid_request','How it was checked');
  return $this->tx(function()use($id,$outcome,$note,$at){$r=$this->get('SELECT state FROM msg_outbox WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$r)V::bad('not_found','Message not found.');if($r['state']!=='uncertain')V::bad('invalid_state','Only an uncertain message can be resolved.');
   $this->run("UPDATE msg_outbox SET state=?,error=?,cost_minor=CASE WHEN ?='failed' THEN 0 ELSE cost_minor END,updated_at=? WHERE tenant_id=? AND id=?",$outcome,'Resolved by staff: '.$note,$outcome,$at,$this->tenant,$id);return ['state'=>$outcome];});
 }
 /** Provider delivery status, applied once; delivered is never downgraded. */
 public function applyStatus(string $channel,string $providerId,string $status,string $eventKey,string $now):array{
  $at=V::iso($now);
  return $this->tx(function()use($channel,$providerId,$status,$eventKey,$at){if($this->get('SELECT 1 FROM msg_events WHERE tenant_id=? AND event_key=?',$this->tenant,$eventKey))return ['duplicate'=>true];
   $this->run('INSERT INTO msg_events(tenant_id,event_key,kind,detail,at) VALUES(?,?,?,?,?)',$this->tenant,$eventKey,'status',$channel.':'.$status,$at);
   $r=$this->get('SELECT state FROM msg_outbox WHERE tenant_id=? AND channel=? AND provider_id=?',$this->tenant,$channel,$providerId);if(!$r)return ['duplicate'=>false,'applied'=>false];
   $next=in_array($status,['delivered','read'],true)?'delivered':(in_array($status,['failed','undelivered'],true)?'failed':null);
   if(!$next||$r['state']==='delivered'||($next==='failed'&&$r['state']==='failed'))return ['duplicate'=>false,'applied'=>false];
   $this->run('UPDATE msg_outbox SET state=?,updated_at=? WHERE tenant_id=? AND channel=? AND provider_id=?',$next,$at,$this->tenant,$channel,$providerId);return ['duplicate'=>false,'applied'=>true,'state'=>$next];});
 }
 /** Inbound message: STOP words suppress the channel; START lifts suppression only (marketing still needs new permission). */
 public function inbound(string $channel,mixed $from,mixed $body,string $eventKey,string $now):array{
  $at=V::iso($now);$phone=e164($from);$text=V::str($body??'');$word=mb_strtolower(V::trim($text));$col=$channel==='sms'?'suppressed_sms':'suppressed_whatsapp';
  return $this->tx(function()use($channel,$phone,$text,$word,$col,$eventKey,$at){if($this->get('SELECT 1 FROM msg_events WHERE tenant_id=? AND event_key=?',$this->tenant,$eventKey))return ['duplicate'=>true];
   $this->run('INSERT INTO msg_events(tenant_id,event_key,kind,detail,at) VALUES(?,?,?,?,?)',$this->tenant,$eventKey,'inbound',$channel,$at);$this->recipient($phone);
   $this->run('INSERT INTO msg_inbound(tenant_id,id,channel,phone,body,at) VALUES(?,?,?,?,?,?)',$this->tenant,V::newId(),$channel,$phone,mb_substr($text,0,4000),$at);
   if($channel==='whatsapp')$this->run('UPDATE msg_recipients SET last_inbound_whatsapp=? WHERE tenant_id=? AND phone=?',$at,$this->tenant,$phone);
   if(in_array($word,STOP,true)){$this->run("UPDATE msg_recipients SET $col=1 WHERE tenant_id=? AND phone=?",$this->tenant,$phone);$this->run("UPDATE msg_outbox SET state='suppressed',cost_minor=0,error='Opted out',updated_at=? WHERE tenant_id=? AND phone=? AND channel=? AND state='queued'",$at,$this->tenant,$phone,$channel);
    $this->run("INSERT INTO msg_permissions(tenant_id,id,phone,channel,purpose,state,source,at,by_actor) VALUES(?,?,?,?,'marketing','withdrawn','inbound STOP',?,'customer')",$this->tenant,V::newId(),$phone,$channel,$at);return ['duplicate'=>false,'suppressed'=>true];}
   if(in_array($word,START,true)){$this->run("UPDATE msg_recipients SET $col=0 WHERE tenant_id=? AND phone=?",$this->tenant,$phone);return ['duplicate'=>false,'suppressed'=>false,'resumed'=>true];}
   return ['duplicate'=>false];});
 }
 public function outbox(?string $state=null):array{if($state)V::oneOf($state,['queued','sending','sent','delivered','failed','uncertain','suppressed','blocked']);
  return array_map(fn($r)=>['id'=>$r['id'],'channel'=>$r['channel'],'phone'=>$r['phone'],'purpose'=>$r['purpose'],'state'=>$r['state'],'segments'=>(int)$r['segments'],'costMinor'=>(int)$r['cost_minor'],'attempts'=>(int)$r['attempts'],'error'=>$r['error']?:null,'createdAt'=>$r['created_at']],
   $state?$this->all('SELECT * FROM msg_outbox WHERE tenant_id=? AND state=? ORDER BY created_at DESC LIMIT 500',$this->tenant,$state):$this->all('SELECT * FROM msg_outbox WHERE tenant_id=? ORDER BY created_at DESC LIMIT 500',$this->tenant));}
 public function status():array{return array_map(function($c){$r=$this->get('SELECT * FROM msg_channels WHERE tenant_id=? AND channel=?',$this->tenant,$c);if(!$r)return ['channel'=>$c,'configured'=>false];$cfg=json_decode($r['config_json'],true);$month=gmdate('Y-m');
  $test=$this->get('SELECT ok,transport,at FROM msg_tests WHERE tenant_id=? AND channel=? AND config_hash=? ORDER BY at DESC LIMIT 1',$this->tenant,$c,$r['config_hash']);
  return ['channel'=>$c,'configured'=>true,'active'=>(bool)(int)$r['active'],'provider'=>$cfg['provider'],'currency'=>$cfg['currency'],'spentThisMonthMinor'=>$this->spent($c,$month),'monthlyCapMinor'=>$cfg['monthlyCapMinor'],'lastTest'=>$test?['ok'=>(bool)(int)$test['ok'],'transport'=>$test['transport'],'at'=>$test['at']]:null,'revision'=>(int)$r['revision']];},['sms','whatsapp']);}
 public function inboundLog():array{return array_map(fn($r)=>['channel'=>$r['channel'],'phone'=>$r['phone'],'body'=>$r['body']?:'','at'=>$r['at']],$this->all('SELECT channel,phone,body,at FROM msg_inbound WHERE tenant_id=? ORDER BY at DESC,rowid DESC LIMIT 200',$this->tenant));}
 /** Every record for this person, selected by subject (not filtered from a capped list), so an access request is complete. */
 public function exportFor(string $phone):array{$p=e164($phone);return ['permissions'=>$this->all('SELECT channel,purpose,state,source,wording,at FROM msg_permissions WHERE tenant_id=? AND phone=? ORDER BY at,rowid',$this->tenant,$p),
  'messages'=>array_map(fn($r)=>['id'=>$r['id'],'channel'=>$r['channel'],'phone'=>$r['phone'],'purpose'=>$r['purpose'],'state'=>$r['state'],'segments'=>(int)$r['segments'],'costMinor'=>(int)$r['cost_minor'],'attempts'=>(int)$r['attempts'],'error'=>$r['error']?:null,'createdAt'=>$r['created_at']],$this->all('SELECT * FROM msg_outbox WHERE tenant_id=? AND phone=? ORDER BY created_at DESC,rowid DESC',$this->tenant,$p)),
  'inbound'=>array_map(fn($r)=>['channel'=>$r['channel'],'phone'=>$r['phone'],'body'=>$r['body']?:'','at'=>$r['at']],$this->all('SELECT channel,phone,body,at FROM msg_inbound WHERE tenant_id=? AND phone=? ORDER BY at DESC,rowid DESC',$this->tenant,$p))];}
 /** Erasure removes message content and inbound text; suppression and permission history stay so the person is not contacted again. */
 public function erase(string $phone):array{$p=e164($phone);return $this->tx(function()use($p){$this->run('UPDATE msg_outbox SET body=NULL,template_json=NULL WHERE tenant_id=? AND phone=?',$this->tenant,$p);$this->run('UPDATE msg_inbound SET body=NULL WHERE tenant_id=? AND phone=?',$this->tenant,$p);$this->run('UPDATE msg_recipients SET name=NULL WHERE tenant_id=? AND phone=?',$this->tenant,$p);return ['erased'=>true,'retained'=>'Opt-out and permission history are kept to prevent further contact.'];});}
}
$json=fn(int $status,array $body)=>['status'=>$status,'body'=>$body];
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['status'=>fn($c,$p)=>['channels'=>$c['store']->status()],'outbox'=>fn($c,$p)=>['messages'=>$c['store']->outbox(($p['state']??'')?:null)],'inbound'=>fn($c,$p)=>['messages'=>$c['store']->inboundLog()],'export'=>fn($c,$p)=>$c['store']->exportFor((string)($p['phone']??''))],
 'commands'=>[
  'configure'=>fn($c,$b)=>$c['store']->configure($b['channel']??null,$b['config']??null,$b['revision']??null),
  'provider-test'=>fn($c,$b)=>$c['store']->providerTest($b['channel']??null,V::field($b,'to'),providerSend(getenv()),'live',$c['actor'],$c['now']),
  'activate'=>fn($c,$b)=>$c['store']->activate($b['channel']??null,$b['active']??null),
  'permission'=>function($c,$b){unset($b['action']);return $c['store']->recordPermission($b,$c['actor'],$c['now']);},
  'enqueue'=>fn($c,$b)=>$c['store']->enqueue($b,$c['now']),
  'dispatch'=>fn($c,$b)=>$c['store']->dispatch(providerSend(getenv()),$c['now']),
  'resolve-uncertain'=>fn($c,$b)=>$c['store']->resolveUncertain(V::field($b,'id'),$b['outcome']??null,V::field($b,'note'),$c['actor'],$c['now']),
  'erase'=>fn($c,$b)=>$c['store']->erase(V::field($b,'phone')),
 ],
 /** Signed provider callbacks: Twilio (form, X-Twilio-Signature) or Meta (JSON, X-Hub-Signature-256). Nothing is applied unless verified. */
 'webhook'=>function(Store $s,array $req,array $e,int $nowMs)use($json){
  $raw=$req['raw'];if(mb_strlen($raw)>262144)return $json(413,['error'=>'Too large.']);$provider=$req['query']['provider']??null;$now=V::isoMs($nowMs);
  try{
   if($provider==='twilio'){
    $params=V::parseForm($raw);$url=!empty($e['MESSAGING_PUBLIC_URL'])?rtrim($e['MESSAGING_PUBLIC_URL'],'/').'/api/messaging/webhook?provider=twilio':$req['url'];
    if(!Signatures::twilio($url,$params,$req['headers']['x-twilio-signature']??null,$e['TWILIO_AUTH_TOKEN']??''))return $json(403,['error'=>'Invalid signature.']);
    if(V::truthy($params['MessageStatus']??null)&&V::truthy($params['MessageSid']??null))return $json(200,$s->applyStatus('sms',$params['MessageSid'],$params['MessageStatus'],'twilio:'.$params['MessageSid'].':'.$params['MessageStatus'],$now));
    if(V::truthy($params['From']??null)&&V::truthy($params['MessageSid']??null))return $json(200,$s->inbound('sms',$params['From'],$params['Body']??'','twilio:in:'.$params['MessageSid'],$now));
    return $json(200,['ignored'=>true]);
   }
   if($provider==='meta'){
    if(!verifyMeta($raw,$req['headers']['x-hub-signature-256']??null,$e['WHATSAPP_APP_SECRET']??''))return $json(403,['error'=>'Invalid signature.']);
    $body=json_decode($raw,true,512,JSON_THROW_ON_ERROR);$results=[];
    foreach(($body['entry']??[]) as $entry)foreach(($entry['changes']??[]) as $change){$v=$change['value']??[];
     foreach(($v['messages']??[]) as $m)$results[]=$s->inbound('whatsapp','+'.preg_replace('/^\+/','',V::str($m['from']??null)),$m['text']['body']??'','meta:in:'.V::str($m['id']??null),$now);
     foreach(($v['statuses']??[]) as $st)$results[]=$s->applyStatus('whatsapp',V::str($st['id']??null),V::str($st['status']??null),'meta:'.V::str($st['id']??null).':'.V::str($st['status']??null),$now);}
    return $json(200,['results'=>$results]);
   }
   return $json(400,['error'=>'Unknown provider.']);
  }catch(\Throwable){return $json(400,['error'=>'Not processed.']);}
 },
 /** Meta subscription handshake: echo the challenge only for the configured verify token. */
 'webhookGet'=>function(array $req,array $e)use($json){$p=$req['query'];
  if(($p['hub.mode']??null)==='subscribe'&&!empty($e['WHATSAPP_VERIFY_TOKEN'])&&($p['hub.verify_token']??null)===$e['WHATSAPP_VERIFY_TOKEN'])return ['status'=>200,'text'=>(string)($p['hub.challenge']??''),'contentType'=>'text/plain'];
  return $json(403,['error'=>'Forbidden.']);
 }];
