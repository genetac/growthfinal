<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Translations;
use Alma\Growth\{ScopedStore,V};

/** Multilingual content (PHP twin of ../store.ts and ../api.ts): reviewed translations, explicit fallback, stale detection,
 * localized paths, hreflang alternates and a sitemap. Machine translation is not included. */
final class Store extends ScopedStore {
 private static function locale(mixed $v):string{if(!is_string($v)||preg_match('/^[a-z]{2,3}(-[A-Z]{2})?$/',$v)!==1)V::bad('invalid_locale','Use a locale like lt or en-GB.');return $v;}
 private static function key(mixed $v):string{if(!is_string($v)||preg_match('/^[a-z0-9][a-z0-9._-]{0,119}$/',$v)!==1)V::bad('invalid_key','Use a key like home.hero.title.');return $v;}
 private static function esc(string $s):string{return strtr($s,['&'=>'&amp;','<'=>'&lt;','>'=>'&gt;','"'=>'&quot;',"'"=>'&apos;']);}
 /** The https origin of a site URL with no path, as new URL(...).origin gives it. */
 private static function origin(string $v):?string{$u=parse_url($v);if(!$u||strtolower($u['scheme']??'')!=='https'||empty($u['host'])||!in_array($u['path']??'/',['','/'],true))return null;$port=$u['port']??null;return 'https://'.strtolower($u['host']).($port&&$port!==443?':'.$port:'');}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS i18n_settings (tenant_id TEXT PRIMARY KEY, default_locale TEXT NOT NULL, locales_json TEXT NOT NULL, origin TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS i18n_texts (tenant_id TEXT NOT NULL, key TEXT NOT NULL, locale TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('draft','reviewed')), source_hash TEXT, reviewed_by TEXT, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,key,locale));
   CREATE TABLE IF NOT EXISTS i18n_pages (tenant_id TEXT NOT NULL, page TEXT NOT NULL, locale TEXT NOT NULL, path TEXT NOT NULL, keys_json TEXT NOT NULL, PRIMARY KEY(tenant_id,page,locale), UNIQUE(tenant_id,path));");
 }
 public function configure(mixed $input):array{
  $s=V::onlyKeys(V::plain($input,'invalid_settings'),['defaultLocale','locales','origin'],'invalid_settings');$def=self::locale($s['defaultLocale']??null);
  $ls=$s['locales']??null;if(!is_array($ls)||!array_is_list($ls)||!$ls||count($ls)>20)V::bad('invalid_settings','List the enabled locales.');$locales=array_values(array_unique([$def,...array_map([self::class,'locale'],$ls)]));
  $origin=self::origin(V::str($s['origin']??null));if($origin===null)V::bad('invalid_settings','Use the https site origin.');
  $this->run('INSERT INTO i18n_settings(tenant_id,default_locale,locales_json,origin) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET default_locale=excluded.default_locale,locales_json=excluded.locales_json,origin=excluded.origin',$this->tenant,$def,V::json($locales),$origin);
  return ['defaultLocale'=>$def,'locales'=>$locales,'origin'=>$origin];
 }
 private function settings():array{$r=$this->get('SELECT * FROM i18n_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','Languages are not configured.');return ['defaultLocale'=>$r['default_locale'],'locales'=>json_decode($r['locales_json'],true),'origin'=>$r['origin']];}
 /** Save a text. A translation records which version of the default text it was made from, so later source edits mark it stale. */
 public function setText(array $in,string $by,string $now):array{
  $s=$this->settings();$k=self::key($in['key']??null);$l=self::locale($in['locale']??null);$t=V::text($in['text']??null,10000,'invalid_text','Text');V::actor($by);if(!in_array($l,$s['locales'],true))V::bad('invalid_locale','That locale is not enabled.');
  return $this->tx(function()use($s,$k,$l,$t,$now){
   $sourceHash=null;
   if($l!==$s['defaultLocale']){$src=$this->get('SELECT text FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',$this->tenant,$k,$s['defaultLocale']);if(!$src)V::bad('invalid_state','Write the default-language text first.');$sourceHash=V::sha($src['text']);}
   $this->run("INSERT INTO i18n_texts(tenant_id,key,locale,text,state,source_hash,updated_at) VALUES(?,?,?,?,'draft',?,?) ON CONFLICT(tenant_id,key,locale) DO UPDATE SET text=excluded.text,state='draft',source_hash=excluded.source_hash,reviewed_by=NULL,updated_at=excluded.updated_at",$this->tenant,$k,$l,$t,$sourceHash,V::iso($now));
   return ['key'=>$k,'locale'=>$l,'state'=>'draft'];
  });
 }
 /** A reviewer confirms the text; only reviewed texts are published. */
 public function review(string $k,string $l,string $by):array{$who=V::actor($by);return $this->tx(function()use($k,$l,$who){
  if(!$this->get('SELECT state FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',$this->tenant,self::key($k),self::locale($l)))V::bad('not_found','Text not found.');
  $this->run("UPDATE i18n_texts SET state='reviewed',reviewed_by=? WHERE tenant_id=? AND key=? AND locale=?",$who,$this->tenant,$k,$l);return ['key'=>$k,'locale'=>$l,'state'=>'reviewed'];});}
 private function stale(array $r,array $defaults):bool{return $r['source_hash']!==null&&array_key_exists($r['key'],$defaults)&&V::sha($defaults[$r['key']])!==$r['source_hash'];}
 private function defaults(string $def):array{$o=[];foreach($this->all('SELECT key,text FROM i18n_texts WHERE tenant_id=? AND locale=?',$this->tenant,$def) as $r)$o[(string)$r['key']]=$r['text'];return $o;}
 /** Published texts for one locale; a missing, draft or stale translation falls back to the reviewed default and is flagged. */
 public function bundle(string $l):array{
  $s=$this->settings();$lc=self::locale($l);if(!in_array($lc,$s['locales'],true))V::bad('invalid_locale','That locale is not enabled.');
  $defs=$this->defaults($s['defaultLocale']);$rows=$this->all('SELECT * FROM i18n_texts WHERE tenant_id=? AND locale IN (?,?)',$this->tenant,$lc,$s['defaultLocale']);$out=[];$byKey=[];
  foreach($rows as $r)if($r['locale']===$lc)$byKey[(string)$r['key']]=$r;
  foreach($rows as $r){if($r['locale']!==$s['defaultLocale']||$r['state']!=='reviewed')continue;$own=$byKey[(string)$r['key']]??null;
   $out[(string)$r['key']]=$own&&$own['state']==='reviewed'&&!$this->stale($own,$defs)?['text'=>$own['text'],'fallback'=>false]:['text'=>$r['text'],'fallback'=>$lc!==$s['defaultLocale']];}
  return ['locale'=>$lc,'texts'=>$out?:new \stdClass,'fallbackKeys'=>array_values(array_map('strval',array_keys(array_filter($out,fn($v)=>$v['fallback']))))];
 }
 /** What still needs work per locale. */
 public function status():array{$s=$this->settings();$defs=$this->defaults($s['defaultLocale']);$all=$this->all('SELECT * FROM i18n_texts WHERE tenant_id=?',$this->tenant);$keys=array_map('strval',array_keys($defs));
  return array_map(function($l)use($s,$defs,$all,$keys){$have=[];foreach($all as $r)if($r['locale']===$l)$have[(string)$r['key']]=$r;
   return ['locale'=>$l,'isDefault'=>$l===$s['defaultLocale'],'keys'=>count($keys),'reviewed'=>count(array_filter($keys,fn($k)=>($have[$k]['state']??null)==='reviewed'&&!$this->stale($have[$k],$defs))),
    'missing'=>array_values(array_filter($keys,fn($k)=>!isset($have[$k]))),'draft'=>array_values(array_filter($keys,fn($k)=>($have[$k]['state']??null)==='draft')),'stale'=>array_values(array_filter($keys,fn($k)=>isset($have[$k])&&$this->stale($have[$k],$defs)))];},$s['locales']);}
 public function setPage(string $page,string $l,string $path,mixed $keys):array{
  $s=$this->settings();$lc=self::locale($l);if(!in_array($lc,$s['locales'],true))V::bad('invalid_locale','That locale is not enabled.');if(preg_match('#^/[a-z0-9\-/._]*$#',$path)!==1||strlen($path)>200)V::bad('invalid_page','Use a lowercase path starting with /.');
  if(!is_array($keys)||!array_is_list($keys)||count($keys)>500)V::bad('invalid_page','List the text keys used on the page.');$p=self::key($page);$ks=array_map([self::class,'key'],$keys);
  try{$this->run('INSERT INTO i18n_pages(tenant_id,page,locale,path,keys_json) VALUES(?,?,?,?,?) ON CONFLICT(tenant_id,page,locale) DO UPDATE SET path=excluded.path,keys_json=excluded.keys_json',$this->tenant,$p,$lc,$path,V::json($ks));}catch(\Throwable){V::bad('conflict','Another page already uses that path.');}
  return ['page'=>$p,'locale'=>$lc,'path'=>$path];
 }
 private function ready(string $page,string $lc):bool{$r=$this->get('SELECT keys_json FROM i18n_pages WHERE tenant_id=? AND page=? AND locale=?',$this->tenant,$page,$lc);if(!$r)return false;$b=(array)$this->bundle($lc)['texts'];foreach(json_decode($r['keys_json'],true) as $k)if(!isset($b[$k])||$b[$k]['fallback'])return false;return true;}
 /** hreflang alternates list only locales whose page exists and is fully reviewed; x-default points to the default language. */
 public function alternates(string $page):array{$s=$this->settings();$p=self::key($page);
  $rows=array_values(array_filter($this->all('SELECT locale,path FROM i18n_pages WHERE tenant_id=? AND page=? ORDER BY locale',$this->tenant,$p),fn($r)=>$r['locale']===$s['defaultLocale']||$this->ready($p,$r['locale'])));
  $links=array_map(fn($r)=>['hreflang'=>$r['locale'],'href'=>$s['origin'].$r['path']],$rows);foreach($rows as $r)if($r['locale']===$s['defaultLocale']){$links[]=['hreflang'=>'x-default','href'=>$s['origin'].$r['path']];break;}
  return ['page'=>$p,'links'=>$links,'html'=>implode("\n",array_map(fn($l)=>'<link rel="alternate" hreflang="'.self::esc($l['hreflang']).'" href="'.self::esc($l['href']).'">',$links))];}
 public function sitemap():array{$pages=array_values(array_unique(array_map(fn($r)=>(string)$r['page'],$this->all('SELECT page FROM i18n_pages WHERE tenant_id=?',$this->tenant))));sort($pages,SORT_STRING);$urls=[];
  foreach($pages as $p){$alt=$this->alternates($p)['links'];foreach($alt as $l)if($l['hreflang']!=='x-default')$urls[]='<url><loc>'.self::esc($l['href']).'</loc>'.implode('',array_map(fn($a)=>'<xhtml:link rel="alternate" hreflang="'.self::esc($a['hreflang']).'" href="'.self::esc($a['href']).'"/>',$alt)).'</url>';}
  return ['xml'=>"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:xhtml=\"http://www.w3.org/1999/xhtml\">".implode('',$urls).'</urlset>'];}
 public function texts(?string $l=null):array{if($l)self::locale($l);return array_map(fn($r)=>['key'=>$r['key'],'locale'=>$r['locale'],'text'=>$r['text'],'state'=>$r['state'],'reviewedBy'=>$r['reviewed_by']?:null],$l?$this->all('SELECT * FROM i18n_texts WHERE tenant_id=? AND locale=? ORDER BY key',$this->tenant,$l):$this->all('SELECT * FROM i18n_texts WHERE tenant_id=? ORDER BY key,locale',$this->tenant));}
 public function removeLocaleText(string $k,string $l):array{$s=$this->settings();if(self::locale($l)===$s['defaultLocale'])V::bad('invalid_state','Default-language texts are edited, not removed.');return ['removed'=>$this->run('DELETE FROM i18n_texts WHERE tenant_id=? AND key=? AND locale=?',$this->tenant,self::key($k),$l)];}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['status'=>fn($c,$p)=>['locales'=>$c['store']->status()],'texts'=>fn($c,$p)=>['texts'=>$c['store']->texts(($p['locale']??'')?:null)],'alternates'=>fn($c,$p)=>$c['store']->alternates((string)($p['page']??'')),'sitemap'=>fn($c,$p)=>$c['store']->sitemap()],
 'commands'=>[
  'configure'=>fn($c,$b)=>$c['store']->configure($b['settings']??null),
  'set-text'=>fn($c,$b)=>$c['store']->setText($b,$c['actor'],$c['now']),
  'review'=>fn($c,$b)=>$c['store']->review(V::field($b,'key'),V::field($b,'locale'),$c['actor']),
  'set-page'=>fn($c,$b)=>$c['store']->setPage(V::field($b,'page'),V::field($b,'locale'),V::field($b,'path'),$b['keys']??null),
  'remove'=>fn($c,$b)=>$c['store']->removeLocaleText(V::field($b,'key'),V::field($b,'locale')),
 ],
 'publicQueries'=>['bundle'=>fn($c,$p)=>$c['store']->bundle((string)($p['locale']??'')),'alternates'=>fn($c,$p)=>$c['store']->alternates((string)($p['page']??'')),'sitemap'=>fn($c,$p)=>$c['store']->sitemap()]];
