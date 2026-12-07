<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Automations;
use Alma\Growth\{Queue,QueueStore,Signatures,Time,Transport,TransportError,V};

/** Automations (PHP twin of ../store.ts and ../api.ts): typed rules (a schedule or a signed inbound webhook), conditions on the payload,
 * then staff tasks or signed outbound webhooks to owner-approved hosts. Rules start disabled; each event runs once, chains stop after a
 * few hops, rules have hourly caps, and an outbound call with an unknown outcome is uncertain, not retried. Runs with $contract in scope. */
const MAX_HOPS=3;const DAYS=['mon','tue','wed','thu','fri','sat','sun'];
/** JavaScript `undefined`, so a missing path and a JSON null stay different, as in Node. */
final class Missing {}
function pick(mixed $o,string $path):mixed{$v=$o;foreach(explode('.',$path) as $k){if(is_array($v)&&array_key_exists($k,$v))$v=$v[$k];else return new Missing;}return $v;}
/** String(v) for a JSON value or undefined. */
function str(mixed $v):string{return $v instanceof Missing?'undefined':V::str($v);}
/** Number(v): null and '' are 0, booleans 0/1, numeric text its value, anything else NaN. */
function num(mixed $v):float{if($v===null)return 0.0;if(is_bool($v))return $v?1.0:0.0;if(is_int($v)||is_float($v))return (float)$v;if(is_string($v)){$t=V::trim($v);if($t==='')return 0.0;return is_numeric($t)?(float)$t:NAN;}return NAN;}
/** Fill {{payload.path}} placeholders with text values only; anything else becomes empty. */
function fill(string $template,mixed $payload):string{return (string)preg_replace_callback('/\{\{\s*payload\.([a-zA-Z0-9_.]+)\s*\}\}/',function($m)use($payload){$v=pick($payload,$m[1]);return is_string($v)||is_int($v)||is_float($v)||is_bool($v)?mb_substr(V::str($v),0,500):'';},$template);}
/** new URL(u).toString() for an absolute https URL: lower-case host, a path of at least "/". */
function href(array $u):string{return strtolower($u['scheme']).'://'.strtolower($u['host']).(isset($u['port'])&&!(strtolower($u['scheme'])==='https'&&$u['port']===443)?':'.$u['port']:'').(($u['path']??'')!==''?$u['path']:'/').(isset($u['query'])?'?'.$u['query']:'').(isset($u['fragment'])?'#'.$u['fragment']:'');}
final class Store extends QueueStore {
 public function migrate():void{
  parent::migrate();
  $this->db->exec("CREATE TABLE IF NOT EXISTS auto_settings (tenant_id TEXT PRIMARY KEY, hosts_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS auto_rules (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, trigger_json TEXT NOT NULL, conditions_json TEXT NOT NULL, actions_json TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0, max_per_hour INTEGER NOT NULL, secret TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS auto_runs (tenant_id TEXT NOT NULL, id TEXT NOT NULL, rule_id TEXT NOT NULL, event_key TEXT NOT NULL, hop INTEGER NOT NULL, outcome TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, at_ms INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,rule_id,event_key));
   CREATE TABLE IF NOT EXISTS auto_deliveries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, run_id TEXT NOT NULL, rule_id TEXT NOT NULL, url TEXT NOT NULL, body TEXT NOT NULL, hop INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','sent','failed','uncertain')), attempts INTEGER NOT NULL DEFAULT 0, last_status INTEGER, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
 }
 /** Outbound webhooks may only go to hosts the owner lists here. */
 public function setHosts(mixed $hosts):array{
  if(!is_array($hosts)||!array_is_list($hosts)||count($hosts)>20)V::bad('invalid_settings','List up to 20 hosts.');
  $clean=array_values(array_unique(array_map(function($h){$s=mb_strtolower(V::text($h,253,'invalid_settings','Host'));if(preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/',$s)!==1||preg_match('/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/',$s)===1)V::bad('invalid_settings','Use public host names only.');return $s;},$hosts)));
  $this->run('INSERT INTO auto_settings(tenant_id,hosts_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET hosts_json=excluded.hosts_json',$this->tenant,V::json($clean));return ['hosts'=>$clean];
 }
 private function hosts():array{$r=$this->get('SELECT hosts_json FROM auto_settings WHERE tenant_id=?',$this->tenant);return $r?json_decode($r['hosts_json'],true):[];}
 private function validate(mixed $input):array{
  $r=V::onlyKeys(V::plain($input,'invalid_rule'),['name','trigger','conditions','actions','maxPerHour'],'invalid_rule');$t=V::plain($r['trigger']??null,'invalid_rule');
  if(($t['type']??null)==='schedule'){$wd=$t['weekdays']??null;if(!is_array($wd)||!array_is_list($wd)||!$wd||array_filter($wd,fn($d)=>!in_array($d,DAYS,true))||Time::clockMinutes($t['time']??null)<0)V::bad('invalid_rule','A schedule needs weekdays and a time.');$trigger=['type'=>'schedule','weekdays'=>$wd,'time'=>V::str($t['time']),'zone'=>Time::validZone($t['zone']??null)];}
  elseif(($t['type']??null)==='webhook')$trigger=['type'=>'webhook'];else V::bad('invalid_rule','Choose a schedule or webhook trigger.');
  $cs=is_array($r['conditions']??null)&&array_is_list($r['conditions'])?array_slice($r['conditions'],0,10):[];
  $conditions=array_map(function($c){$x=V::plain($c,'invalid_rule');if(!is_string($x['path']??null)||preg_match('/^[a-zA-Z0-9_.]{1,100}$/',$x['path'])!==1)V::bad('invalid_rule','A condition path is invalid.');
   $o=['path'=>$x['path'],'op'=>V::oneOf($x['op']??null,['equals','contains','exists','gt','lt'],'invalid_rule','Operator')];if(array_key_exists('value',$x))$o['value']=is_int($x['value'])||is_float($x['value'])?$x['value']:V::text($x['value'],200,'invalid_rule','Value');return $o;},$cs);
  $as=$r['actions']??null;if(!is_array($as)||!array_is_list($as)||!$as||count($as)>5)V::bad('invalid_rule','Add 1–5 actions.');
  $hosts=$this->hosts();
  $actions=array_map(function($a)use($hosts){$x=V::plain($a,'invalid_rule');
   if(($x['type']??null)==='task')return ['type'=>'task','title'=>V::text($x['title']??null,200,'invalid_rule','Task title')];
   if(($x['type']??null)==='webhook'){$u=parse_url(V::str($x['url']??null));if(!$u||empty($u['scheme'])||empty($u['host']))V::bad('invalid_rule','The webhook address is invalid.');
    try{Transport::destination(V::str($x['url']??null),$hosts);}catch(TransportError){V::bad('invalid_rule','Webhooks go only to https hosts the owner approved.');}
    $body=[];foreach(array_slice(V::plain($x['body']??[],'invalid_rule'),0,30,true) as $k=>$v)$body[V::text((string)$k,60,'invalid_rule','Field')]=V::text($v,1000,'invalid_rule','Field template');
    return ['type'=>'webhook','url'=>href($u),'body'=>$body?:new \stdClass];}
   V::bad('invalid_rule','Unknown action.');},$as);
  return ['name'=>V::text($r['name']??null,120,'invalid_rule','Name'),'trigger'=>$trigger,'conditions'=>$conditions,'actions'=>$actions,'maxPerHour'=>V::whole($r['maxPerHour']??20,1,1000,'invalid_rule','Hourly cap')];
 }
 /** Saving a rule changes nothing live: it is (re)disabled until the owner enables it again. */
 public function saveRule(string $ruleId,mixed $input,mixed $expected):array{
  V::id($ruleId);$v=$this->validate($input);
  return $this->tx(function()use($ruleId,$v,$expected){$old=$this->get('SELECT revision,secret FROM auto_rules WHERE tenant_id=? AND id=?',$this->tenant,$ruleId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The rule changed; reload.');
   $secret=$old['secret']??null;$shown=null;$hooks=$v['trigger']['type']==='webhook'||array_filter($v['actions'],fn($a)=>$a['type']==='webhook');
   if($hooks&&!$secret){$secret=rtrim(strtr(base64_encode(random_bytes(24)),'+/','-_'),'=');$shown=$secret;}
   $args=[$v['name'],V::json($v['trigger']),V::json($v['conditions']),V::json($v['actions']),$v['maxPerHour'],$secret];
   if($old)$this->run('UPDATE auto_rules SET name=?,trigger_json=?,conditions_json=?,actions_json=?,max_per_hour=?,secret=?,enabled=0,revision=revision+1 WHERE tenant_id=? AND id=?',...[...$args,$this->tenant,$ruleId]);
   else $this->run('INSERT INTO auto_rules(tenant_id,id,name,trigger_json,conditions_json,actions_json,max_per_hour,secret,enabled,revision) VALUES(?,?,?,?,?,?,?,?,0,1)',$this->tenant,$ruleId,...$args);
   return ['id'=>$ruleId,'revision'=>$expected+1,'enabled'=>false]+($shown?['webhookSecret'=>$shown,'note'=>'Shown once. Inbound requests and outbound deliveries are signed as X-Growth-Signature: sha256=<hex HMAC of the raw body>.']:[]);});
 }
 public function enable(string $ruleId,mixed $enabled):array{if(!is_bool($enabled))V::bad('invalid_request','Enabled must be true or false.');return $this->tx(function()use($ruleId,$enabled){if(!$this->get('SELECT 1 FROM auto_rules WHERE tenant_id=? AND id=?',$this->tenant,$ruleId))V::bad('not_found','Rule not found.');$this->run('UPDATE auto_rules SET enabled=? WHERE tenant_id=? AND id=?',$enabled?1:0,$this->tenant,$ruleId);return ['id'=>$ruleId,'enabled'=>$enabled];});}
 private function rule(string $ruleId):array{$r=$this->get('SELECT * FROM auto_rules WHERE tenant_id=? AND id=?',$this->tenant,$ruleId);if(!$r)V::bad('not_found','Rule not found.');return $r;}
 private function matches(array $conditions,mixed $payload):bool{foreach($conditions as $c){$v=pick($payload,$c['path']);$cv=array_key_exists('value',$c)?$c['value']:new Missing;
  $ok=match($c['op']){'exists'=>!($v instanceof Missing)&&$v!==null,'equals'=>str($v)===str($cv),'contains'=>is_string($v)&&str_contains(mb_strtolower($v),mb_strtolower(str($cv))),
   default=>(function()use($v,$cv,$c){$n=$v instanceof Missing?NAN:num($v);$m=$cv instanceof Missing?NAN:num($cv);return is_finite($n)&&is_finite($m)&&($c['op']==='gt'?$n>$m:$n<$m);})()};
  if(!$ok)return false;}return true;}
 /** Run one rule for one event, once per event key. */
 private function fire(array $r,string $eventKey,mixed $payload,int $hop,string $now):array{
  $at=V::iso($now);$ms=V::stamp($now);$ruleId=$r['id'];
  return $this->tx(function()use($r,$eventKey,$payload,$hop,$now,$at,$ms,$ruleId){
   if($this->get('SELECT 1 FROM auto_runs WHERE tenant_id=? AND rule_id=? AND event_key=?',$this->tenant,$ruleId,$eventKey))return ['outcome'=>'duplicate'];
   $record=function(string $outcome,?string $detail=null)use($ruleId,$eventKey,$hop,$at,$ms){$id=V::newId();$this->run('INSERT INTO auto_runs(tenant_id,id,rule_id,event_key,hop,outcome,detail,at,at_ms) VALUES(?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$ruleId,$eventKey,$hop,$outcome,$detail,$at,$ms);return $id;};
   if(!(int)$r['enabled']){$record('skipped','disabled');return ['outcome'=>'disabled'];}
   if($hop>=MAX_HOPS){$record('blocked','loop limit');return ['outcome'=>'loop_blocked'];}
   $recent=(int)$this->get("SELECT count(*) n FROM auto_runs WHERE tenant_id=? AND rule_id=? AND outcome='done' AND at_ms>?",$this->tenant,$ruleId,$ms-3600000)['n'];
   if($recent>=(int)$r['max_per_hour']){$record('blocked','hourly cap');return ['outcome'=>'rate_limited'];}
   if(!$this->matches(json_decode($r['conditions_json'],true),$payload)){$record('skipped','conditions not met');return ['outcome'=>'no_match'];}
   $runId=$record('done');$tasks=0;$deliveries=0;
   foreach(json_decode($r['actions_json'],true) as $a){
    if($a['type']==='task'){$this->create(['title'=>fill($a['title'],$payload)?:'Automation task','data'=>['rule'=>$ruleId,'event'=>mb_substr(V::json($payload),0,4000)]],'automation:'.$ruleId,$now);$tasks++;}
    else{$b=[];foreach($a['body'] as $k=>$v)$b[(string)$k]=fill($v,$payload);$this->run("INSERT INTO auto_deliveries(tenant_id,id,run_id,rule_id,url,body,hop,state,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?)",$this->tenant,V::newId(),$runId,$ruleId,$a['url'],V::json((object)$b),$hop+1,$at);$deliveries++;}
   }
   return ['outcome'=>'done','runId'=>$runId,'tasks'=>$tasks,'deliveries'=>$deliveries];
  });
 }
 /** Signed inbound event. The caller supplies an event ID for deduplication and the hop count it received. */
 public function inbound(string $ruleId,string $raw,?string $signature,?string $hopHeader,string $now):array{
  $r=$this->rule(V::id($ruleId));if((json_decode($r['trigger_json'],true)['type']??null)!=='webhook')V::bad('unavailable','This rule has no webhook trigger.');
  if(!Signatures::hmacSha256($raw,$signature,(string)($r['secret']??'')))V::bad('forbidden','Invalid signature.');
  try{$payload=json_decode($raw,true,512,JSON_THROW_ON_ERROR);}catch(\JsonException){V::bad('invalid_body','The body must be JSON.');}
  $eventId=pick($payload,'eventId');if(!is_string($eventId)||preg_match('/^[A-Za-z0-9_.:-]{6,128}$/',$eventId)!==1)V::bad('invalid_body','Send an eventId of 6–128 characters.');
  $hop=V::truthy($hopHeader)?V::whole(($n=num($hopHeader))==floor($n)&&is_finite($n)?(int)$n:$n,0,100,'invalid_body','Hop'):0;return $this->fire($r,'event:'.V::sha($eventId),$payload,$hop,$now);
 }
 /** Fire schedule rules whose time has passed today in their zone; each runs once per local day. Call from the host's scheduler. */
 public function runDue(string $now):array{$out=[];
  foreach($this->all('SELECT * FROM auto_rules WHERE tenant_id=? AND enabled=1',$this->tenant) as $r){$t=json_decode($r['trigger_json'],true);if($t['type']!=='schedule')continue;
   $p=Time::localParts($t['zone'],V::stamp($now));if(!in_array($p['weekday'],$t['weekdays'],true)||Time::clockMinutes($p['time'])<Time::clockMinutes($t['time']))continue;
   $out[$r['id']]=$this->fire($r,'schedule:'.$p['date'],['date'=>$p['date'],'time'=>$t['time']],0,$now)['outcome'];}
  return ['fired'=>$out?:new \stdClass];}
 /** Deliver queued webhooks: signed, idempotent by delivery ID, three attempts for server errors; a timeout or network failure becomes uncertain. */
 public function dispatch(string $now,int $timeoutMs=10000):array|\stdClass{
  $at=V::iso($now);$out=[];
  foreach($this->all("SELECT d.*,r.secret FROM auto_deliveries d JOIN auto_rules r ON r.tenant_id=d.tenant_id AND r.id=d.rule_id WHERE d.tenant_id=? AND d.state='queued' ORDER BY d.updated_at LIMIT 50",$this->tenant) as $d){
   $secret=(string)($d['secret']??'');if($secret===''){$this->tx(fn()=>$this->run("UPDATE auto_deliveries SET state='failed',updated_at=? WHERE tenant_id=? AND id=?",$at,$this->tenant,$d['id']));$out['failed']=($out['failed']??0)+1;continue;}
   $status=null;
   try{$res=Transport::fetch($d['url'],['method'=>'POST','allowedHosts'=>$this->hosts(),'headers'=>['content-type'=>'application/json','x-growth-signature'=>Signatures::signHmacSha256($d['body'],$secret),'x-growth-hop'=>(string)$d['hop'],'idempotency-key'=>$d['id']],'body'=>$d['body']],$timeoutMs);
    $status=$res['status'];$state=$res['ok']?'sent':($status>=500||$status===429?((int)$d['attempts']+1>=3?'failed':'queued'):'failed');}
   catch(TransportError $error){$state=$error->destinationDenied?'failed':'uncertain';}
   catch(\Throwable){$state='uncertain';}
   $this->tx(fn()=>$this->run('UPDATE auto_deliveries SET state=?,attempts=attempts+1,last_status=?,updated_at=? WHERE tenant_id=? AND id=?',$state,$status,$at,$this->tenant,$d['id']));$out[$state]=($out[$state]??0)+1;}
  return $out?:new \stdClass;
 }
 /** Staff decide an uncertain delivery after checking the receiving system; resend creates a fresh attempt with the same idempotency key. */
 public function resolveDelivery(string $id,mixed $outcome):array{V::oneOf($outcome,['sent','resend','failed']);return $this->tx(function()use($id,$outcome){$d=$this->get('SELECT state FROM auto_deliveries WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$d)V::bad('not_found','Delivery not found.');if($d['state']!=='uncertain')V::bad('invalid_state','Only an uncertain delivery can be resolved.');
  $next=$outcome==='resend'?'queued':$outcome;$this->run('UPDATE auto_deliveries SET state=? WHERE tenant_id=? AND id=?',$next,$this->tenant,$id);return ['state'=>$next];});}
 public function rules():array{return array_map(fn($r)=>['id'=>$r['id'],'name'=>$r['name'],'trigger'=>json_decode($r['trigger_json'],true),'conditions'=>json_decode($r['conditions_json'],true),'actions'=>json_decode($r['actions_json'],true),'enabled'=>(bool)(int)$r['enabled'],'maxPerHour'=>(int)$r['max_per_hour'],'revision'=>(int)$r['revision']],$this->all('SELECT * FROM auto_rules WHERE tenant_id=? ORDER BY id',$this->tenant));}
 public function runs(?string $ruleId=null):array{return array_map(fn($r)=>['id'=>$r['id'],'rule'=>$r['rule_id'],'outcome'=>$r['outcome'],'detail'=>$r['detail']?:null,'hop'=>(int)$r['hop'],'at'=>$r['at']],$ruleId?$this->all('SELECT * FROM auto_runs WHERE tenant_id=? AND rule_id=? ORDER BY at_ms DESC,rowid DESC LIMIT 200',$this->tenant,$ruleId):$this->all('SELECT * FROM auto_runs WHERE tenant_id=? ORDER BY at_ms DESC,rowid DESC LIMIT 200',$this->tenant));}
 public function deliveries():array{return array_map(fn($d)=>['id'=>$d['id'],'rule'=>$d['rule_id'],'url'=>$d['url'],'state'=>$d['state'],'attempts'=>(int)$d['attempts'],'lastStatus'=>$d['last_status']===null?null:(int)$d['last_status'],'at'=>$d['updated_at']],$this->all('SELECT id,rule_id,url,state,attempts,last_status,updated_at FROM auto_deliveries WHERE tenant_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 200',$this->tenant));}
}
$pack=Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['rules'=>fn($c,$p)=>['rules'=>$c['store']->rules()],'runs'=>fn($c,$p)=>['runs'=>$c['store']->runs(($p['rule']??'')?:null)],'deliveries'=>fn($c,$p)=>['deliveries'=>$c['store']->deliveries()]],
 ['set-hosts'=>fn($c,$b)=>$c['store']->setHosts($b['hosts']??null),'save-rule'=>fn($c,$b)=>$c['store']->saveRule(V::field($b,'id'),$b['rule']??null,$b['revision']??null),'enable'=>fn($c,$b)=>$c['store']->enable(V::field($b,'id'),$b['enabled']??null),
  'run-due'=>fn($c,$b)=>$c['store']->runDue($c['now']),'dispatch'=>fn($c,$b)=>$c['store']->dispatch($c['now']),'resolve-delivery'=>fn($c,$b)=>$c['store']->resolveDelivery(V::field($b,'id'),$b['outcome']??null)]);
unset($pack['publicCommands']);
/** Signed inbound events: POST /api/automations/webhook?rule=<id> with X-Growth-Signature over the raw body. */
$pack['webhook']=function(Store $s,array $req,array $env,int $nowMs){
 if(mb_strlen($req['raw'])>65536)return ['status'=>413,'body'=>['error'=>'Too large.']];
 try{return ['status'=>200,'body'=>$s->inbound(V::str(($req['query']['rule']??'')?:''),$req['raw'],$req['headers']['x-growth-signature']??null,$req['headers']['x-growth-hop']??null,V::isoMs($nowMs))];}
 catch(\Throwable $e){$f=\Alma\Growth\Api::failure($e);return ['status'=>$f['status'],'body'=>$f['body']];}
};
return $pack;
