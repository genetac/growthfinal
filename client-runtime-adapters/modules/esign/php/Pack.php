<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Esign;
use Alma\Growth\{ScopedStore,V};

/** Simple electronic signatures (PHP twin of ../store.ts and ../api.ts): frozen text and SHA-256, private signer links, typed name
 * plus consent, and a hash-chained event log that verifies the same way in both runtimes. Not an advanced or qualified signature. */
final class Store extends ScopedStore {
 private static function linkHash(string $k):string{return V::sha('esign-link-v1:'.$k);}
 private static function norm(string $s):string{$s=mb_strtolower(trim($s));if(class_exists(\Normalizer::class))$s=(string)\Normalizer::normalize($s,\Normalizer::FORM_KC);return (string)preg_replace('/\s+/u',' ',$s);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS esign_packets (tenant_id TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, body_hash TEXT, state TEXT NOT NULL CHECK(state IN ('draft','sent','completed','declined','cancelled')),
    expires_on TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS esign_signers (tenant_id TEXT NOT NULL, packet_id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, link_hash TEXT, state TEXT NOT NULL CHECK(state IN ('waiting','signed','declined')), PRIMARY KEY(tenant_id,packet_id,position));
   CREATE UNIQUE INDEX IF NOT EXISTS esign_signer_link ON esign_signers(link_hash) WHERE link_hash IS NOT NULL;
   CREATE TABLE IF NOT EXISTS esign_events (tenant_id TEXT NOT NULL, packet_id TEXT NOT NULL, seq INTEGER NOT NULL, event TEXT NOT NULL, detail_json TEXT NOT NULL, at TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(tenant_id,packet_id,seq));
   CREATE TRIGGER IF NOT EXISTS esign_body_frozen BEFORE UPDATE OF body,title,body_hash ON esign_packets WHEN OLD.state<>'draft' BEGIN SELECT RAISE(ABORT,'append_only'); END;");
  self::appendOnly($this->db,'esign_events');
 }
 private function event(string $id,string $event,array $detail,string $at):void{
  $last=$this->get('SELECT seq,hash FROM esign_events WHERE tenant_id=? AND packet_id=? ORDER BY seq DESC LIMIT 1',$this->tenant,$id);$seq=$last?(int)$last['seq']+1:1;$prev=$last?$last['hash']:'genesis';
  $json=V::json($detail);$hash=V::sha(implode('|',[$prev,$id,$seq,$event,$json,$at]));
  $this->run('INSERT INTO esign_events(tenant_id,packet_id,seq,event,detail_json,at,prev_hash,hash) VALUES(?,?,?,?,?,?,?,?)',$this->tenant,$id,$seq,$event,$json,$at,$prev,$hash);
 }
 private function row(string $id):array{$r=$this->get('SELECT * FROM esign_packets WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$r)V::bad('not_found','Document not found.');return $r;}
 public function draft(mixed $input,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$d=V::onlyKeys(V::plain($input,'invalid_document'),['title','body','signers','expiresOn'],'invalid_document');
  if(array_key_exists('expiresOn',$d)&&$d['expiresOn']!==''&&!V::isDate($d['expiresOn']))V::bad('invalid_document','The expiry date is invalid.');
  $sg=$d['signers']??null;if(!is_array($sg)||!array_is_list($sg)||!$sg||count($sg)>10)V::bad('invalid_document','Add 1–10 signers.');
  $signers=array_map(function($x){$s=V::onlyKeys(V::plain($x,'invalid_document'),['name','email'],'invalid_document');$email=mb_strtolower(V::text($s['email']??null,254,'invalid_document','Signer email'));if(!V::isEmail($email))V::bad('invalid_document','A signer email is invalid.');return ['name'=>V::text($s['name']??null,120,'invalid_document','Signer name'),'email'=>$email];},$sg);
  if(count(array_unique(array_column($signers,'email')))!==count($signers))V::bad('invalid_document','Each signer needs their own email.');
  $id=V::newId();
  return $this->tx(function()use($id,$d,$at,$who,$signers){
   $this->run("INSERT INTO esign_packets(tenant_id,id,title,body,state,expires_on,revision,created_at,created_by) VALUES(?,?,?,?,'draft',?,1,?,?)",$this->tenant,$id,V::text($d['title']??null,200,'invalid_document','Title'),V::text($d['body']??null,100000,'invalid_document','Document text'),V::truthy($d['expiresOn']??null)?$d['expiresOn']:null,$at,$who);
   foreach($signers as $i=>$s)$this->run("INSERT INTO esign_signers(tenant_id,packet_id,position,name,email,state) VALUES(?,?,?,?,?,'waiting')",$this->tenant,$id,$i+1,$s['name'],$s['email']);
   $this->event($id,'drafted',['by'=>$who],$at);return ['id'=>$id,'revision'=>1];
  });
 }
 /** Freeze the text and its hash, and create one private link per signer, returned once. */
 public function send(string $id,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$expected,$who,$at){
   $r=$this->row($id);if($r['state']!=='draft')V::bad('invalid_state','Only a draft can be sent.');if((int)$r['revision']!==$expected)V::bad('stale_revision','The document changed; reload.');
   if($r['expires_on']&&$r['expires_on']<substr($at,0,10))V::bad('invalid_document','The expiry date has passed.');
   $hash=V::sha($r['body']);$this->run("UPDATE esign_packets SET body_hash=?,state='sent',revision=revision+1 WHERE tenant_id=? AND id=?",$hash,$this->tenant,$id);
   $links=array_map(function($s)use($id){$k=rtrim(strtr(base64_encode(random_bytes(24)),'+/','-_'),'=');$this->run('UPDATE esign_signers SET link_hash=? WHERE tenant_id=? AND packet_id=? AND position=?',self::linkHash($k),$this->tenant,$id,(int)$s['position']);return ['name'=>$s['name'],'email'=>$s['email'],'link'=>$k];},
    $this->all('SELECT position,name,email FROM esign_signers WHERE tenant_id=? AND packet_id=? ORDER BY position',$this->tenant,$id));
   $this->event($id,'sent',['by'=>$who,'documentSha256'=>$hash,'signers'=>array_column($links,'email')],$at);return ['documentSha256'=>$hash,'links'=>$links];
  });
 }
 private function signer(string $link):array{if(preg_match('/^[A-Za-z0-9_-]{32}$/',$link)!==1)V::bad('not_found','Document not found.');$s=$this->get('SELECT * FROM esign_signers WHERE tenant_id=? AND link_hash=?',$this->tenant,self::linkHash($link));if(!$s)V::bad('not_found','Document not found.');return $s;}
 private function expired(array $r,string $at):bool{return (bool)$r['expires_on']&&$r['expires_on']<substr($at,0,10);}
 public function view(string $link,string $now):array{$s=$this->signer($link);$r=$this->row($s['packet_id']);$at=V::iso($now);
  return ['title'=>$r['title'],'body'=>$r['body'],'documentSha256'=>V::str($r['body_hash']),'state'=>$r['state'],'expired'=>$this->expired($r,$at),'you'=>['name'=>$s['name'],'state'=>$s['state']],'statement'=>'Signing here is a simple electronic signature: you type your name and confirm. It is not an advanced or qualified electronic signature.'];}
 /** Sign: the typed name must match the invited signer, consent must be explicit, and the hash the signer saw must match the frozen one. */
 public function sign(string $link,array $in,string $now):array{
  $at=V::iso($now);
  return $this->tx(function()use($link,$in,$at){
   $s=$this->signer($link);$r=$this->row($s['packet_id']);
   if($r['state']!=='sent')V::bad('invalid_state','This document is '.$r['state'].'.');if($this->expired($r,$at))V::bad('invalid_state','This document has expired.');
   if($s['state']==='signed')return ['state'=>'signed','changed'=>false];if($s['state']==='declined')V::bad('invalid_state','You declined this document.');
   if(($in['consent']??null)!==true)V::bad('invalid_signature','Confirm that you agree to sign electronically.');
   if(($in['documentSha256']??null)!==$r['body_hash'])V::bad('conflict','The document you saw is not the current version.');
   if(self::norm(V::text($in['typedName']??null,120,'invalid_signature','Your name'))!==self::norm($s['name']))V::bad('invalid_signature','Type your name exactly as invited: '.$s['name'].'.');
   $this->run("UPDATE esign_signers SET state='signed' WHERE tenant_id=? AND packet_id=? AND position=?",$this->tenant,$s['packet_id'],(int)$s['position']);
   $this->event($s['packet_id'],'signed',['signer'=>$s['email'],'typedName'=>trim($in['typedName']),'documentSha256'=>$r['body_hash'],'consent'=>true],$at);
   $left=(int)$this->get("SELECT count(*) n FROM esign_signers WHERE tenant_id=? AND packet_id=? AND state<>'signed'",$this->tenant,$s['packet_id'])['n'];
   if(!$left){$this->run("UPDATE esign_packets SET state='completed',revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$s['packet_id']);$this->event($s['packet_id'],'completed',['documentSha256'=>$r['body_hash']],$at);}
   return ['state'=>'signed','changed'=>true,'completed'=>!$left];
  });
 }
 public function decline(string $link,string $reason,string $now):array{$at=V::iso($now);$why=V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($link,$why,$at){$s=$this->signer($link);$r=$this->row($s['packet_id']);if($r['state']!=='sent')V::bad('invalid_state','This document is '.$r['state'].'.');
   $this->run("UPDATE esign_signers SET state='declined' WHERE tenant_id=? AND packet_id=? AND position=?",$this->tenant,$s['packet_id'],(int)$s['position']);$this->run("UPDATE esign_packets SET state='declined',revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$s['packet_id']);
   $this->event($s['packet_id'],'declined',['signer'=>$s['email'],'reason'=>$why],$at);return ['state'=>'declined'];});}
 public function cancel(string $id,string $reason,mixed $expected,string $by,string $now):array{$who=V::actor($by);$at=V::iso($now);$why=V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($id,$expected,$who,$at,$why){$r=$this->row($id);if((int)$r['revision']!==$expected)V::bad('stale_revision','The document changed; reload.');
   if(!in_array($r['state'],['draft','sent'],true))V::bad('invalid_state','A finished document cannot be cancelled.');$this->run("UPDATE esign_packets SET state='cancelled',revision=revision+1 WHERE tenant_id=? AND id=?",$this->tenant,$id);$this->run('UPDATE esign_signers SET link_hash=NULL WHERE tenant_id=? AND packet_id=?',$this->tenant,$id);
   $this->event($id,'cancelled',['by'=>$who,'reason'=>$why],$at);return ['state'=>'cancelled'];});}
 /** Evidence: the frozen hash, each signer's state and the full event chain, re-verified link by link. */
 public function evidence(string $id):array{$r=$this->row($id);$events=$this->all('SELECT * FROM esign_events WHERE tenant_id=? AND packet_id=? ORDER BY seq',$this->tenant,$id);$prev='genesis';$intact=true;
  foreach($events as $e){$h=V::sha(implode('|',[$prev,$id,(int)$e['seq'],$e['event'],$e['detail_json'],$e['at']]));if($e['prev_hash']!==$prev||$e['hash']!==$h)$intact=false;$prev=$e['hash'];}
  return ['id'=>$id,'title'=>$r['title'],'state'=>$r['state'],'documentSha256'=>$r['body_hash']?:null,'currentTextMatches'=>$r['body_hash']?V::sha($r['body'])===$r['body_hash']:null,
   'signers'=>array_map(fn($s)=>['name'=>$s['name'],'email'=>$s['email'],'state'=>$s['state']],$this->all('SELECT name,email,state FROM esign_signers WHERE tenant_id=? AND packet_id=? ORDER BY position',$this->tenant,$id)),
   'events'=>array_map(fn($e)=>['seq'=>(int)$e['seq'],'event'=>$e['event'],'detail'=>V::object($e['detail_json']),'at'=>$e['at'],'hash'=>$e['hash']],$events),'chainIntact'=>$intact,'signatureLevel'=>'simple electronic signature (not advanced or qualified)'];}
 public function list():array{return array_map(fn($r)=>['id'=>$r['id'],'title'=>$r['title'],'state'=>$r['state'],'signed'=>(int)$r['signed'],'signers'=>(int)$r['total'],'expiresOn'=>$r['expires_on']?:null,'revision'=>(int)$r['revision']],
  $this->all("SELECT p.*,(SELECT count(*) FROM esign_signers s WHERE s.tenant_id=p.tenant_id AND s.packet_id=p.id AND s.state='signed') signed,(SELECT count(*) FROM esign_signers s WHERE s.tenant_id=p.tenant_id AND s.packet_id=p.id) total FROM esign_packets p WHERE p.tenant_id=? ORDER BY created_at DESC LIMIT 500",$this->tenant));}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['list'=>fn($c,$p)=>['documents'=>$c['store']->list()],'evidence'=>fn($c,$p)=>$c['store']->evidence((string)($p['id']??''))],
 'commands'=>['draft'=>fn($c,$b)=>$c['store']->draft($b['document']??null,$c['actor'],$c['now']),
  'send'=>fn($c,$b)=>$c['store']->send(V::field($b,'id'),$b['revision']??null,$c['actor'],$c['now']),
  'cancel'=>fn($c,$b)=>$c['store']->cancel(V::field($b,'id'),V::field($b,'reason'),$b['revision']??null,$c['actor'],$c['now'])],
 'publicCommands'=>['view'=>fn($c,$b)=>$c['store']->view(V::field($b,'key'),$c['now']),
  'sign'=>fn($c,$b)=>$c['store']->sign(V::field($b,'key'),$b,$c['now']),
  'decline'=>fn($c,$b)=>$c['store']->decline(V::field($b,'key'),V::field($b,'reason'),$c['now'])]];
