<?php
declare(strict_types=1);
namespace Alma\Growth;

// In a kit this file sits next to the PHP module kernel (src/Growth); tests load the kernel themselves.
if(is_file(__DIR__.'/Route.php'))require_once __DIR__.'/Route.php';

/** PHP twin of ../intake-node.ts on the PHP module kernel: the same tables (a client database moves between runtimes
 * unchanged), error codes, stored JSON and replay rules. The caller owns authentication; see IntakeHttp for the routes. */
final class IntakeError extends \RuntimeException {
 public function __construct(public readonly string $codeName,string $message){parent::__construct($message);}
}
final class IntakeStore extends ScopedStore {
 private const KINDS=['text','email','textarea','select','checkbox'];
 private static function bad(string $code,string $message):never{throw new IntakeError($code,$message);}
 private static function key(mixed $v):bool{return is_string($v)&&preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$v)===1;}
 /** JavaScript: v.trim().length>0, v.length<=n (UTF-16 units) and no control characters. */
 private static function bounded(mixed $v,int $n):bool{return is_string($v)&&V::trim($v)!==''&&self::units($v)<=$n&&preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v)!==1;}
 private static function units(string $v):int{return intdiv(strlen((string)mb_convert_encoding($v,'UTF-16LE','UTF-8')),2);}
 private static function stamp(mixed $v):string{if(!is_string($v)||V::parse($v)===null)self::bad('invalid_time','A valid timestamp is required.');return $v;}
 private static function actor(mixed $v):string{if(!self::bounded($v,120))self::bad('invalid_actor','A valid staff identity is required.');return V::trim($v);}
 /** JSON.stringify of a field map: an empty map stays {}. */
 private static function map(array $v):string{return $v===[]?'{}':V::json($v);}
 private static function isObject(mixed $v):bool{return $v instanceof \stdClass;}

 /** Validates a decoded form (objects as stdClass, as JSON.parse would give) and returns the stored definition. */
 private static function definition(mixed $in):array{
  $o=self::isObject($in)?get_object_vars($in):null;
  if(!$o||!self::bounded($o['title']??null,120)||!is_string($o['notice']??null)||self::units($o['notice'])>2000||!is_array($o['fields']??null)||!array_is_list($o['fields'])||count($o['fields'])<1||count($o['fields'])>20||!is_bool($o['published']??null))self::bad('invalid_form','Provide a title and 1–20 valid fields.');
  if($o['published']&&V::trim($o['notice'])==='')self::bad('notice_required','A published form needs a privacy notice.');
  $seen=[];$fields=[];
  foreach($o['fields'] as $raw){
   $f=self::isObject($raw)?get_object_vars($raw):null;
   if(!$f||!self::key($f['key']??null)||isset($seen[$f['key']])||!self::bounded($f['label']??null,120)||!is_bool($f['required']??null)||!in_array($f['kind']??null,self::KINDS,true))self::bad('invalid_field','The form contains an invalid or duplicate field.');
   $seen[$f['key']]=true;$has=array_key_exists('maxLength',$f);
   if($has&&(!is_int($f['maxLength'])||$f['maxLength']<1||$f['maxLength']>4000||in_array($f['kind'],['select','checkbox'],true)))self::bad('invalid_field','The field length is invalid.');
   if($f['kind']==='select'){
    $opts=$f['options']??null;if(!is_array($opts)||!array_is_list($opts)||count($opts)<1||count($opts)>50||array_filter($opts,fn($x)=>!self::bounded($x,120))||count(array_unique(array_map(fn($x)=>V::trim($x),$opts)))!==count($opts))self::bad('invalid_field','Choose unique, bounded options.');
   }elseif(array_key_exists('options',$f))self::bad('invalid_field','Only selection fields have options.');
   $field=['key'=>$f['key'],'label'=>V::trim($f['label']),'kind'=>$f['kind'],'required'=>$f['required']];
   if($has)$field['maxLength']=$f['maxLength'];
   if(isset($opts)&&$f['kind']==='select')$field['options']=array_map(fn($x)=>V::trim($x),$opts);
   unset($opts);$fields[]=$field;
  }
  return ['title'=>V::trim($o['title']),'notice'=>V::trim($o['notice']),'fields'=>$fields,'published'=>$o['published']];
 }
 private static function rawAnswers(mixed $value):array{
  if(!self::isObject($value))self::bad('invalid_answers','Answers must be a field map.');
  $e=get_object_vars($value);
  if(count($e)>20)self::bad('invalid_answers','Answers contain an invalid field.');
  foreach($e as $k=>$v)if(!self::key((string)$k)||(!is_string($v)&&!is_bool($v))||(is_string($v)&&self::units($v)>4000))self::bad('invalid_answers','Answers contain an invalid field.');
  ksort($e,SORT_STRING);return $e;
 }
 private static function validate(array $fields,array $raw):array{
  $known=array_column($fields,'key');
  foreach(array_keys($raw) as $k)if(!in_array((string)$k,$known,true))self::bad('invalid_answers','Answers contain an unknown field.');
  $out=[];
  foreach($fields as $f){
   $value=array_key_exists($f['key'],$raw)?$raw[$f['key']]:null;$present=array_key_exists($f['key'],$raw);
   if($f['kind']==='checkbox'){
    if($present&&!is_bool($value))self::bad('invalid_answers','A checkbox answer must be true or false.');
    if($f['required']&&$value!==true)self::bad('required_field','A required checkbox was not confirmed.');
    if($present)$out[$f['key']]=$value;
    continue;
   }
   if(!$present||$value===''){if($f['required'])self::bad('required_field','A required field is missing.');continue;}
   if(!is_string($value)||!self::bounded($value,$f['maxLength']??($f['kind']==='textarea'?4000:254)))self::bad('invalid_answers','An answer is invalid or too long.');
   $clean=V::trim($value);
   if($f['kind']==='email'&&preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u',$clean)!==1)self::bad('invalid_answers','An email address is invalid.');
   if($f['kind']==='select'&&!in_array($clean,$f['options'],true))self::bad('invalid_answers','The selected option is invalid.');
   $out[$f['key']]=$clean;
  }
  return $out;
 }

 public function __construct(\PDO $db,string $tenant){if(!self::bounded($tenant,120))self::bad('invalid_tenant','A business scope is required.');parent::__construct($db,$tenant);}
 public function migrate():void{
  $this->db->exec('CREATE TABLE IF NOT EXISTS intake_forms (
    tenant_id TEXT NOT NULL, form_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,form_id));
   CREATE TABLE IF NOT EXISTS intake_submissions (
    id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, form_id TEXT NOT NULL, request_key TEXT NOT NULL, request_hash TEXT,
    form_revision INTEGER NOT NULL, form_snapshot TEXT NOT NULL, answers_json TEXT, notice_snapshot TEXT NOT NULL, state TEXT NOT NULL,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    UNIQUE(tenant_id,form_id,request_key), FOREIGN KEY(tenant_id,form_id) REFERENCES intake_forms(tenant_id,form_id));
   CREATE INDEX IF NOT EXISTS intake_inbox ON intake_submissions(tenant_id,state,created_at,id);
   CREATE INDEX IF NOT EXISTS intake_inbox_page ON intake_submissions(tenant_id,created_at DESC,id DESC);
   CREATE TABLE IF NOT EXISTS intake_rate_windows (
    tenant_id TEXT NOT NULL, minute INTEGER NOT NULL, attempts INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,minute));');
 }
 /** Rolls back and rethrows intake errors unchanged (the kernel only translates its own trigger messages). */
 protected function translate(\Throwable $e):\Throwable{return $e;}
 private function formRow(string $id):?array{return $this->get('SELECT * FROM intake_forms WHERE tenant_id=? AND form_id=?',$this->tenant,$id);}
 private function submissionRow(string $id):?array{return $this->get('SELECT * FROM intake_submissions WHERE tenant_id=? AND id=?',$this->tenant,$id);}
 public function saveForm(mixed $id,mixed $input,mixed $expected,string $by,string $now):array{
  if(!self::key($id)||!is_int($expected)||$expected<0)self::bad('invalid_form','The form ID or revision is invalid.');
  $definition=self::definition($input);$who=self::actor($by);$at=self::stamp($now);
  return $this->tx(function()use($id,$definition,$expected,$who,$at){
   $old=$this->formRow($id);
   if(($old?(int)$old['revision']:0)!==$expected)self::bad('stale_revision','The form changed; reload it before saving.');
   if($old)$this->run('UPDATE intake_forms SET revision=revision+1,definition_json=?,updated_at=?,updated_by=? WHERE tenant_id=? AND form_id=?',V::json($definition),$at,$who,$this->tenant,$id);
   else $this->run('INSERT INTO intake_forms(tenant_id,form_id,revision,definition_json,created_at,updated_at,updated_by) VALUES(?,?,1,?,?,?,?)',$this->tenant,$id,V::json($definition),$at,$at,$who);
   return ['id'=>$id,'revision'=>$expected+1];
  });
 }
 public function getForm(string $id,bool $includeDraft=false):?array{
  $row=$this->formRow($id);if(!$row)return null;$d=json_decode($row['definition_json'],true);
  if(!$includeDraft&&!$d['published'])return null;
  return ['id'=>$id,'revision'=>(int)$row['revision']]+$d;
 }
 public function listForms():array{return array_map(function($r){$f=json_decode($r['definition_json'],true);return ['id'=>$r['form_id'],'revision'=>(int)$r['revision'],'title'=>$f['title'],'published'=>$f['published']];},
  $this->all('SELECT form_id,revision,definition_json FROM intake_forms WHERE tenant_id=? ORDER BY form_id LIMIT 200',$this->tenant));}
 /** Durable business-wide cap. It does not trust client-supplied IP headers. */
 public function consumePublicLimit(string $now,int $maximum=60):array{
  $millis=V::parse(self::stamp($now));if($maximum<1||$maximum>10000)self::bad('invalid_limit','The request limit is invalid.');
  $minute=intdiv($millis,60000);
  return $this->tx(function()use($minute,$maximum,$millis){
   $this->run('DELETE FROM intake_rate_windows WHERE tenant_id=? AND minute<?',$this->tenant,$minute-2);
   $changed=$this->run('INSERT INTO intake_rate_windows(tenant_id,minute,attempts) VALUES(?,?,1) ON CONFLICT(tenant_id,minute) DO UPDATE SET attempts=attempts+1 WHERE attempts<?',$this->tenant,$minute,$maximum);
   return ['limited'=>$changed===0,'retryAfterSec'=>max(1,(int)ceil((($minute+1)*60000-$millis)/1000))];
  });
 }
 public function submit(mixed $formId,mixed $requestKey,mixed $answers,string $now):array{
  if(!self::key($formId)||!is_string($requestKey)||preg_match('/^[A-Za-z0-9_-]{8,128}$/',$requestKey)!==1)self::bad('invalid_request','A valid form and submission token are required.');
  $raw=self::rawAnswers($answers);$requestHash=V::sha(self::map($raw));$tokenHash=V::sha('intake-token-v1:'.$requestKey);$at=self::stamp($now);
  return $this->tx(function()use($formId,$raw,$requestHash,$tokenHash,$at){
   $old=$this->get('SELECT id,request_hash FROM intake_submissions WHERE tenant_id=? AND form_id=? AND request_key=?',$this->tenant,$formId,$tokenHash);
   if($old){if($old['request_hash']===null)self::bad('erased_request','This submission was erased; start a new request.');if($old['request_hash']!==$requestHash)self::bad('request_conflict','This submission token was used for different answers.');return ['id'=>$old['id'],'created'=>false];}
   $row=$this->formRow($formId);if(!$row)self::bad('form_unavailable','The form is unavailable.');
   $d=json_decode($row['definition_json'],true);if(!$d['published'])self::bad('form_unavailable','The form is unavailable.');
   $saved=self::validate($d['fields'],$raw);$id=V::newId();
   $this->run("INSERT INTO intake_submissions(id,tenant_id,form_id,request_key,request_hash,form_revision,form_snapshot,answers_json,notice_snapshot,state,revision,created_at,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,'new',1,?,?,?)",$id,$this->tenant,$formId,$tokenHash,$requestHash,(int)$row['revision'],V::json($d),self::map($saved),$d['notice'],$at,$at,'public');
   return ['id'=>$id,'created'=>true];
  });
 }
 private function present(array $r):array{
  return ['id'=>$r['id'],'formId'=>$r['form_id'],'formRevision'=>(int)$r['form_revision'],'form'=>json_decode($r['form_snapshot'],true),'answers'=>V::object((string)$r['answers_json']),'notice'=>$r['notice_snapshot'],'state'=>$r['state'],'revision'=>(int)$r['revision'],'createdAt'=>$r['created_at'],'updatedAt'=>$r['updated_at']];
 }
 public function getSubmission(string $id):?array{$r=$this->submissionRow($id);return !$r||$r['state']==='erased'?null:$this->present($r);}
 public function list(?string $before=null,int $limit=50):array{
  if($limit<1||$limit>200)self::bad('invalid_request','The inbox page size is invalid.');
  $anchor=($before!==null&&$before!=='')?$this->submissionRow($before):null;if($before!==null&&$before!==''&&!$anchor)self::bad('invalid_request','The inbox cursor is invalid.');
  $rows=$anchor?$this->all("SELECT * FROM intake_submissions WHERE tenant_id=? AND state <> 'erased' AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?",$this->tenant,$anchor['created_at'],$anchor['created_at'],$anchor['id'],$limit)
   :$this->all("SELECT * FROM intake_submissions WHERE tenant_id=? AND state <> 'erased' ORDER BY created_at DESC,id DESC LIMIT ?",$this->tenant,$limit);
  return array_map(fn($r)=>$this->present($r),$rows);
 }
 public function move(mixed $id,mixed $state,mixed $expected,string $by,string $now):array{
  if(!in_array($state,['new','in_progress','closed'],true)||!is_int($expected)||$expected<1)self::bad('invalid_request','A valid state and revision are required.');
  $who=self::actor($by);$at=self::stamp($now);
  return $this->tx(function()use($id,$state,$expected,$who,$at){
   $row=$this->submissionRow($id);if(!$row||$row['state']==='erased')self::bad('not_found','Submission not found.');
   if((int)$row['revision']!==$expected)self::bad('stale_revision','The submission changed; reload it before saving.');
   if($row['state']===$state)return ['revision'=>$expected,'changed'=>false];
   $this->run('UPDATE intake_submissions SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$state,$at,$who,$this->tenant,$id);
   return ['revision'=>$expected+1,'changed'=>true];
  });
 }
 public function erase(string $id,string $by,string $now):array{
  $who=self::actor($by);$at=self::stamp($now);
  return $this->tx(function()use($id,$who,$at){
   $row=$this->submissionRow($id);if(!$row)self::bad('not_found','Submission not found.');
   if($row['state']==='erased')return ['erased'=>false];
   $this->run("UPDATE intake_submissions SET answers_json=NULL,request_hash=NULL,state='erased',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$id);
   return ['erased'=>true];
  });
 }
}

/** The three routes of ../intake-*-route.ts as pure functions: request array in, response array out, the same guard order,
 * status codes and bodies as Node. deps: enabled, can, owner, actor, store, clock (as in Route::deps). */
final class IntakeHttp {
 private const H=['Cache-Control'=>'no-store'];
 private static function json(mixed $v,int $status=200,array $extra=[]):array{return ['status'=>$status,'body'=>$v,'headers'=>self::H+$extra];}
 private static function disabled():array{return self::json(['error'=>'This module is not enabled for this client.'],404);}
 public static function failure(\Throwable $e):array{
  if(!$e instanceof IntakeError)return self::json(['error'=>'The request could not be completed.'],500);
  $c=$e->codeName;$status=$c==='body_too_large'?413:($c==='content_type'?415:(in_array($c,['form_unavailable','not_found'],true)?404:(in_array($c,['stale_revision','request_conflict','erased_request'],true)?409:400)));
  return self::json(['error'=>$e->getMessage(),'code'=>$c],$status);
 }
 /** readIntakeJson: JSON content type, declared and actual size bounds, strict UTF-8; objects decode as stdClass. */
 private static function body(array $req,int $max):mixed{
  if(preg_match('/^application\/json(?:\s*;|$)/i',(string)($req['contentType']??''))!==1)throw new IntakeError('content_type','Use a JSON request.');
  $len=$req['contentLength']??null;if($len!==null&&$len!==''&&(preg_match('/^\d+$/',(string)$len)!==1||(int)$len>$max))throw new IntakeError('body_too_large','The request is too large.');
  $raw=$req['body'];if($raw===null)throw new IntakeError('invalid_body','The request body is missing.');
  if(strlen($raw)>$max)throw new IntakeError('body_too_large','The request is too large.');
  if(!mb_check_encoding($raw,'UTF-8'))throw new IntakeError('invalid_body','The request body is invalid.');
  try{return json_decode($raw,false,512,JSON_THROW_ON_ERROR);}catch(\JsonException){throw new IntakeError('invalid_body','The request body is invalid.');}
 }
 private static function fields(\stdClass $b):array{return array_keys(get_object_vars($b));}
 public static function adminGet(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  if(!($d['can'])('customers'))return self::json(['error'=>'Unauthorized.'],401);
  try{
   $store=($d['store'])();$q=$req['query'];$id=$q['form']??null;$sub=$q['submission']??null;
   if($sub!==null&&$sub!==''){if(!($d['owner'])())return self::json(['error'=>'Owner permission required.'],403);$s=$store->getSubmission((string)$sub);return $s?self::json(['submission'=>$s]):self::json(['error'=>'Request not found.'],404);}
   if($id!==null&&$id!==''){$f=$store->getForm((string)$id,true);return $f?self::json(['form'=>$f]):self::json(['error'=>'Form not found.'],404);}
   $subs=$store->list(isset($q['before'])?(string)$q['before']:null);
   return self::json(['forms'=>$store->listForms(),'submissions'=>$subs,'nextBefore'=>count($subs)===50?$subs[49]['id']:null]);
  }catch(\Throwable $e){return self::failure($e);}
 }
 public static function adminPost(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  if(!($d['can'])('customers'))return self::json(['error'=>'Unauthorized.'],401);
  if(!$req['sameOrigin'])return self::json(['error'=>'Invalid request origin.'],403);
  try{
   $b=self::body($req,65536);
   if(!$b instanceof \stdClass)return self::json(['error'=>'Invalid request.'],400);
   $action=$b->action??null;
   $allowed=$action==='save-form'?['action','id','form','revision']:($action==='move'?['action','id','state','revision']:($action==='erase'?['action','id']:[]));
   if(!$allowed||array_diff(self::fields($b),$allowed)||!is_string($b->id??null))return self::json(['error'=>'Invalid action or fields.'],400);
   if(($action==='save-form'||$action==='erase')&&!($d['owner'])())return self::json(['error'=>'Owner permission required.'],403);
   $store=($d['store'])();$by=($d['actor'])();$now=($d['clock'])();
   $r=$action==='save-form'?$store->saveForm($b->id,$b->form??null,$b->revision??null,$by,$now):($action==='move'?$store->move($b->id,$b->state??null,$b->revision??null,$by,$now):$store->erase($b->id,$by,$now));
   return self::json($r);
  }catch(\Throwable $e){return self::failure($e);}
 }
 public static function form(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  try{
   $id=(string)($req['query']['id']??'');
   if(preg_match('/^[a-z][a-z0-9_-]{0,63}$/',$id)!==1)return self::json(['error'=>'Form unavailable.'],404);
   $f=($d['store'])()->getForm($id);return $f?self::json(['form'=>$f]):self::json(['error'=>'Form unavailable.'],404);
  }catch(\Throwable $e){return self::failure($e);}
 }
 public static function submit(array $req,array $d):array{
  if(!$d['enabled'])return self::disabled();
  try{
   $store=($d['store'])();$now=($d['clock'])();$limit=$store->consumePublicLimit($now);
   if($limit['limited'])return self::json(['error'=>'Too many requests. Please try again shortly.'],429,['Retry-After'=>(string)$limit['retryAfterSec']]);
   $b=self::body($req,16384);
   if(!$b instanceof \stdClass||array_diff(self::fields($b),['formId','requestKey','answers','website'])||!is_string($b->formId??null)||!is_string($b->requestKey??null)||(property_exists($b,'website')&&$b->website!==''))return self::json(['error'=>'Invalid request.'],400);
   return self::json($store->submit($b->formId,$b->requestKey,$b->answers??null,$now));
  }catch(\Throwable $e){return self::failure($e);}
 }
 /** Kit wiring: the same request and dependencies the pack routes use. */
 public static function request():array{
  $origin=\Alma\Http::header('Origin');$site=rtrim(\Alma\Config::siteUrl(),'/');$method=\Alma\Http::method();
  return ['method'=>$method,'query'=>$_GET,'contentType'=>$_SERVER['CONTENT_TYPE']??'','contentLength'=>$_SERVER['CONTENT_LENGTH']??null,
   'body'=>$method==='POST'?(string)file_get_contents('php://input',false,null,0,65537):null,'sameOrigin'=>$origin!==''&&$origin===$site];
 }
 public static function deps():array{
  return ['enabled'=>\Alma\GrowthModules::enabled('intake'),'can'=>fn(string $p)=>\Alma\Auth::can($p),'owner'=>fn()=>\Alma\Auth::isOwner(),'actor'=>fn()=>\Alma\Auth::actor(),
   'store'=>fn()=>Runtime::store('intake',fn(\PDO $db,string $t)=>new IntakeStore($db,$t)),'clock'=>fn()=>V::isoMs((int)floor(microtime(true)*1000))];
 }
 public static function send(array $r):never{\Alma\Http::send($r['status'],$r['body'],$r['headers']);}
}
