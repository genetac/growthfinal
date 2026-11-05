<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\DataImport;
use Alma\Growth\{ScopedStore,V};

/** Data import and sync staging (PHP twin of ../store.ts and ../api.ts): CSV mapped onto a declared dataset, dry run with quarantine,
 * owner commit with a field policy, before-images and rollback of the latest commit, and the same versioned read-model views. */
final class Store extends ScopedStore {
 public const DATASETS=[
  'contacts'=>['key'=>['externalId','email'],'fields'=>[['key'=>'externalId','kind'=>'text','max'=>120],['key'=>'name','kind'=>'text','required'=>true,'max'=>200],['key'=>'email','kind'=>'email'],['key'=>'phone','kind'=>'phone'],['key'=>'notes','kind'=>'text','max'=>2000]]],
  'products'=>['key'=>['sku'],'fields'=>[['key'=>'sku','kind'=>'text','required'=>true,'max'=>64],['key'=>'name','kind'=>'text','required'=>true,'max'=>200],['key'=>'priceMinor','kind'=>'money','required'=>true],['key'=>'taxBasisPoints','kind'=>'integer'],['key'=>'stock','kind'=>'integer']]],
 ];
 /** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. Byte-wise is safe because every delimiter is ASCII. */
 public static function parseCsv(string $in):array{
  $rows=[];$row=[];$cell='';$q=false;$n=strlen($in);
  for($i=0;$i<$n;$i++){$c=$in[$i];
   if($q){if($c==='"'){if(($in[$i+1]??'')==='"'){$cell.='"';$i++;}else $q=false;}else $cell.=$c;continue;}
   if($c==='"'&&$cell==='')$q=true;elseif($c===','){$row[]=$cell;$cell='';}elseif($c==="\n"||$c==="\r"){if($c==="\r"&&($in[$i+1]??'')==="\n")$i++;$row[]=$cell;$rows[]=$row;$row=[];$cell='';}else $cell.=$c;}
  if($q)V::bad('invalid_csv','A quoted field is not closed.');if($cell!==''||$row){$row[]=$cell;$rows[]=$row;}
  return array_values(array_filter($rows,fn($r)=>(bool)array_filter($r,fn($c)=>V::trim($c)!=='')));
 }
 private static function convert(array $f,string $raw):array{
  $v=V::trim($raw);if($v==='')return !empty($f['required'])?['error'=>$f['key'].' is required']:[];
  if($f['kind']==='email')return V::isEmail($v)?['value'=>mb_strtolower($v)]:['error'=>$f['key'].' is not an email'];
  if($f['kind']==='phone'){$p=(string)preg_replace('/[\s()-]/u','',$v);return preg_match('/^\+?\d{6,15}$/',$p)===1?['value'=>$p]:['error'=>$f['key'].' is not a phone number'];}
  if($f['kind']==='integer')return preg_match('/^-?\d{1,12}$/',$v)===1?['value'=>(int)$v]:['error'=>$f['key'].' is not a whole number'];
  if($f['kind']==='money'){$m=(string)preg_replace('/,/','.',$v,1);if(preg_match('/^\d{1,10}(\.\d{1,2})?$/',$m)!==1)return ['error'=>$f['key'].' is not an amount like 12.50'];[$w,$d]=array_pad(explode('.',$m),2,'');return ['value'=>(int)($w.str_pad($d,2,'0'))];}
  return mb_strlen($v)<=($f['max']??500)?['value'=>$v]:['error'=>$f['key'].' is too long'];
 }
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS import_jobs (tenant_id TEXT NOT NULL, id TEXT NOT NULL, dataset TEXT NOT NULL, source TEXT NOT NULL, file_sha TEXT NOT NULL, mapping_json TEXT NOT NULL, policy TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('checked','committed','rolled_back','discarded')), summary_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, committed_at TEXT, commit_seq INTEGER, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS import_rows (tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, line INTEGER NOT NULL, record_key TEXT, data_json TEXT, errors_json TEXT, PRIMARY KEY(tenant_id,job_id,line));
   CREATE TABLE IF NOT EXISTS import_records (tenant_id TEXT NOT NULL, dataset TEXT NOT NULL, record_key TEXT NOT NULL, data_json TEXT NOT NULL, source_job TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,dataset,record_key));
   CREATE TABLE IF NOT EXISTS import_changes (tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, dataset TEXT NOT NULL, record_key TEXT NOT NULL, before_json TEXT, after_json TEXT NOT NULL, at TEXT NOT NULL);
   DROP VIEW IF EXISTS growth_import_contacts_v1; CREATE VIEW growth_import_contacts_v1 AS SELECT tenant_id,record_key,json_extract(data_json,'$.name') name,json_extract(data_json,'$.email') email,json_extract(data_json,'$.phone') phone,json_extract(data_json,'$.externalId') external_id,json_extract(data_json,'$.notes') notes,source_job,updated_at FROM import_records WHERE dataset='contacts';
   DROP VIEW IF EXISTS growth_import_products_v1; CREATE VIEW growth_import_products_v1 AS SELECT tenant_id,record_key,json_extract(data_json,'$.sku') sku,json_extract(data_json,'$.name') name,json_extract(data_json,'$.priceMinor') price_minor,json_extract(data_json,'$.taxBasisPoints') tax_basis_points,json_extract(data_json,'$.stock') stock,source_job,updated_at FROM import_records WHERE dataset='products';");
  self::appendOnly($this->db,'import_changes');
 }
 private function keyOf(string $dataset,array $data):?string{foreach(self::DATASETS[$dataset]['key'] as $k)if(array_key_exists($k,$data)&&$data[$k]!=='')return $k.':'.mb_strtolower(V::str($data[$k]));return null;}
 /** Field merge with sorted keys, so the stored JSON is identical in both runtimes. */
 private function merge(array $old,array $fresh,string $policy):array{$out=$old;foreach($fresh as $k=>$v)if($policy==='source-wins'||!array_key_exists($k,$old)||$old[$k]==='')$out[$k]=$v;ksort($out,SORT_STRING);return $out;}
 /** Dry run: parse, map, validate, find duplicates and changes. Nothing is written to records. */
 public function check(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$dataset=V::oneOf($in['dataset']??null,array_keys(self::DATASETS),'invalid_import','Dataset');$def=self::DATASETS[$dataset];
  $csv=$in['csv']??null;if(!is_string($csv)||mb_strlen($csv)>2_000_000)V::bad('invalid_import','Upload a CSV of up to 2 MB.');
  $policy=V::oneOf($in['policy']??null,['source-wins','fill-empty-only'],'invalid_import','Field policy');$source=V::text($in['source']??null,120,'invalid_import','Source system');
  $rows=self::parseCsv((string)preg_replace('/^\x{FEFF}/u','',$csv));if(count($rows)<2)V::bad('invalid_import','The file needs a header row and at least one data row.');if(count($rows)>20001)V::bad('invalid_import','Import at most 20,000 rows at a time.');
  $header=array_map([V::class,'trim'],$rows[0]);$mapping=V::plain($in['mapping']??null,'invalid_import');$keys=array_column($def['fields'],'key');
  foreach($mapping as $field=>$col){if(!in_array((string)$field,$keys,true))V::bad('invalid_import','Unknown field '.$field.'.');if(!in_array($col,$header,true))V::bad('invalid_import','The file has no column '.V::str($col).'.');}
  foreach($def['fields'] as $f)if(!empty($f['required'])&&!V::truthy($mapping[$f['key']]??null))V::bad('invalid_import','Map the required field '.$f['key'].'.');
  $id=V::newId();
  return $this->tx(function()use($rows,$def,$dataset,$mapping,$header,$policy,$id,$source,$csv,$at,$who){
   $seen=[];$s=['rows'=>count($rows)-1,'accepted'=>0,'quarantined'=>0,'duplicatesInFile'=>0,'new'=>0,'changed'=>0,'unchanged'=>0];
   foreach(array_slice($rows,1) as $i=>$r){$data=[];$errors=[];
    foreach($def['fields'] as $f){$col=$mapping[$f['key']]??null;if(!V::truthy($col))continue;$pos=array_search($col,$header,true);$out=self::convert($f,$r[$pos]??'');if(isset($out['error']))$errors[]=$out['error'];elseif(array_key_exists('value',$out))$data[$f['key']]=$out['value'];}
    $key=$errors?null:$this->keyOf($dataset,$data);if(!$errors&&!$key)$errors[]='no '.implode(' or ',$def['key']).' to identify the record';
    if($key&&isset($seen[$key])){$errors[]='duplicate of an earlier row in this file';$s['duplicatesInFile']++;}if($key)$seen[$key]=true;
    if($errors)$s['quarantined']++;else{$s['accepted']++;$old=$this->get('SELECT data_json FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',$this->tenant,$dataset,$key);
     if(!$old)$s['new']++;elseif(V::json((object)$this->merge(json_decode($old['data_json'],true)?:[],$data,$policy))===$old['data_json'])$s['unchanged']++;else $s['changed']++;}
    $this->run('INSERT INTO import_rows(tenant_id,job_id,line,record_key,data_json,errors_json) VALUES(?,?,?,?,?,?)',$this->tenant,$id,$i+2,$errors?null:$key,V::json((object)$data),$errors?V::json($errors):null);
   }
   $missing=array_values(array_filter(array_map(fn($r)=>(string)$r['record_key'],$this->all('SELECT record_key FROM import_records WHERE tenant_id=? AND dataset=?',$this->tenant,$dataset)),fn($k)=>!isset($seen[$k])));
   $summary=$s+['missingFromSource'=>count($missing),'missingSample'=>array_slice($missing,0,20)];
   $this->run("INSERT INTO import_jobs(tenant_id,id,dataset,source,file_sha,mapping_json,policy,state,summary_json,created_at,created_by) VALUES(?,?,?,?,?,?,?,'checked',?,?,?)",$this->tenant,$id,$dataset,$source,V::sha($csv),V::json((object)$mapping),$policy,V::json($summary),$at,$who);
   return ['jobId'=>$id]+$summary;
  });
 }
 /** Owner commit of the accepted rows; every change keeps its before-image. Missing records are reported, never deleted. */
 public function commit(string $jobId,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($jobId,$at){
   $j=$this->get('SELECT * FROM import_jobs WHERE tenant_id=? AND id=?',$this->tenant,$jobId);if(!$j)V::bad('not_found','Import not found.');if($j['state']!=='checked')V::bad('invalid_state','This import is '.$j['state'].'.');
   $dataset=$j['dataset'];$policy=$j['policy'];$created=0;$updated=0;$unchanged=0;
   foreach($this->all('SELECT record_key,data_json FROM import_rows WHERE tenant_id=? AND job_id=? AND errors_json IS NULL ORDER BY line',$this->tenant,$jobId) as $r){
    $key=$r['record_key'];$old=$this->get('SELECT data_json FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',$this->tenant,$dataset,$key);$before=$old?(json_decode($old['data_json'],true)?:[]):[];$json=V::json((object)$this->merge($before,json_decode($r['data_json'],true)?:[],$policy));
    if($old&&$json===$old['data_json']){$unchanged++;continue;}
    $this->run('INSERT INTO import_records(tenant_id,dataset,record_key,data_json,source_job,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(tenant_id,dataset,record_key) DO UPDATE SET data_json=excluded.data_json,source_job=excluded.source_job,updated_at=excluded.updated_at',$this->tenant,$dataset,$key,$json,$jobId,$at);
    $this->run('INSERT INTO import_changes(tenant_id,job_id,dataset,record_key,before_json,after_json,at) VALUES(?,?,?,?,?,?,?)',$this->tenant,$jobId,$dataset,$key,$old?$old['data_json']:null,$json,$at);if($old)$updated++;else $created++;
   }
   $this->run("UPDATE import_jobs SET state='committed',committed_at=?,commit_seq=? WHERE tenant_id=? AND id=?",$at,$this->nextNumber('import:commit'),$this->tenant,$jobId);
   return ['created'=>$created,'updated'=>$updated,'unchanged'=>$unchanged,'recordsNow'=>(int)$this->get('SELECT count(*) n FROM import_records WHERE tenant_id=? AND dataset=?',$this->tenant,$dataset)['n']];
  });
 }
 /** Undo the latest committed import of a dataset by restoring each before-image; refused if a later import touched the same data. */
 public function rollback(string $jobId,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($jobId,$at){
   $j=$this->get('SELECT * FROM import_jobs WHERE tenant_id=? AND id=?',$this->tenant,$jobId);if(!$j)V::bad('not_found','Import not found.');if($j['state']!=='committed')V::bad('invalid_state','Only a committed import can be rolled back.');
   if($this->get("SELECT id FROM import_jobs WHERE tenant_id=? AND dataset=? AND state='committed' AND commit_seq>? LIMIT 1",$this->tenant,$j['dataset'],(int)$j['commit_seq']))V::bad('conflict','A later import changed this data; roll that back first.');
   $restored=0;$removed=0;
   foreach($this->all('SELECT record_key,before_json FROM import_changes WHERE tenant_id=? AND job_id=?',$this->tenant,$jobId) as $c){
    if($c['before_json']===null){$this->run('DELETE FROM import_records WHERE tenant_id=? AND dataset=? AND record_key=?',$this->tenant,$j['dataset'],$c['record_key']);$removed++;}
    else{$this->run('UPDATE import_records SET data_json=?,updated_at=? WHERE tenant_id=? AND dataset=? AND record_key=?',$c['before_json'],$at,$this->tenant,$j['dataset'],$c['record_key']);$restored++;}}
   $this->run("UPDATE import_jobs SET state='rolled_back' WHERE tenant_id=? AND id=?",$this->tenant,$jobId);return ['restored'=>$restored,'removed'=>$removed];
  });
 }
 public function discard(string $jobId):array{return $this->tx(function()use($jobId){$j=$this->get('SELECT state FROM import_jobs WHERE tenant_id=? AND id=?',$this->tenant,$jobId);if(!$j)V::bad('not_found','Import not found.');if($j['state']!=='checked')V::bad('invalid_state','Only an import that was checked but not committed can be discarded.');
  $this->run('DELETE FROM import_rows WHERE tenant_id=? AND job_id=?',$this->tenant,$jobId);$this->run("UPDATE import_jobs SET state='discarded' WHERE tenant_id=? AND id=?",$this->tenant,$jobId);return ['state'=>'discarded'];});}
 public function jobs():array{return array_map(fn($j)=>['id'=>$j['id'],'dataset'=>$j['dataset'],'source'=>$j['source'],'state'=>$j['state'],'policy'=>$j['policy']]+json_decode($j['summary_json'],true)+['createdAt'=>$j['created_at']],$this->all('SELECT * FROM import_jobs WHERE tenant_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200',$this->tenant));}
 public function quarantine(string $jobId):array{return array_map(fn($r)=>['line'=>(int)$r['line'],'data'=>V::object($r['data_json']),'errors'=>json_decode($r['errors_json'],true)],$this->all('SELECT line,data_json,errors_json FROM import_rows WHERE tenant_id=? AND job_id=? AND errors_json IS NOT NULL ORDER BY line LIMIT 1000',$this->tenant,$jobId));}
 public function records(string $dataset,int $limit=500):array{V::oneOf($dataset,array_keys(self::DATASETS));V::whole($limit,1,5000);return array_map(fn($r)=>['key'=>$r['record_key']]+(json_decode($r['data_json'],true)?:[])+['sourceJob'=>$r['source_job'],'updatedAt'=>$r['updated_at']],$this->all('SELECT record_key,data_json,source_job,updated_at FROM import_records WHERE tenant_id=? AND dataset=? ORDER BY record_key LIMIT ?',$this->tenant,$dataset,$limit));}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['jobs'=>fn($c,$p)=>['jobs'=>$c['store']->jobs()],'quarantine'=>fn($c,$p)=>['rows'=>$c['store']->quarantine((string)($p['jobId']??''))],'records'=>fn($c,$p)=>['records'=>$c['store']->records(($p['dataset']??'')?:'contacts')]],
 'commands'=>[
  'check'=>function($c,$b){unset($b['action']);return $c['store']->check($b,$c['actor'],$c['now']);},
  'commit'=>fn($c,$b)=>$c['store']->commit(V::field($b,'jobId'),$c['actor'],$c['now']),
  'rollback'=>fn($c,$b)=>$c['store']->rollback(V::field($b,'jobId'),$c['actor'],$c['now']),
  'discard'=>fn($c,$b)=>$c['store']->discard(V::field($b,'jobId')),
 ]];
