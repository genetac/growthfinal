<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Work-queue primitive for the PHP client. Mirrors client-runtime-adapters/kernel/node/queue.ts: the same tables,
 * state machine checks, field validation, history and erasure, configured by the same queue configuration JSON. */
final class QueueData {
 public static function validate(array $fields,mixed $value,bool $publicOnly=false):array{
  $raw=$value===null?[]:V::plain($value,'invalid_item');
  $allowed=array_values(array_filter($fields,fn($f)=>!$publicOnly||!empty($f['publicInput'])));V::onlyKeys($raw,array_column($allowed,'key'),'invalid_item');
  $out=[];
  foreach($allowed as $f){
   $k=$f['key'];$v=$raw[$k]??null;$kind=$f['kind'];
   if($v===null||$v===''){if(!empty($f['required']))V::bad('required_field',"$k is required.");continue;}
   if($kind==='checkbox'){if(!is_bool($v))V::bad('invalid_item',"$k must be true or false.");$out[$k]=$v;continue;}
   if($kind==='number'){$out[$k]=V::whole($v,$f['min']??-1e9,$f['max']??1e9,'invalid_item',$f['label']??$k);continue;}
   if($kind==='money'){$out[$k]=Money::minor($v,$k);continue;}
   $s=V::text($v,$f['max']??($kind==='textarea'?4000:300),'invalid_item',$k);
   if($kind==='email'&&!V::isEmail($s))V::bad('invalid_item',"$k must be an email address.");
   if($kind==='phone'&&preg_match('/^[+0-9 ()-]{3,40}$/',$s)!==1)V::bad('invalid_item',"$k must be a phone number.");
   if($kind==='date'&&!V::isDate($s))V::bad('invalid_item',"$k must be a date.");
   if($kind==='url'&&!in_array(strtolower((string)parse_url($s,PHP_URL_SCHEME)),['https','http'],true)||($kind==='url'&&!parse_url($s,PHP_URL_HOST)))V::bad('invalid_item',"$k must be a web address.");
   if($kind==='select'&&!in_array($s,$f['options'],true))V::bad('invalid_item',"$k is not an allowed option.");
   $out[$k]=$s;
  }
  return $out;
 }
}

