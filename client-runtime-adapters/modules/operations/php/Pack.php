<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Operations;
use Alma\Growth\{Runtime,ScopedStore,V};

/** Operations (PHP twin of ../store.ts and ../api.ts): consistent online backups (VACUUM INTO) with SHA-256 manifests and
 * retention, a restore drill on a copy, and health signals. Restoring over the live file is a manual step, never automatic. */
final class Store extends ScopedStore {
 public function __construct(\PDO $db,string $tenant,private array $paths){parent::__construct($db,$tenant);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS ops_backups (tenant_id TEXT NOT NULL, id TEXT NOT NULL, file TEXT NOT NULL, bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, tables_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, removed_at TEXT, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ops_drills (tenant_id TEXT NOT NULL, id TEXT NOT NULL, backup_id TEXT NOT NULL, ok INTEGER NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ops_settings (tenant_id TEXT PRIMARY KEY, keep INTEGER NOT NULL, max_age_hours INTEGER NOT NULL);");
  self::appendOnly($this->db,'ops_drills');
 }
 private static function tableCounts(\PDO $db):array{$out=[];foreach($db->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")->fetchAll(\PDO::FETCH_ASSOC) as $t)$out[$t['name']]=(int)$db->query('SELECT count(*) n FROM "'.str_replace('"','""',$t['name']).'"')->fetch(\PDO::FETCH_ASSOC)['n'];return $out;}
 public function settings():array{$r=$this->get('SELECT keep,max_age_hours FROM ops_settings WHERE tenant_id=?',$this->tenant);return ['keep'=>$r?(int)$r['keep']:14,'maxAgeHours'=>$r?(int)$r['max_age_hours']:26];}
 public function configure(mixed $keep,mixed $maxAgeHours):array{$k=V::whole($keep,1,365,'invalid_settings','Backups to keep');$h=V::whole($maxAgeHours,1,24*14,'invalid_settings','Maximum age');$this->run('INSERT INTO ops_settings(tenant_id,keep,max_age_hours) VALUES(?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET keep=excluded.keep,max_age_hours=excluded.max_age_hours',$this->tenant,$k,$h);return ['keep'=>$k,'maxAgeHours'=>$h];}
 /** A consistent copy taken while the app runs; the manifest records size, hash and row counts. Copies beyond the retention count are deleted. */
 public function backup(string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$dir=$this->paths['backupDir'];if(!is_dir($dir))mkdir($dir,0700,true);
  $file=$dir.DIRECTORY_SEPARATOR.'engagement-'.preg_replace('/\.\d+Z$/','Z',str_replace(['-',':'],'',$at)).'-'.substr(V::newId(),0,8).'.db';
  if(realpath(dirname($file)).DIRECTORY_SEPARATOR.basename($file)===(realpath($this->paths['dbFile'])?:''))V::bad('invalid_state','The backup path must differ from the live database.');
  $counts=self::tableCounts($this->db);$this->db->exec("VACUUM INTO '".str_replace("'","''",$file)."'");
  $id=V::newId();clearstatcache();$bytes=(int)filesize($file);$hash=(string)hash_file('sha256',$file);
  $this->run('INSERT INTO ops_backups(tenant_id,id,file,bytes,sha256,tables_json,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)',$this->tenant,$id,basename($file),$bytes,$hash,V::json((object)$counts),$at,$who);
  $old=$this->all('SELECT id,file FROM ops_backups WHERE tenant_id=? AND removed_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT -1 OFFSET ?',$this->tenant,$this->settings()['keep']);
  foreach($old as $o){$p=$dir.DIRECTORY_SEPARATOR.$o['file'];if(is_file($p))unlink($p);$this->run('UPDATE ops_backups SET removed_at=? WHERE tenant_id=? AND id=?',$at,$this->tenant,$o['id']);}
  return ['id'=>$id,'file'=>basename($file),'bytes'=>$bytes,'sha256'=>$hash,'tables'=>count($counts),'removed'=>count($old)];
 }
 /** Restore drill: copy the backup aside, check its hash, run integrity_check and compare row counts with the manifest. The live file is untouched. */
 public function drill(string $backupId,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$r=$this->get('SELECT * FROM ops_backups WHERE tenant_id=? AND id=?',$this->tenant,$backupId);if(!$r)V::bad('not_found','Backup not found.');
  $src=$this->paths['backupDir'].DIRECTORY_SEPARATOR.$r['file'];$detail=['file'=>$r['file']];$ok=false;
  if($r['removed_at']||!is_file($src))$detail['problem']='The backup file is missing.';
  elseif(hash_file('sha256',$src)!==$r['sha256'])$detail['problem']='The backup file does not match its recorded hash.';
  else{
   $dir=sys_get_temp_dir().DIRECTORY_SEPARATOR.'growth-drill-'.bin2hex(random_bytes(6));mkdir($dir,0700);$copy=$dir.DIRECTORY_SEPARATOR.'restore.db';copy($src,$copy);
   try{$db=new \PDO('sqlite:'.$copy,null,null,[\PDO::ATTR_ERRMODE=>\PDO::ERRMODE_EXCEPTION,\PDO::SQLITE_ATTR_OPEN_FLAGS=>\PDO::SQLITE_OPEN_READONLY]);
    $integrity=(string)$db->query('PRAGMA integrity_check')->fetchColumn();$counts=self::tableCounts($db);$expected=json_decode($r['tables_json'],true)?:[];
    $differences=array_values(array_filter(array_keys($expected+$counts),fn($t)=>$t!=='ops_backups'&&$t!=='ops_drills'&&($expected[$t]??null)!==($counts[$t]??null)));
    $detail['integrity']=$integrity;$detail['differences']=$differences;$ok=$integrity==='ok'&&!$differences;$db=null;}
   finally{@unlink($copy);@rmdir($dir);}
  }
  $this->run('INSERT INTO ops_drills(tenant_id,id,backup_id,ok,detail_json,at,by_actor) VALUES(?,?,?,?,?,?,?)',$this->tenant,V::newId(),$backupId,$ok?1:0,V::json($detail),$at,$who);
  return ['ok'=>$ok]+$detail;
 }
 public function backups():array{return array_map(function($r){$d=$this->get('SELECT ok,at FROM ops_drills WHERE tenant_id=? AND backup_id=? ORDER BY at DESC LIMIT 1',$this->tenant,$r['id']);
  return ['id'=>$r['id'],'file'=>$r['file'],'bytes'=>(int)$r['bytes'],'sha256'=>$r['sha256'],'createdAt'=>$r['created_at'],'removed'=>(bool)$r['removed_at'],'lastDrill'=>$d?['ok'=>(bool)(int)$d['ok'],'at'=>$d['at']]:null];},
  $this->all('SELECT * FROM ops_backups WHERE tenant_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200',$this->tenant));}
 /** Health for monitoring: database integrity, backup freshness, drill status and items needing a person in installed modules. */
 public function health(string $now):array{
  $at=V::stamp(V::iso($now));$checks=[];
  $quick=(string)$this->db->query('PRAGMA quick_check')->fetchColumn();$checks[]=['name'=>'database','status'=>$quick==='ok'?'ok':'fail','detail'=>$quick];
  $last=$this->get('SELECT created_at FROM ops_backups WHERE tenant_id=? AND removed_at IS NULL ORDER BY created_at DESC LIMIT 1',$this->tenant);$max=$this->settings()['maxAgeHours'];
  $checks[]=$last?['name'=>'backup','status'=>($at-V::stamp($last['created_at']))/3600000<=$max?'ok':'fail','detail'=>'last '.$last['created_at']]:['name'=>'backup','status'=>'fail','detail'=>'no backup yet'];
  $drill=$this->get('SELECT ok,at FROM ops_drills WHERE tenant_id=? ORDER BY at DESC LIMIT 1',$this->tenant);
  $checks[]=$drill?['name'=>'restore-drill','status'=>(int)$drill['ok']&&($at-V::stamp($drill['at']))<=31*86400000?'ok':'warn','detail'=>((int)$drill['ok']?'passed ':'failed ').$drill['at']]:['name'=>'restore-drill','status'=>'warn','detail'=>'never run'];
  $tables=array_column($this->all("SELECT name FROM sqlite_master WHERE type='table'"),'name');$today=substr(V::isoMs($at),0,10);
  $attention=[['msg_outbox',"state='uncertain'",'messages with unknown outcome'],['payment_intents',"state='uncertain' OR problem IS NOT NULL",'payments needing review'],['invoices',"state IN ('issued','partly_paid') AND due_date<'".$today."'",'overdue invoices'],
   ['work_items',"erased=0 AND assignee IS NULL AND state NOT IN ('closed','resolved','done','completed','cancelled','rejected','reimbursed','signed_off','confirmed','verified','handed_off','published','archived','dropped','accepted_risk','refused','declined','opted_out')",'unassigned work items']];
  foreach($attention as [$table,$where,$label])if(in_array($table,$tables,true)){$n=(int)$this->get("SELECT count(*) n FROM $table WHERE tenant_id=? AND ($where)",$this->tenant)['n'];if($n)$checks[]=['name'=>$table,'status'=>'warn','detail'=>$n.' '.$label];}
  $statuses=array_column($checks,'status');$status=in_array('fail',$statuses,true)?'fail':(in_array('warn',$statuses,true)?'warn':'ok');
  return ['status'=>$status,'checks'=>$checks,'at'=>V::isoMs($at)];
 }
}
/** Backups go to GROWTH_BACKUP_DIR or a backups folder beside the module database, as in Node. */
$paths=function(){$file=Runtime::file();$dir=getenv('GROWTH_BACKUP_DIR');return ['dbFile'=>$file,'backupDir'=>$dir?$dir:dirname($file).DIRECTORY_SEPARATOR.'backups'];};
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$paths()),
 'queries'=>['health'=>fn($c,$p)=>$c['store']->health($c['now']),'backups'=>fn($c,$p)=>['backups'=>$c['store']->backups(),'settings'=>$c['store']->settings()]],
 'commands'=>['backup'=>fn($c,$b)=>$c['store']->backup($c['actor'],$c['now']),'drill'=>fn($c,$b)=>$c['store']->drill(V::field($b,'id'),$c['actor'],$c['now']),
  'configure'=>fn($c,$b)=>$c['store']->configure($b['keep']??null,$b['maxAgeHours']??null)],
 'publicQueries'=>['status'=>fn($c,$p)=>['status'=>$c['store']->health($c['now'])['status']]]];
