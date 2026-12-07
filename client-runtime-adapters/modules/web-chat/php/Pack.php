<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\WebChat;
use Alma\Growth\{Queue,QueueStore,V};

/** Web chat grounded in owner-approved answers (PHP twin of ../store.ts and ../api.ts). No AI provider is used, so nothing is
 * invented; without a clear match the chat says so and offers a human follow-up. Runs with $contract in scope. */
final class Store extends QueueStore {
 private const STOP='a an and are can do does for from have how i in is it me my of on or the to we what when where which who why will with you your ar kada kaip kur kas yra ir ar man jūs jus mano su be į i';
 /** Same tokens as words() in ../store.ts. NFKC folding needs the intl extension; without it text is used as typed. */
 public static function words(string $s):array{
  $s=mb_strtolower($s);if(class_exists(\Normalizer::class))$s=(string)\Normalizer::normalize($s,\Normalizer::FORM_KC);$stop=array_flip(explode(' ',self::STOP));$out=[];
  foreach(preg_split('/[^\p{L}\p{N}]+/u',$s) as $w){$n=mb_strlen($w);if($n<=1||isset($stop[$w]))continue;$out[]=$n>5?mb_substr($w,0,max(5,$n-2)):$w;}
  return $out;
 }
 public function migrate():void{
  parent::migrate();
  $this->db->exec("CREATE TABLE IF NOT EXISTS chat_entries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, keywords TEXT NOT NULL, language TEXT NOT NULL, published INTEGER NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS chat_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS chat_questions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, question TEXT, matched TEXT, score INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
 }
 public function saveSettings(mixed $input):array{
  $s=V::onlyKeys(V::plain($input,'invalid_settings'),['greeting','disclosure','noAnswer','enabled','retentionDays'],'invalid_settings');if(!is_bool($s['enabled']??null))V::bad('invalid_settings','Enabled must be true or false.');
  $v=['greeting'=>V::text($s['greeting']??null,300,'invalid_settings','Greeting'),'disclosure'=>V::text($s['disclosure']??null,500,'invalid_settings','A disclosure that answers come from approved information'),'noAnswer'=>V::text($s['noAnswer']??null,300,'invalid_settings','The no-answer message'),'enabled'=>$s['enabled'],'retentionDays'=>V::whole($s['retentionDays']??null,1,365,'invalid_settings','Retention')];
  $this->run('INSERT INTO chat_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',$this->tenant,V::json($v));return $v;
 }
 public function settings():array{$r=$this->get('SELECT settings_json FROM chat_settings WHERE tenant_id=?',$this->tenant);if(!$r)V::bad('unavailable','Chat is not configured.');return json_decode($r['settings_json'],true);}
 public function saveEntry(string $entryId,mixed $input,mixed $expected,string $now):array{
  V::id($entryId);$e=V::onlyKeys(V::plain($input,'invalid_entry'),['question','answer','keywords','language','published'],'invalid_entry');if(!is_bool($e['published']??null))V::bad('invalid_entry','Published must be true or false.');
  $kw=is_array($e['keywords']??null)&&array_is_list($e['keywords'])?$e['keywords']:[];
  $v=['question'=>V::text($e['question']??null,300,'invalid_entry','Question'),'answer'=>V::text($e['answer']??null,2000,'invalid_entry','Approved answer'),'keywords'=>array_slice(array_map(fn($k)=>V::text($k,60,'invalid_entry','Keyword'),$kw),0,30),'language'=>V::text($e['language']??null,10,'invalid_entry','Language')];
  return $this->tx(function()use($entryId,$v,$e,$expected,$now){
   $old=$this->get('SELECT revision FROM chat_entries WHERE tenant_id=? AND id=?',$this->tenant,$entryId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The entry changed; reload.');
   if($old)$this->run('UPDATE chat_entries SET question=?,answer=?,keywords=?,language=?,published=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND id=?',$v['question'],$v['answer'],V::json($v['keywords']),$v['language'],$e['published']?1:0,V::iso($now),$this->tenant,$entryId);
   else $this->run('INSERT INTO chat_entries(tenant_id,id,question,answer,keywords,language,published,revision,updated_at) VALUES(?,?,?,?,?,?,?,1,?)',$this->tenant,$entryId,$v['question'],$v['answer'],V::json($v['keywords']),$v['language'],$e['published']?1:0,V::iso($now));
   return ['id'=>$entryId,'revision'=>$expected+1];
  });
 }
 public function entries():array{return array_map(fn($r)=>['id'=>$r['id'],'question'=>$r['question'],'answer'=>$r['answer'],'keywords'=>json_decode($r['keywords'],true),'language'=>$r['language'],'published'=>(bool)(int)$r['published'],'revision'=>(int)$r['revision']],$this->all('SELECT * FROM chat_entries WHERE tenant_id=? ORDER BY id',$this->tenant));}
 /** Match a question to the best published entry; answer only when the match is clear and ahead of the runner-up. */
 public function ask(string $question,mixed $language,string $now):array{
  $s=$this->settings();if(!$s['enabled'])V::bad('unavailable','Chat is not available.');$q=V::text($question,500,'invalid_question','A question');$at=V::iso($now);$qw=array_values(array_unique(self::words($q)));
  $scored=[];foreach($this->entries() as $e){if(!$e['published']||(V::truthy($language)&&$e['language']!==$language))continue;
   $kw=array_flip(array_merge(...array_map([self::class,'words'],$e['keywords']?:[''])));$ew=array_flip(self::words($e['question']));$score=0;
   foreach($qw as $w){if(isset($kw[$w]))$score+=3;elseif(isset($ew[$w]))$score+=2;}$scored[]=['e'=>$e,'score'=>$score];}
  usort($scored,fn($a,$b)=>$b['score']<=>$a['score']);
  $best=$scored[0]??null;$second=$scored[1]['score']??0;$clear=$best&&$best['score']>=3&&$best['score']>=$second+2;
  $this->run('INSERT INTO chat_questions(tenant_id,id,question,matched,score,at) VALUES(?,?,?,?,?,?)',$this->tenant,V::newId(),$q,$clear?$best['e']['id']:null,$best['score']??0,$at);
  return $clear?['answered'=>true,'answer'=>$best['e']['answer'],'source'=>['id'=>$best['e']['id'],'question'=>$best['e']['question']],'disclosure'=>$s['disclosure']]:['answered'=>false,'answer'=>$s['noAnswer'],'offerHuman'=>true,'disclosure'=>$s['disclosure']];
 }
 /** Questions without a clear answer, to write new approved entries. */
 public function gaps():array{return array_map(fn($r)=>['question'=>$r['question'],'at'=>$r['at']],$this->all('SELECT question,at FROM chat_questions WHERE tenant_id=? AND matched IS NULL AND question IS NOT NULL ORDER BY at DESC LIMIT 200',$this->tenant));}
 /** Remove question text older than the retention period; counts stay. */
 public function prune(string $now):array{$days=$this->settings()['retentionDays'];$cut=V::isoMs(V::stamp(V::iso($now))-$days*86400000);return ['pruned'=>$this->run('UPDATE chat_questions SET question=NULL WHERE tenant_id=? AND at<? AND question IS NOT NULL',$this->tenant,$cut)];}
 public function escalate(array $in,string $now):array{
  $email=V::text($in['email']??null,254,'invalid_request','Email');if(!V::isEmail($email))V::bad('invalid_request','The email is invalid.');
  $title='Chat: '.mb_substr(V::text($in['question']??null,2000,'invalid_request','Question'),0,80);
  $data=['question'=>$in['question']];if(V::optionalText($in['name']??null,120))$data['name']=$in['name'];$data['email']=$email;
  return $this->createPublic($title,$data,$in['key']??null,$now);
 }
 public function stats():array{$r=$this->get('SELECT count(*) n,sum(matched IS NOT NULL) a FROM chat_questions WHERE tenant_id=?',$this->tenant);return ['questions'=>(int)$r['n'],'answered'=>(int)($r['a']??0),'unanswered'=>(int)$r['n']-(int)($r['a']??0)];}
}
$pack=Queue::pack($contract['queue'],fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['queue']),null,
 ['entries'=>fn($c,$p)=>['entries'=>$c['store']->entries()],'gaps'=>fn($c,$p)=>['questions'=>$c['store']->gaps(),'stats'=>$c['store']->stats()]],
 ['save-settings'=>fn($c,$b)=>$c['store']->saveSettings($b['settings']??null),'save-entry'=>fn($c,$b)=>$c['store']->saveEntry(V::field($b,'id'),$b['entry']??null,$b['revision']??null,$c['now']),'prune'=>fn($c,$b)=>$c['store']->prune($c['now'])]);
$pack['publicQueries']=['intro'=>function($c,$p){$s=$c['store']->settings();return $s['enabled']?['enabled'=>true,'greeting'=>$s['greeting'],'disclosure'=>$s['disclosure']]:['enabled'=>false];}];
$pack['publicCommands']=['ask'=>fn($c,$b)=>$c['store']->ask(V::field($b,'question'),$b['language']??null,$c['now']),'escalate'=>fn($c,$b)=>$c['store']->escalate($b,$c['now'])];
return $pack;