class QueueStore extends ScopedStore {
 public readonly array $config;
 public function __construct(\PDO $db,string $tenant,array $config){
  parent::__construct($db,$tenant);$st=$config['states'];
  $bad=!in_array($config['initial'],$st,true)||array_filter($config['closed'],fn($s)=>!in_array($s,$st,true));
  foreach($config['transitions'] as $a=>$b)if(!in_array($a,$st,true)||array_diff($b,$st))$bad=true;
  if($bad)throw new \LogicException('Invalid queue configuration for '.$config['kind']);
  $this->config=$config;
 }
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS work_items (
    tenant_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL, title TEXT, data_json TEXT, assignee TEXT, due_date TEXT,
    priority INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(tenant_id,kind,id));
   CREATE INDEX IF NOT EXISTS work_items_queue ON work_items(tenant_id,kind,state,due_date);
   CREATE INDEX IF NOT EXISTS work_items_page ON work_items(tenant_id,kind,created_at DESC,id DESC);
   CREATE TABLE IF NOT EXISTS work_history (
    tenant_id TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL, by_actor TEXT NOT NULL, event TEXT NOT NULL, detail TEXT,
    PRIMARY KEY(tenant_id,kind,item_id,seq));
   CREATE TRIGGER IF NOT EXISTS work_history_no_rewrite BEFORE UPDATE ON work_history WHEN NEW.detail IS NOT NULL OR NEW.event<>OLD.event OR NEW.at<>OLD.at OR NEW.by_actor<>OLD.by_actor OR NEW.item_id<>OLD.item_id BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS work_history_no_delete BEFORE DELETE ON work_history BEGIN SELECT RAISE(ABORT,'append_only'); END;");
 }
 protected function kind():string{return $this->config['kind'];}
 private function item(string $id):?array{return $this->get('SELECT * FROM work_items WHERE tenant_id=? AND kind=? AND id=?',$this->tenant,$this->kind(),$id);}
 protected function live(string $id):array{$r=$this->item($id);if(!$r||(int)$r['erased'])V::bad('not_found','Item not found.');return $r;}
 private function history(string $id,string $by,string $at,string $event,?string $detail=null):void{
  $seq=(int)$this->get('SELECT coalesce(max(seq),0)+1 n FROM work_history WHERE tenant_id=? AND kind=? AND item_id=?',$this->tenant,$this->kind(),$id)['n'];
  $this->run('INSERT INTO work_history(tenant_id,kind,item_id,seq,at,by_actor,event,detail) VALUES(?,?,?,?,?,?,?,?)',$this->tenant,$this->kind(),$id,$seq,$at,$by,$event,$detail);
 }
 private function checkRevision(array $r,mixed $expected):void{if((int)$r['revision']!==$expected)V::bad('stale_revision','This item changed; reload it before saving.');}
 private function common(array $in):array{
  $due=$in['dueDate']??null;$a=$in['assignee']??null;
  return ['title'=>V::text($in['title']??null,$this->config['titleMax']??200,'invalid_item','A title'),'assignee'=>$a?V::text($a,120,'invalid_item','An assignee'):null,
   'dueDate'=>$due?(V::isDate($due)?$due:V::bad('invalid_item','The due date is invalid.')):null,'priority'=>!array_key_exists('priority',$in)?0:V::whole($in['priority'],0,3,'invalid_item','Priority')];
 }
 /** Module rules: refuse or annotate data before it is stored, and check a state change against the item's data. */
 protected function beforeSave(array &$data,?array $existing,array &$input,?string $now=null):void{}
 protected function beforeMove(array $item,string $to,array $data):void{}
 private function insert(array $in,array $data,string $by,string $now):array{
  $this->beforeSave($data,null,$in,$now);$c=$this->common($in);$id=V::newId();$at=V::iso($now);
  $this->run('INSERT INTO work_items(tenant_id,kind,id,state,title,data_json,assignee,due_date,priority,revision,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,1,?,?,?,?)',$this->tenant,$this->kind(),$id,$this->config['initial'],$c['title'],V::json((object)$data),$c['assignee'],$c['dueDate'],$c['priority'],$at,$by,$at,$by);
  $this->history($id,$by,$at,'created',$this->config['initial']);
  return ['id'=>$id,'state'=>$this->config['initial'],'revision'=>1];
 }
 public function create(mixed $input,string $by,string $now,mixed $key=null):array{
  $who=V::actor($by);$in=V::plain($input,'invalid_item');$data=QueueData::validate($this->config['fields'],$in['data']??null);
  if($key!==null&&$key!==false&&$key!==''&&$key!==0)return $this->command($this->kind().':create',$key,['input'=>$in,'data'=>$data],$now,fn()=>$this->insert($in,$data,$who,$now));
  return $this->tx(fn()=>$this->insert($in,$data,$who,$now));
 }
 /** Public intake for kinds that allow it; only fields marked publicInput are accepted, and a request key is mandatory. */
 public function createPublic(string $title,mixed $data,mixed $key,string $now):array{
  if(empty($this->config['publicCreate']))V::bad('unavailable','Public requests are not enabled.');
  $clean=QueueData::validate($this->config['fields'],$data,true);
  return $this->command($this->kind().':public',$key,['title'=>$title,'clean'=>$clean],$now,function()use($title,$clean,$now){$r=$this->insert(['title'=>$title],$clean,'public',$now);return ['id'=>$r['id'],'state'=>$r['state']];});
 }
 public function update(string $id,mixed $input,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$in=V::plain($input,'invalid_item');$data=QueueData::validate($this->config['fields'],$in['data']??null);$c=$this->common($in);
  return $this->tx(function()use($id,$in,$expected,$who,$at,$data,$c,$now){
   $r=$this->live($id);$this->checkRevision($r,$expected);
   if(in_array($r['state'],$this->config['closed'],true))V::bad('invalid_state','A closed item cannot be edited.');
   $this->beforeSave($data,$r,$in,$now);
   $keep=fn(string $k,mixed $fresh,mixed $old)=>array_key_exists($k,$in)?$fresh:$old;
   $this->run('UPDATE work_items SET title=?,data_json=?,assignee=?,due_date=?,priority=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',$c['title'],V::json((object)$data),$keep('assignee',$c['assignee'],$r['assignee']),$keep('dueDate',$c['dueDate'],$r['due_date']),$keep('priority',$c['priority'],$r['priority']),$at,$who,$this->tenant,$this->kind(),$id);
   $this->history($id,$who,$at,'updated');return ['revision'=>$expected+1];
  });
 }
 public function move(string $id,string $state,mixed $expected,string $by,string $now,bool $owner=false):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$state,$expected,$who,$at,$owner){
   $r=$this->live($id);$this->checkRevision($r,$expected);$from=$r['state'];
   if($from===$state)return ['revision'=>$expected,'changed'=>false];
   if(!in_array($state,$this->config['transitions'][$from]??[],true))V::bad('invalid_state',"An item cannot move from $from to $state.");
   if(($this->config['approvalRoles'][$state]??null)==='owner'&&!$owner)V::bad('forbidden','Owner approval is required for this step.');
   if(in_array($state,$this->config['requireAssigneeFor']??[],true)&&!$r['assignee'])V::bad('invalid_state','Assign the item before this step.');
   $this->beforeMove($r,$state,json_decode($r['data_json'],true)?:[]);
   if(!empty($this->config['separateApprover'])&&!empty($this->config['approvalRoles'][$state])&&$r['created_by']===$who)V::bad('forbidden','Another person must approve an item they did not create.');
   $this->run('UPDATE work_items SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',$state,$at,$who,$this->tenant,$this->kind(),$id);
   $this->history($id,$who,$at,'moved',$from.'→'.$state);return ['revision'=>$expected+1,'changed'=>true];
  });
 }
 public function assign(string $id,?string $assignee,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$to=$assignee?V::text($assignee,120,'invalid_item','An assignee'):null;
  return $this->tx(function()use($id,$to,$expected,$who,$at){
   $r=$this->live($id);$this->checkRevision($r,$expected);
   $this->run('UPDATE work_items SET assignee=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?',$to,$at,$who,$this->tenant,$this->kind(),$id);
   $this->history($id,$who,$at,'assigned',$to??'unassigned');return ['revision'=>$expected+1];
  });
 }
 public function note(string $id,mixed $body,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$clean=V::text($body,4000,'invalid_note','A note');
  return $this->tx(function()use($id,$who,$at,$clean){$this->live($id);$this->history($id,$who,$at,'note',$clean);return ['ok'=>true];});
 }
 protected function present(array $r,?string $today=null):array{
  $closed=in_array($r['state'],$this->config['closed'],true);
  return ['id'=>$r['id'],'state'=>$r['state'],'title'=>(string)$r['title'],'data'=>V::object((string)$r['data_json']),'assignee'=>$r['assignee']?:null,'dueDate'=>$r['due_date']?:null,'priority'=>(int)$r['priority'],'revision'=>(int)$r['revision'],
   'createdAt'=>$r['created_at'],'createdBy'=>$r['created_by'],'updatedAt'=>$r['updated_at'],'closed'=>$closed,'overdue'=>(bool)($today&&!$closed&&$r['due_date']&&$r['due_date']<$today),'unassigned'=>!$closed&&!$r['assignee']];
 }
 public function read(string $id,?string $now=null):?array{
  $r=$this->item($id);if(!$r||(int)$r['erased'])return null;
  $history=array_map(fn($h)=>['seq'=>(int)$h['seq'],'at'=>$h['at'],'by'=>$h['by_actor'],'event'=>$h['event'],'detail'=>$h['detail']],$this->all('SELECT seq,at,by_actor,event,detail FROM work_history WHERE tenant_id=? AND kind=? AND item_id=? ORDER BY seq',$this->tenant,$this->kind(),$id));
  return $this->present($r,$now?substr(V::iso($now),0,10):null)+['history'=>$history];
 }
 /** Open items first by priority and due date; unassigned and overdue stay visible until closed. */
 public function list(array $filter=[],?string $now=null):array{
  $limit=array_key_exists('limit',$filter)?V::whole($filter['limit'],1,500,'invalid_request','The page size'):100;
  $state=$filter['state']??null;if($state!==null&&!in_array($state,$this->config['states'],true))V::bad('invalid_request','Unknown state.');
  $where=['tenant_id=?','kind=?','erased=0'];$p=[$this->tenant,$this->kind()];
  if($state){$where[]='state=?';$p[]=$state;}
  if(!empty($filter['assignee'])){$where[]='assignee=?';$p[]=$filter['assignee'];}
  if(!empty($filter['open'])&&$this->config['closed']){$where[]='state NOT IN ('.implode(',',array_fill(0,count($this->config['closed']),'?')).')';array_push($p,...$this->config['closed']);}
  $today=$now?substr(V::iso($now),0,10):null;$p[]=$limit;
  return array_map(fn($r)=>$this->present($r,$today),$this->all('SELECT * FROM work_items WHERE '.implode(' AND ',$where)." ORDER BY priority DESC,coalesce(due_date,'9999-12-31'),created_at,id LIMIT ?",...$p));
 }
 public function counts():array{
  $out=array_fill_keys($this->config['states'],0);
  foreach($this->all('SELECT state,count(*) n FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 GROUP BY state',$this->tenant,$this->kind()) as $r)$out[$r['state']]=(int)$r['n'];
  return $out;
 }
 /** Items whose personal email fields match, for an access request in this business only. */
 public function exportFor(mixed $email):array{
  if(!V::isBounded($email,254))V::bad('invalid_request','An email address is required.');
  $target=strtolower(trim($email));$keys=array_column(array_filter($this->config['fields'],fn($f)=>$f['kind']==='email'),'key');$out=[];
  foreach($this->all('SELECT * FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 ORDER BY created_at,id',$this->tenant,$this->kind()) as $r){
   $i=$this->present($r);$d=(array)$i['data'];
   foreach($keys as $k)if(strtolower((string)($d[$k]??''))===$target){$out[]=$i+['history'=>$this->read($i['id'])['history']];break;}
  }
  return $out;
 }
 /** Erasure clears the title, all data and note text; the state history skeleton stays for audit. */
 public function erase(string $id,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$who,$at){
   $r=$this->item($id);if(!$r)V::bad('not_found','Item not found.');if((int)$r['erased'])return ['erased'=>false];
   $this->run("UPDATE work_items SET title='[erased]',data_json='{}',assignee=NULL,erased=1,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND kind=? AND id=?",$at,$who,$this->tenant,$this->kind(),$id);
   $this->run("UPDATE work_history SET detail=NULL WHERE tenant_id=? AND kind=? AND item_id=? AND event='note'",$this->tenant,$this->kind(),$id);
   $this->history($id,$who,$at,'erased');return ['erased'=>true];
  });
 }
}

