<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\SiteAnalytics;
use Alma\Growth\{ScopedStore,Time,V};

/** First-party analytics (PHP twin of ../store.ts and ../api.ts): consented, allow-listed events without IP, user agent or
 * cookies; days outside a collection period are unknown, never zero. */
final class Store extends ScopedStore {
 private static function clean(mixed $v,int $max):?string{$s=V::optionalText($v,$max);if(!$s)return null;$c=substr((string)preg_replace('/[^a-z0-9._-]/','',mb_strtolower($s)),0,$max);return $c===''?null:$c;}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS analytics_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS analytics_periods (tenant_id TEXT NOT NULL, started_on TEXT NOT NULL, stopped_on TEXT, PRIMARY KEY(tenant_id,started_on));
   CREATE TABLE IF NOT EXISTS analytics_daily (tenant_id TEXT NOT NULL, day TEXT NOT NULL, event TEXT NOT NULL, path TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, campaign TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(tenant_id,day,event,path,source,medium,campaign));
   CREATE TABLE IF NOT EXISTS analytics_seen (tenant_id TEXT NOT NULL, event_hash TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(tenant_id,event_hash));");
 }
 /** Turning collection on or off records a period boundary on that day. */
 public function configure(mixed $input,string $now):array{
  $s=V::onlyKeys(V::plain($input,'invalid_settings'),['events','goals','collecting'],'invalid_settings');if(!is_bool($s['collecting']??null))V::bad('invalid_settings','Collecting must be true or false.');
  $ev=$s['events']??null;if(!is_array($ev)||!array_is_list($ev)||!$ev||count($ev)>50)V::bad('invalid_settings','List 1–50 event names.');
  $events=array_values(array_unique(array_map(function($e){$n=self::clean($e,40);if(!$n)V::bad('invalid_settings','Event names use letters, digits, dot, dash and underscore.');return $n;},$ev)));
  $goals=[];foreach(V::plain($s['goals']??[],'invalid_settings') as $g=>$e){$n=self::clean($e,40);if(!$n||!in_array($n,$events,true))V::bad('invalid_settings','Each goal must name an allowed event.');$goals[V::text((string)$g,60,'invalid_settings','Goal')]=$n;}
  $day=substr(V::iso($now),0,10);$collecting=$s['collecting'];
  return $this->tx(function()use($events,$goals,$collecting,$day){
   $prev=$this->get('SELECT settings_json FROM analytics_settings WHERE tenant_id=?',$this->tenant);$was=$prev?(bool)(json_decode($prev['settings_json'],true)['collecting']??false):false;
   $this->run('INSERT INTO analytics_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',$this->tenant,V::json(['events'=>$events,'goals'=>(object)$goals,'collecting'=>$collecting]));
   if(!$was&&$collecting)$this->run('INSERT INTO analytics_periods(tenant_id,started_on) VALUES(?,?) ON CONFLICT DO NOTHING',$this->tenant,$day);
   if($was&&!$collecting)$this->run('UPDATE analytics_periods SET stopped_on=? WHERE tenant_id=? AND stopped_on IS NULL',$day,$this->tenant);
   return ['events'=>$events,'goals'=>$goals?:new \stdClass,'collecting'=>$collecting];
  });
 }
 private function settings():array{$r=$this->get('SELECT settings_json FROM analytics_settings WHERE tenant_id=?',$this->tenant);return $r?json_decode($r['settings_json'],true):['events'=>[],'goals'=>[],'collecting'=>false];}
 /** Record one event. Without consent or outside the allow-list nothing is stored; a repeated event ID counts once. */
 public function track(mixed $input,string $now):array{
  $e=V::onlyKeys(V::plain($input,'invalid_event'),['event','path','consent','eventId','source','medium','campaign'],'invalid_event');$s=$this->settings();
  if(!$s['collecting'])return ['recorded'=>false,'reason'=>'not-collecting'];
  if(($e['consent']??null)!==true)return ['recorded'=>false,'reason'=>'no-consent'];
  $event=self::clean($e['event']??null,40);if(!$event||!in_array($event,$s['events'],true))return ['recorded'=>false,'reason'=>'not-allowed'];
  $rawPath=V::str($e['path']??'/');if(mb_strlen($rawPath)>300||!str_starts_with($rawPath,'/'))V::bad('invalid_event','Send the page path only.');
  $path=preg_split('/[?#]/',$rawPath)[0];$id=V::text($e['eventId']??null,64,'invalid_event','Event ID');$day=substr(V::iso($now),0,10);$hash=V::sha('analytics-event-v1:'.$id);
  return $this->tx(function()use($hash,$day,$event,$path,$e){
   if($this->get('SELECT 1 FROM analytics_seen WHERE tenant_id=? AND event_hash=?',$this->tenant,$hash))return ['recorded'=>false,'reason'=>'duplicate'];
   $this->run('INSERT INTO analytics_seen(tenant_id,event_hash,day) VALUES(?,?,?)',$this->tenant,$hash,$day);
   $this->run('INSERT INTO analytics_daily(tenant_id,day,event,path,source,medium,campaign,count) VALUES(?,?,?,?,?,?,?,1) ON CONFLICT DO UPDATE SET count=count+1',$this->tenant,$day,$event,$path,self::clean($e['source']??null,60)??'(direct)',self::clean($e['medium']??null,60)??'(none)',self::clean($e['campaign']??null,80)??'(none)');
   $this->run('DELETE FROM analytics_seen WHERE tenant_id=? AND day<?',$this->tenant,Time::addDays($day,-2));return ['recorded'=>true];
  });
 }
 private function covered(string $day):bool{return (bool)$this->get('SELECT 1 FROM analytics_periods WHERE tenant_id=? AND started_on<=? AND (stopped_on IS NULL OR stopped_on>?)',$this->tenant,$day,$day);}
 /** Daily totals and goals; days outside a collection period are reported as unknown (null). */
 public function report(string $from,string $to):array{
  if(!V::isDate($from)||!V::isDate($to)||$to<$from||(V::stamp($to)-V::stamp($from))>366*86400000)V::bad('invalid_request','Choose a range of up to a year.');
  $s=$this->settings();$days=[];
  for($d=$from;$d<=$to;$d=Time::addDays($d,1)){
   $covered=$this->covered($d);$counts=[];foreach($this->all('SELECT event,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day=? GROUP BY event',$this->tenant,$d) as $r)$counts[$r['event']]=(int)$r['n'];
   $ev=[];foreach($s['events'] as $e)$ev[$e]=$covered?($counts[$e]??0):null;$gl=[];foreach($s['goals'] as $g=>$e)$gl[(string)$g]=$covered?($counts[$e]??0):null;
   $days[]=['day'=>$d,'covered'=>$covered,'events'=>$ev?:new \stdClass,'goals'=>$gl?:new \stdClass];
  }
  $sources=array_map(fn($r)=>['source'=>$r['source'],'medium'=>$r['medium'],'campaign'=>$r['campaign'],'events'=>(int)$r['n']],$this->all('SELECT source,medium,campaign,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day>=? AND day<=? GROUP BY source,medium,campaign ORDER BY n DESC LIMIT 50',$this->tenant,$from,$to));
  $unknown=count(array_filter($days,fn($d)=>!$d['covered']));
  return ['days'=>$days,'sources'=>$sources,'unknownDays'=>$unknown,'note'=>$unknown?$unknown.' day(s) had no collection; their numbers are unknown, not zero. Visitors without consent are never counted.':'Visitors without consent are never counted, so totals are a lower bound.'];
 }
 public function topPages(string $from,string $to,int $limit=20):array{V::whole($limit,1,200,'invalid_request','Limit');if(!V::isDate($from)||!V::isDate($to))V::bad('invalid_request','Choose dates.');return array_map(fn($r)=>['path'=>$r['path'],'events'=>(int)$r['n']],$this->all('SELECT path,sum(count) n FROM analytics_daily WHERE tenant_id=? AND day>=? AND day<=? GROUP BY path ORDER BY n DESC LIMIT ?',$this->tenant,$from,$to,$limit));}
 public function snippet(string $origin):array{$o=V::text($origin,200,'invalid_request','Origin');
  return ['snippet'=>"<script>(()=>{const send=(event)=>{if(!window.growthAnalyticsConsent)return;fetch(".V::json($o)."+'/api/site-analytics',{method:'POST',headers:{'content-type':'application/json'},keepalive:true,body:JSON.stringify({action:'track',event,path:location.pathname,consent:true,eventId:crypto.randomUUID(),...Object.fromEntries(['source','medium','campaign'].map(k=>[k,new URLSearchParams(location.search).get('utm_'+k)||undefined]))})});};window.growthTrack=send;send('pageview');})();</script>",
   'note'=>'Set window.growthAnalyticsConsent=true only after the visitor accepts analytics in your consent banner.'];}
}
$month=fn(string $now)=>substr($now,0,8).'01';
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'report'=>fn($c,$p)=>$c['store']->report(($p['from']??'')?:$month($c['now']),($p['to']??'')?:substr($c['now'],0,10)),
  'pages'=>fn($c,$p)=>['pages'=>$c['store']->topPages(($p['from']??'')?:$month($c['now']),($p['to']??'')?:substr($c['now'],0,10))],
  'snippet'=>fn($c,$p)=>$c['store']->snippet((string)($p['origin']??'')),
 ],
 'commands'=>['configure'=>fn($c,$b)=>$c['store']->configure($b['settings']??null,$c['now'])],
 'publicCommands'=>['track'=>function($c,$b){unset($b['action']);return $c['store']->track($b,$c['now']);}]];
