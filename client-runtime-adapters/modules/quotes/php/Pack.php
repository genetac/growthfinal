<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Quotes;
use Alma\Growth\{Money,ScopedStore,V};

/** Quotes (PHP twin of ../store.ts and ../api.ts): drafts, numbered versions frozen when sent, a private link to accept or decline
 * that exact version, and expiry. Stored JSON (and so each version hash) is byte-identical to Node's: keys Node leaves undefined
 * are omitted here. Acceptance is a recorded response, not a qualified electronic signature. */
final class Store extends ScopedStore {
 /** Drops keys whose value is null, as JSON.stringify drops undefined properties. */
 private static function defined(array $a,array $keys):array{foreach($keys as $k)if(array_key_exists($k,$a)&&$a[$k]===null)unset($a[$k]);return $a;}
 private static function business(mixed $v):array{
  $s=V::onlyKeys(V::plain($v,'invalid_settings'),['name','address','taxId','email','prefix','validDays','terms'],'invalid_settings');
  $prefix=V::text($s['prefix']??null,12,'invalid_settings','Prefix');if(preg_match('/^[A-Z0-9-]{1,12}$/',$prefix)!==1)V::bad('invalid_settings','The prefix uses capital letters, digits and -.');
  $email=V::optionalText($s['email']??null,254,'invalid_settings');if($email&&!V::isEmail($email))V::bad('invalid_settings','The email is invalid.');
  return self::defined(['name'=>V::text($s['name']??null,200,'invalid_settings','Business name'),'address'=>V::text($s['address']??null,500,'invalid_settings','Address'),'taxId'=>V::optionalText($s['taxId']??null,40,'invalid_settings'),'email'=>$email,'prefix'=>$prefix,'validDays'=>V::whole($s['validDays']??null,1,365,'invalid_settings','Validity'),'terms'=>V::optionalText($s['terms']??null,4000,'invalid_settings')],['taxId','email','terms']);
 }
 private static function draft(mixed $v):array{
  $d=V::onlyKeys(V::plain($v,'invalid_quote'),['customer','currency','lines','validUntil','terms','notes','title'],'invalid_quote');
  $c=V::onlyKeys(V::plain($d['customer']??null,'invalid_quote'),['name','email','address'],'invalid_quote');$email=V::optionalText($c['email']??null,254,'invalid_quote');if($email&&!V::isEmail($email))V::bad('invalid_quote','The customer email is invalid.');
  if(array_key_exists('validUntil',$d)&&$d['validUntil']!==''&&!V::isDate($d['validUntil']))V::bad('invalid_quote','The validity date is invalid.');
  $customer=['name'=>V::text($c['name']??null,200,'invalid_quote','Customer name')];if($email)$customer['email']=$email;if(V::truthy($c['address']??null))$customer['address']=V::text($c['address'],500,'invalid_quote');
  return self::defined(['customer'=>$customer,'currency'=>Money::currency($d['currency']??null),'lines'=>Money::lines($d['lines']??null),'validUntil'=>V::truthy($d['validUntil']??null)?V::str($d['validUntil']):null,'terms'=>V::optionalText($d['terms']??null,4000,'invalid_quote'),'notes'=>V::optionalText($d['notes']??null,2000,'invalid_quote'),'title'=>V::optionalText($d['title']??null,200,'invalid_quote')],['validUntil','terms','notes','title']);
 }
 private static function addDays(string $date,int $n):string{return substr(V::isoMs(V::stamp($date.'T00:00:00Z')+$n*86400000),0,10);}
 private static function keyHash(string $k):string{return V::sha('quote-link-v1:'.$k);}
 private static function plainLines(array $ls):array{return array_map(fn($l)=>['description'=>$l['description'],'quantity'=>$l['quantity'],'unitMinor'=>$l['unitMinor'],'taxBasisPoints'=>$l['taxBasisPoints']],$ls);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS quote_settings (tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, business_json TEXT NOT NULL, updated_at TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS quotes (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, number TEXT, state TEXT NOT NULL CHECK(state IN ('draft','sent','accepted','declined','withdrawn')),
    currency TEXT NOT NULL, draft_json TEXT, current_version INTEGER NOT NULL DEFAULT 0, valid_until TEXT, link_hash TEXT, customer_email TEXT, total_minor INTEGER NOT NULL,
    revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));
   CREATE UNIQUE INDEX IF NOT EXISTS quotes_link ON quotes(link_hash) WHERE link_hash IS NOT NULL;
   CREATE TABLE IF NOT EXISTS quote_versions (
    tenant_id TEXT NOT NULL, quote_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot_json TEXT NOT NULL, snapshot_hash TEXT NOT NULL, sent_at TEXT NOT NULL, sent_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,quote_id,version));
   CREATE TABLE IF NOT EXISTS quote_responses (
    tenant_id TEXT NOT NULL, quote_id TEXT NOT NULL, version INTEGER NOT NULL, response TEXT NOT NULL CHECK(response IN ('accepted','declined')), snapshot_hash TEXT NOT NULL,
    at TEXT NOT NULL, by_actor TEXT NOT NULL, note TEXT, PRIMARY KEY(tenant_id,quote_id,version));
   CREATE TRIGGER IF NOT EXISTS quote_versions_no_update BEFORE UPDATE ON quote_versions BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_responses_no_update BEFORE UPDATE ON quote_responses BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_versions_keep_accepted BEFORE DELETE ON quote_versions WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.tenant_id=OLD.tenant_id AND q.id=OLD.quote_id AND q.state='accepted') BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS quote_responses_keep_accepted BEFORE DELETE ON quote_responses WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.tenant_id=OLD.tenant_id AND q.id=OLD.quote_id AND q.state='accepted') BEGIN SELECT RAISE(ABORT,'append_only'); END;");
 }
 public function saveSettings(mixed $input,mixed $expected,string $now):array{
  $b=self::business($input);$at=V::iso($now);
  return $this->tx(function()use($b,$expected,$at){$old=$this->get('SELECT revision FROM quote_settings WHERE tenant_id=?',$this->tenant);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','Settings changed; reload before saving.');
   if($old)$this->run('UPDATE quote_settings SET revision=revision+1,business_json=?,updated_at=? WHERE tenant_id=?',V::json($b),$at,$this->tenant);else $this->run('INSERT INTO quote_settings(tenant_id,revision,business_json,updated_at) VALUES(?,1,?,?)',$this->tenant,V::json($b),$at);return ['revision'=>$expected+1];});
 }
 public function settings():?array{$r=$this->get('SELECT revision,business_json FROM quote_settings WHERE tenant_id=?',$this->tenant);return $r?['revision'=>(int)$r['revision'],'business'=>json_decode($r['business_json'],true)]:null;}
 private function row(mixed $id):array{$r=$this->get('SELECT * FROM quotes WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Quote not found.');return $r;}
 private function rev(array $r,mixed $expected):void{if((int)$r['revision']!==$expected)V::bad('stale_revision','The quote changed; reload it.');}
 private function snapshot(array $r):array{return json_decode($this->get('SELECT snapshot_json FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',$this->tenant,$r['id'],(int)$r['current_version'])['snapshot_json'],true);}
 public function saveDraft(mixed $id,mixed $input,mixed $expected,string $by,string $now):array{
  $d=self::draft($input);$who=V::actor($by);$at=V::iso($now);$t=Money::totals($d['lines']);$email=isset($d['customer']['email'])?mb_strtolower($d['customer']['email']):null;
  return $this->tx(function()use($id,$d,$expected,$who,$at,$t,$email){
   if(!V::truthy($id)){$fresh=V::newId();$this->run("INSERT INTO quotes(tenant_id,id,state,currency,draft_json,customer_email,total_minor,revision,created_at,updated_at,updated_by) VALUES(?,?,'draft',?,?,?,?,1,?,?,?)",$this->tenant,$fresh,$d['currency'],V::json($d),$email,$t['totalMinor'],$at,$at,$who);return ['id'=>$fresh,'revision'=>1,'totalMinor'=>$t['totalMinor']];}
   $r=$this->row($id);if($r['state']!=='draft')V::bad('invalid_state','Revise a sent quote before editing it.');$this->rev($r,$expected);
   $this->run('UPDATE quotes SET currency=?,draft_json=?,customer_email=?,total_minor=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$d['currency'],V::json($d),$email,$t['totalMinor'],$at,$who,$this->tenant,$r['id']);
   return ['id'=>$id,'revision'=>$expected+1,'totalMinor'=>$t['totalMinor']];
  });
 }
 /** Freezes the next version and returns a new private link key once; any earlier link stops working. */
 public function send(string $id,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$expected,$who,$at){
   $s=$this->settings();if(!$s)V::bad('invalid_state','Configure the business details before sending quotes.');
   $r=$this->row($id);if($r['state']!=='draft')V::bad('invalid_state','Only a draft can be sent.');$this->rev($r,$expected);
   $d=json_decode($r['draft_json'],true);$today=substr($at,0,10);$b=$s['business'];$validUntil=$d['validUntil']??self::addDays($today,$b['validDays']);if($validUntil<$today)V::bad('invalid_quote','The validity date has passed.');
   $number=$r['number']?:$b['prefix'].'-'.substr($today,0,4).'-'.str_pad((string)$this->nextNumber('quote:'.$b['prefix'].':'.substr($today,0,4)),4,'0',STR_PAD_LEFT);
   $version=(int)$r['current_version']+1;
   $snapshot=array_merge(['kind'=>'quote','number'=>$number,'version'=>$version,'title'=>$d['title']??null,'issueDate'=>$today,'validUntil'=>$validUntil,'seller'=>self::defined(['legalName'=>$b['name'],'address'=>$b['address'],'taxId'=>$b['taxId']??null,'email'=>$b['email']??null],['taxId','email']),'customer'=>$d['customer'],'currency'=>$d['currency']],Money::totals($d['lines']),['terms'=>$d['terms']??$b['terms']??null,'notes'=>$d['notes']??null]);
   $json=V::json($snapshot);$link=rtrim(strtr(base64_encode(random_bytes(24)),'+/','-_'),'=');
   $this->run('INSERT INTO quote_versions(tenant_id,quote_id,version,snapshot_json,snapshot_hash,sent_at,sent_by) VALUES(?,?,?,?,?,?,?)',$this->tenant,$id,$version,$json,V::sha($json),$at,$who);
   $this->run("UPDATE quotes SET state='sent',number=?,current_version=?,valid_until=?,link_hash=?,draft_json=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$number,$version,$validUntil,self::keyHash($link),$at,$who,$this->tenant,$id);
   return ['id'=>$id,'number'=>$number,'version'=>$version,'validUntil'=>$validUntil,'link'=>$link,'revision'=>$expected+1];
  });
 }
 /** Reopen a sent quote as a draft of the next version; its customer link stops working. */
 public function revise(string $id,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$expected,$who,$at){
   $r=$this->row($id);if(!in_array($r['state'],['sent','declined'],true))V::bad('invalid_state','Only a sent or declined quote can be revised.');$this->rev($r,$expected);
   $snap=$this->snapshot($r);$next=self::defined(['customer'=>$snap['customer'],'currency'=>$snap['currency'],'lines'=>self::plainLines($snap['lines']),'terms'=>$snap['terms']??null,'notes'=>$snap['notes']??null,'title'=>$snap['title']??null],['terms','notes','title']);
   $this->run("UPDATE quotes SET state='draft',draft_json=?,link_hash=NULL,valid_until=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",V::json($next),$at,$who,$this->tenant,$id);
   return ['revision'=>$expected+1];
  });
 }
 public function withdraw(string $id,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$expected,$who,$at){$r=$this->row($id);if(!in_array($r['state'],['draft','sent'],true))V::bad('invalid_state','Only an open quote can be withdrawn.');$this->rev($r,$expected);
   $this->run("UPDATE quotes SET state='withdrawn',link_hash=NULL,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$id);return ['state'=>'withdrawn'];});
 }
 private function respond(array $r,int $version,string $response,string $by,string $at,?string $note=null):array{
  $id=$r['id'];$current=(int)$r['current_version'];
  $prior=$this->get('SELECT response FROM quote_responses WHERE tenant_id=? AND quote_id=? AND version=?',$this->tenant,$id,$version);
  if($prior){if($prior['response']===$response)return ['state'=>$r['state'],'changed'=>false];V::bad('conflict','This quote already has a different response.');}
  if($r['state']!=='sent')V::bad('invalid_state','This quote is not open for a response.');
  if($version!==$current)V::bad('stale_revision','A newer version of this quote exists; review it first.');
  if(V::str($r['valid_until'])<substr($at,0,10))V::bad('invalid_state','This quote has expired.');
  $v=$this->get('SELECT snapshot_hash FROM quote_versions WHERE tenant_id=? AND quote_id=? AND version=?',$this->tenant,$id,$version);
  $this->run('INSERT INTO quote_responses(tenant_id,quote_id,version,response,snapshot_hash,at,by_actor,note) VALUES(?,?,?,?,?,?,?,?)',$this->tenant,$id,$version,$response,$v['snapshot_hash'],$at,$by,$note);
  $this->run('UPDATE quotes SET state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$response,$at,$by,$this->tenant,$id);
  return ['state'=>$response,'changed'=>true,'snapshotHash'=>$v['snapshot_hash']];
 }
 private function byLink(string $link):array{if(preg_match('/^[A-Za-z0-9_-]{32}$/',$link)!==1)V::bad('not_found','Quote not found.');$r=$this->get('SELECT * FROM quotes WHERE tenant_id=? AND link_hash=?',$this->tenant,self::keyHash($link));if(!$r)V::bad('not_found','Quote not found.');return $r;}
 /** Customer view by private link: that quote's current version only. */
 public function view(string $link,string $now):array{$r=$this->byLink($link);$at=V::iso($now);return ['state'=>$r['state'],'expired'=>$r['state']==='sent'&&V::str($r['valid_until'])<substr($at,0,10),'document'=>$this->snapshot($r)];}
 public function customerRespond(string $link,mixed $version,string $response,string $now):array{
  $at=V::iso($now);V::whole($version,1,1000,'invalid_request','Version');V::oneOf($response,['accepted','declined']);
  return $this->tx(fn()=>$this->respond($this->byLink($link),$version,$response,'customer',$at));
 }
 /** A response received offline (phone, signed paper) recorded by staff with a note. */
 public function recordResponse(string $id,mixed $response,string $note,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$clean=V::text($note,1000,'invalid_request','A note');V::oneOf($response,['accepted','declined']);
  return $this->tx(function()use($id,$response,$who,$at,$clean){$r=$this->row($id);return $this->respond($r,(int)$r['current_version'],$response,$who,$at,$clean);});
 }
 public function list(?string $state=null,?string $now=null):array{
  if($state)V::oneOf($state,['draft','sent','accepted','declined','withdrawn']);
  $today=$now?substr(V::iso($now),0,10):null;$rows=$state?$this->all('SELECT * FROM quotes WHERE tenant_id=? AND state=? ORDER BY updated_at DESC LIMIT 500',$this->tenant,$state):$this->all('SELECT * FROM quotes WHERE tenant_id=? ORDER BY updated_at DESC LIMIT 500',$this->tenant);
  return array_map(function($r)use($today){$d=$r['draft_json']?json_decode($r['draft_json'],true):null;$snap=(int)$r['current_version']?$this->snapshot($r):null;
   return ['id'=>$r['id'],'number'=>$r['number']?:null,'state'=>$r['state'],'version'=>(int)$r['current_version'],'customer'=>($d??$snap)['customer']['name']??null,'currency'=>$r['currency'],'totalMinor'=>(int)$r['total_minor'],'validUntil'=>$r['valid_until']?:null,'expired'=>(bool)($today&&$r['state']==='sent'&&V::str($r['valid_until'])<$today),'revision'=>(int)$r['revision']];},$rows);
 }
 public function document(string $id):array{
  $r=$this->row($id);$versions=$this->all('SELECT version,snapshot_json,snapshot_hash,sent_at FROM quote_versions WHERE tenant_id=? AND quote_id=? ORDER BY version',$this->tenant,$id);$responses=$this->all('SELECT version,response,at,by_actor,note,snapshot_hash FROM quote_responses WHERE tenant_id=? AND quote_id=? ORDER BY version',$this->tenant,$id);
  $current=$versions?end($versions):null;$d=$r['draft_json']?json_decode($r['draft_json'],true):null;$s=$this->settings();
  $doc=$d&&$r['state']==='draft'?array_merge(['kind'=>'draft'],$d,Money::totals($d['lines']),['seller'=>$s?['legalName'=>$s['business']['name'],'address'=>$s['business']['address']]:null]):($current?json_decode($current['snapshot_json'],true):null);
  return ['id'=>$id,'state'=>$r['state'],'number'=>$r['number']?:null,'revision'=>(int)$r['revision'],'document'=>$doc,
   'versions'=>array_map(fn($v)=>['version'=>(int)$v['version'],'sentAt'=>$v['sent_at'],'hash'=>$v['snapshot_hash']],$versions),'responses'=>array_map(fn($x)=>['version'=>(int)$x['version'],'response'=>$x['response'],'at'=>$x['at'],'by'=>$x['by_actor'],'note'=>$x['note']?:null,'hash'=>$x['snapshot_hash']],$responses)];
 }
 /** Lines of an accepted quote, for an explicitly selected invoice step. */
 public function accepted(string $id):array{$d=$this->document($id);if($d['state']!=='accepted')V::bad('invalid_state','The quote is not accepted.');return ['number'=>$d['number'],'currency'=>$d['document']['currency'],'customer'=>$d['document']['customer'],'lines'=>self::plainLines($d['document']['lines'])];}
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));return array_map(fn($r)=>$this->document($r['id']),$this->all('SELECT id FROM quotes WHERE tenant_id=? AND customer_email=? ORDER BY created_at',$this->tenant,$e));}
 /** Erasure deletes every quote that was not accepted; accepted quotes are kept as agreement evidence and reported. */
 public function eraseCustomer(string $email,string $now):array{
  V::iso($now);$e=mb_strtolower(V::text($email,254));
  return $this->tx(function()use($e){
   $ids=array_column($this->all("SELECT id FROM quotes WHERE tenant_id=? AND customer_email=? AND state<>'accepted'",$this->tenant,$e),'id');
   foreach($ids as $id){$this->run('DELETE FROM quote_responses WHERE tenant_id=? AND quote_id=?',$this->tenant,$id);$this->run('DELETE FROM quote_versions WHERE tenant_id=? AND quote_id=?',$this->tenant,$id);$this->run('DELETE FROM quotes WHERE tenant_id=? AND id=?',$this->tenant,$id);}
   $kept=(int)$this->get("SELECT count(*) n FROM quotes WHERE tenant_id=? AND customer_email=? AND state='accepted'",$this->tenant,$e)['n'];
   return ['deleted'=>count($ids),'retainedAccepted'=>$kept,'retentionReason'=>$kept?'Accepted quotes are kept as evidence of the agreed scope and price.':null];
  });
 }
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'list'=>fn($c,$p)=>['quotes'=>$c['store']->list(($p['state']??'')?:null,$c['now'])],'document'=>fn($c,$p)=>$c['store']->document((string)($p['id']??'')),
  'accepted'=>fn($c,$p)=>$c['store']->accepted((string)($p['id']??'')),'export'=>fn($c,$p)=>['quotes'=>$c['store']->exportFor((string)($p['email']??''))],
 ],
 'commands'=>[
  'save-settings'=>fn($c,$b)=>$c['store']->saveSettings($b['business']??null,$b['revision']??null,$c['now']),
  'save-draft'=>fn($c,$b)=>$c['store']->saveDraft(V::truthy($b['id']??null)?$b['id']:null,$b['quote']??null,$b['revision']??0,$c['actor'],$c['now']),
  'send'=>function($c,$b){$r=$c['store']->send(V::field($b,'id'),$b['revision']??null,$c['actor'],$c['now']);return $r+['customerPath'=>'/growth-document.html?module=quotes#key='.$r['link']];},
  'revise'=>fn($c,$b)=>$c['store']->revise(V::field($b,'id'),$b['revision']??null,$c['actor'],$c['now']),
  'withdraw'=>fn($c,$b)=>$c['store']->withdraw(V::field($b,'id'),$b['revision']??null,$c['actor'],$c['now']),
  'record-response'=>fn($c,$b)=>$c['store']->recordResponse(V::field($b,'id'),$b['response']??null,V::field($b,'note'),$c['actor'],$c['now']),
  'erase-customer'=>fn($c,$b)=>$c['store']->eraseCustomer(V::field($b,'email'),$c['now']),
 ],
 'publicCommands'=>[
  'view'=>fn($c,$b)=>$c['store']->view(V::field($b,'key'),$c['now']),
  'accept'=>fn($c,$b)=>$c['store']->customerRespond(V::field($b,'key'),$b['version']??null,'accepted',$c['now']),
  'decline'=>fn($c,$b)=>$c['store']->customerRespond(V::field($b,'key'),$b['version']??null,'declined',$c['now']),
 ]];