/** Standard admin and public handlers for a queue-backed module (the PHP twin of queueApi). */
final class Queue {
 public static function handlers(?callable $publicTitle=null):array{
  return [
   'queries'=>[
    'list'=>fn($c,$p)=>['items'=>$c['store']->list(['state'=>($p['state']??'')?:null,'assignee'=>($p['assignee']??'')?:null,'open'=>($p['open']??'')==='1'],$c['now']),'counts'=>$c['store']->counts()],
    'item'=>function($c,$p){$i=$c['store']->read((string)($p['id']??''),$c['now']);return $i?['item'=>$i]:V::bad('not_found','Item not found.');},
    'export'=>fn($c,$p)=>['items'=>$c['store']->exportFor((string)($p['email']??''))],
   ],
   'commands'=>[
    'create'=>fn($c,$b)=>$c['store']->create($b,$c['actor'],$c['now'],$b['requestKey']??null),
    'update'=>fn($c,$b)=>$c['store']->update(V::field($b,'id'),$b,$b['revision']??null,$c['actor'],$c['now']),
    'move'=>fn($c,$b)=>$c['store']->move(V::field($b,'id'),V::field($b,'state'),$b['revision']??null,$c['actor'],$c['now'],$c['owner']),
    'assign'=>fn($c,$b)=>$c['store']->assign(V::field($b,'id'),is_string($b['assignee']??null)&&$b['assignee']!==''?$b['assignee']:null,$b['revision']??null,$c['actor'],$c['now']),
    'note'=>fn($c,$b)=>$c['store']->note(V::field($b,'id'),V::field($b,'body'),$c['actor'],$c['now']),
    'erase'=>fn($c,$b)=>$c['store']->erase(V::field($b,'id'),$c['actor'],$c['now']),
   ],
   'publicCommands'=>[
    'submit'=>function($c,$b)use($publicTitle){$data=$b['data']??[];return $c['store']->createPublic($publicTitle?$publicTitle(is_array($data)?$data:[]):'Public request',$data,V::field($b,'requestKey'),$c['now']);},
   ],
  ];
 }
 /** A pack file for a queue module: its store factory plus the standard handlers and any extras. As in Node's queueModule,
  * the public submit command exists only when the queue configuration enables public requests. */
 public static function pack(array $queue,callable $store,?callable $publicTitle=null,array $extraQueries=[],array $extraCommands=[]):array{
  $h=self::handlers($publicTitle);$h['queries']=$extraQueries+$h['queries'];$h['commands']=$extraCommands+$h['commands'];$h['store']=$store;
  if(empty($queue['publicCreate']))unset($h['publicCommands']);
  return $h;
 }
}
