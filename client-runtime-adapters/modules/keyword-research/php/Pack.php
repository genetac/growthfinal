<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\KeywordResearch;
use Alma\Growth\{ScopedStore,V};

/** Keyword research (PHP twin of ../store.ts and ../api.ts). An estimate is never shown as a measurement; no data is unknown, not zero. */
final class Store extends ScopedStore {
 private const INTENTS=['informational','commercial','transactional','navigational','local'];
 private const METRICS=['monthly-volume','difficulty','cpc-minor','position','impressions','clicks'];
 private const METHODS=['measured','estimated','manual'];
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS kw_keywords (tenant_id TEXT NOT NULL, id TEXT NOT NULL, phrase TEXT NOT NULL, locale TEXT NOT NULL, intent TEXT NOT NULL, cluster TEXT, priority INTEGER NOT NULL, target_page TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,phrase,locale));
   CREATE TABLE IF NOT EXISTS kw_observations (tenant_id TEXT NOT NULL, id TEXT NOT NULL, keyword_id TEXT NOT NULL, metric TEXT NOT NULL, value INTEGER NOT NULL, method TEXT NOT NULL, source TEXT NOT NULL, region TEXT, observed_on TEXT NOT NULL, recorded_at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS kw_observations_latest ON kw_observations(tenant_id,keyword_id,metric,observed_on);");
  self::appendOnly($this->db,'kw_observations');
 }
 public function saveKeyword(string $keywordId,mixed $input,mixed $expected):array{
  V::id($keywordId);$k=V::onlyKeys(V::plain($input,'invalid_keyword'),['phrase','locale','intent','cluster','priority','targetPage'],'invalid_keyword');
  $v=['phrase'=>mb_strtolower(V::text($k['phrase']??null,200,'invalid_keyword','Phrase')),'locale'=>V::text($k['locale']??null,10,'invalid_keyword','Locale'),'intent'=>V::oneOf($k['intent']??null,self::INTENTS,'invalid_keyword','Intent'),
   'cluster'=>V::optionalText($k['cluster']??null,80,'invalid_keyword'),'priority'=>V::whole($k['priority']??1,0,3,'invalid_keyword','Priority'),'target'=>V::optionalText($k['targetPage']??null,300,'invalid_keyword')];
  return $this->tx(function()use($keywordId,$v,$expected){
   $old=$this->get('SELECT revision FROM kw_keywords WHERE tenant_id=? AND id=?',$this->tenant,$keywordId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The keyword changed; reload.');
   if($this->get('SELECT 1 FROM kw_keywords WHERE tenant_id=? AND phrase=? AND locale=? AND id<>?',$this->tenant,$v['phrase'],$v['locale'],$keywordId))V::bad('conflict','This phrase is already tracked for that locale.');
   if($old)$this->run('UPDATE kw_keywords SET phrase=?,locale=?,intent=?,cluster=?,priority=?,target_page=?,revision=revision+1 WHERE tenant_id=? AND id=?',$v['phrase'],$v['locale'],$v['intent'],$v['cluster'],$v['priority'],$v['target'],$this->tenant,$keywordId);
   else $this->run('INSERT INTO kw_keywords(tenant_id,id,phrase,locale,intent,cluster,priority,target_page,revision) VALUES(?,?,?,?,?,?,?,?,1)',$this->tenant,$keywordId,$v['phrase'],$v['locale'],$v['intent'],$v['cluster'],$v['priority'],$v['target']);
   return ['id'=>$keywordId,'revision'=>$expected+1];
  });
 }
 /** Record what a tool, a search console export or a person observed. The method is mandatory and kept with the value. */
 public function observe(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$metric=V::oneOf($in['metric']??null,self::METRICS,'invalid_observation','Metric');$method=V::oneOf($in['method']??null,self::METHODS,'invalid_observation','Method');$source=V::text($in['source']??null,200,'invalid_observation','Source');
  $value=V::whole($in['value']??null,0,1e12,'invalid_observation','Value');$on=$in['observedOn']??null;if(!V::isDate($on))V::bad('invalid_observation','The observation date is invalid.');
  if($on>substr($at,0,10))V::bad('invalid_observation','An observation cannot be in the future.');
  return $this->tx(function()use($in,$metric,$value,$method,$source,$on,$at,$who){
   if(!$this->get('SELECT 1 FROM kw_keywords WHERE tenant_id=? AND id=?',$this->tenant,V::id($in['keywordId']??null)))V::bad('not_found','Keyword not found.');
   $id=V::newId();$this->run('INSERT INTO kw_observations(tenant_id,id,keyword_id,metric,value,method,source,region,observed_on,recorded_at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$in['keywordId'],$metric,$value,$method,$source,V::optionalText($in['region']??null,60),$on,$at,$who);return ['id'=>$id];
  });
 }
 /** Latest value per metric with its method; measured values are preferred over newer estimates for the "measured" column. */
 public function report():array{
  return array_map(function($k){
   $latest=function(string $metric,?string $method=null)use($k){$r=$this->get('SELECT value,method,source,observed_on FROM kw_observations WHERE tenant_id=? AND keyword_id=? AND metric=? '.($method?'AND method=? ':'').'ORDER BY observed_on DESC,rowid DESC LIMIT 1',...array_merge([$this->tenant,$k['id'],$metric],$method?[$method]:[]));return $r?['value'=>(int)$r['value'],'method'=>$r['method'],'source'=>$r['source'],'observedOn'=>$r['observed_on']]:null;};
   $out=['id'=>$k['id'],'phrase'=>$k['phrase'],'locale'=>$k['locale'],'intent'=>$k['intent'],'cluster'=>$k['cluster']?:null,'priority'=>(int)$k['priority'],'targetPage'=>$k['target_page']?:null,'revision'=>(int)$k['revision']];
   foreach(self::METRICS as $m){$any=$latest($m);$measured=$latest($m,'measured');$out[$m]=$any?$any+['label'=>$any['method']==='measured'?'measured':($any['method']==='estimated'?'estimate':'manual note')]:['value'=>null,'label'=>'unknown'];$out[$m.':measured']=$measured['value']??null;}
   return $out;
  },$this->all('SELECT * FROM kw_keywords WHERE tenant_id=? ORDER BY priority DESC,cluster,phrase',$this->tenant));
 }
 public function clusters():array|\stdClass{$out=[];foreach($this->report() as $k){$c=$k['cluster']??'(none)';$out[$c]??=['keywords'=>0,'intents'=>[]];$out[$c]['keywords']++;$out[$c]['intents'][$k['intent']]=($out[$c]['intents'][$k['intent']]??0)+1;}return $out?:new \stdClass;}
 public function history(string $keywordId):array{V::id($keywordId);return array_map(fn($r)=>['metric'=>$r['metric'],'value'=>(int)$r['value'],'method'=>$r['method'],'source'=>$r['source'],'region'=>$r['region']?:null,'observedOn'=>$r['observed_on'],'by'=>$r['by_actor']],$this->all('SELECT metric,value,method,source,region,observed_on,by_actor FROM kw_observations WHERE tenant_id=? AND keyword_id=? ORDER BY observed_on DESC,rowid DESC LIMIT 500',$this->tenant,$keywordId));}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['report'=>fn($c,$p)=>['keywords'=>$c['store']->report()],'clusters'=>fn($c,$p)=>['clusters'=>$c['store']->clusters()],'history'=>fn($c,$p)=>['observations'=>$c['store']->history((string)($p['keywordId']??''))]],
 'commands'=>['save-keyword'=>fn($c,$b)=>$c['store']->saveKeyword(V::field($b,'id'),$b['keyword']??null,$b['revision']??null),
  'observe'=>function($c,$b){unset($b['action']);return $c['store']->observe($b,$c['actor'],$c['now']);}]];
