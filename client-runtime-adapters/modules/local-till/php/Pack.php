<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\LocalTill;
use Alma\Growth\{Money,ScopedStore,V};

/** Local till (PHP twin of ../store.ts and ../api.ts): cash sessions, gap-free receipts, voids, refunds, cash-up variance and a
 * day report. NOT a certified fiscal device; where the law requires one, that device remains the legal record. */
final class Store extends ScopedStore {
 private const METHODS=['cash','card-terminal','other'];
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS till_sessions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, register TEXT NOT NULL, currency TEXT NOT NULL, float_minor INTEGER NOT NULL, opened_at TEXT NOT NULL, opened_by TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('open','closed')), counted_minor INTEGER, expected_minor INTEGER, closed_at TEXT, closed_by TEXT, close_note TEXT, PRIMARY KEY(tenant_id,id));
   CREATE UNIQUE INDEX IF NOT EXISTS till_one_open ON till_sessions(tenant_id,register) WHERE state='open';
   CREATE TABLE IF NOT EXISTS till_receipts (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number INTEGER NOT NULL, session_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('sale','refund','void')), refers_to TEXT,
    method TEXT NOT NULL, lines_json TEXT NOT NULL, total_minor INTEGER NOT NULL, tendered_minor INTEGER, change_minor INTEGER, reason TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));");
  self::appendOnly($this->db,'till_receipts');
 }
 public function open(string $register,string $cur,mixed $floatMinor,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$reg=V::text($register,40,'invalid_request','Register');$c=Money::currency($cur);$fl=Money::minor($floatMinor,'Float');
  return $this->tx(function()use($reg,$c,$fl,$at,$who){if($this->get("SELECT 1 FROM till_sessions WHERE tenant_id=? AND register=? AND state='open'",$this->tenant,$reg))V::bad('conflict','This register already has an open session.');
   $id=V::newId();$this->run("INSERT INTO till_sessions(tenant_id,id,register,currency,float_minor,opened_at,opened_by,state) VALUES(?,?,?,?,?,?,?,'open')",$this->tenant,$id,$reg,$c,$fl,$at,$who);return ['sessionId'=>$id];});
 }
 private function session(mixed $id,bool $open=true):array{$r=$this->get('SELECT * FROM till_sessions WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Session not found.');if($open&&$r['state']!=='open')V::bad('invalid_state','The session is closed.');return $r;}
 private function receipt(string $sessionId,string $kind,string $method,array $items,int $total,string $who,string $at,array $extra=[]):array{
  $id=V::newId();$number=$this->nextNumber('till:receipt');
  $this->run('INSERT INTO till_receipts(tenant_id,id,number,session_id,kind,refers_to,method,lines_json,total_minor,tendered_minor,change_minor,reason,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$number,$sessionId,$kind,$extra['refersTo']??null,$method,V::json($items),$total,$extra['tendered']??null,$extra['change']??null,$extra['reason']??null,$at,$who);
  return ['id'=>$id,'number'=>$number];
 }
 /** Ring up a sale. Cash sales need the amount tendered; change is computed, never typed. */
 public function sale(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$items=Money::lines($in['lines']??null,100);$method=V::oneOf($in['method']??null,self::METHODS,'invalid_sale','Method');$t=Money::inclusiveTotals($items);
  return $this->command('till:sale',$in['requestKey']??null,$in,$now,function()use($in,$method,$t,$who,$at){
   $this->session($in['sessionId']??null);$tendered=null;$change=null;
   if($method==='cash'){$tendered=Money::minor($in['tenderedMinor']??null,'Tendered');if($tendered<$t['totalMinor'])V::bad('invalid_sale','The cash tendered is less than the total.');$change=$tendered-$t['totalMinor'];}
   $r=$this->receipt(V::str($in['sessionId']),'sale',$method,$t['lines'],$t['totalMinor'],$who,$at,['tendered'=>$tendered,'change'=>$change]);return ['receiptId'=>$r['id'],'number'=>$r['number'],'totalMinor'=>$t['totalMinor'],'changeMinor'=>$change??0];
  });
 }
 private function refunded(string $saleId):array{$o=[];foreach($this->all("SELECT lines_json FROM till_receipts WHERE tenant_id=? AND refers_to=? AND kind='refund'",$this->tenant,$saleId) as $r)array_push($o,...json_decode($r['lines_json'],true));return $o;}
 /** Void the latest sale of an open session (a mistake caught at the counter). Older sales are refunded instead. */
 public function void(string $saleId,string $reason,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$why=V::text($reason,300,'invalid_request','A reason');
  return $this->tx(function()use($saleId,$who,$at,$why){
   $s=$this->get("SELECT * FROM till_receipts WHERE tenant_id=? AND id=? AND kind='sale'",$this->tenant,$saleId);if(!$s)V::bad('not_found','Sale not found.');$this->session($s['session_id']);
   $last=$this->get('SELECT id FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number DESC LIMIT 1',$this->tenant,$s['session_id']);if($last['id']!==$saleId)V::bad('invalid_state','Only the latest receipt can be voided; refund older sales.');
   $r=$this->receipt($s['session_id'],'void',$s['method'],json_decode($s['lines_json'],true),-(int)$s['total_minor'],$who,$at,['refersTo'=>$saleId,'reason'=>$why]);return ['receiptId'=>$r['id'],'number'=>$r['number']];
  });
 }
 /** Refund some or all lines of an earlier sale, never more than was sold, through an open session. */
 public function refund(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$method=V::oneOf($in['method']??null,self::METHODS,'invalid_refund','Method');$why=V::text($in['reason']??null,300,'invalid_refund','A reason');
  return $this->command('till:refund',$in['requestKey']??null,$in,$now,function()use($in,$method,$why,$who,$at){
   $this->session($in['sessionId']??null);$saleId=V::str($in['saleId']??null);
   $s=$this->get("SELECT * FROM till_receipts WHERE tenant_id=? AND id=? AND kind='sale'",$this->tenant,$saleId);if(!$s)V::bad('not_found','Sale not found.');
   if($this->get("SELECT 1 FROM till_receipts WHERE tenant_id=? AND refers_to=? AND kind='void'",$this->tenant,$saleId))V::bad('invalid_state','That sale was voided.');
   $sold=json_decode($s['lines_json'],true);$done=$this->refunded($saleId);$ls=$in['lines']??null;
   if(!is_array($ls)||!array_is_list($ls)||!$ls)V::bad('invalid_refund','Choose lines to refund.');
   $out=array_map(function($l)use($sold,$done){$d=is_array($l)?($l['description']??null):null;$line=null;foreach($sold as $x)if($x['description']===$d){$line=$x;break;}if(!$line)V::bad('invalid_refund','That line is not on the sale.');
    $q=V::whole($l['quantity']??null,1,1e6,'invalid_refund','Quantity');$already=0;foreach($done as $x)if($x['description']===$d)$already+=$x['quantity'];if($already+$q>$line['quantity'])V::bad('invalid_refund','You cannot refund more than was sold.');
    return ['description'=>$line['description'],'quantity'=>$q,'unitMinor'=>$line['unitMinor'],'taxBasisPoints'=>$line['taxBasisPoints']];},$ls);
   $t=Money::inclusiveTotals($out);$r=$this->receipt(V::str($in['sessionId']),'refund',$method,$t['lines'],-$t['totalMinor'],$who,$at,['refersTo'=>$saleId,'reason'=>$why]);return ['receiptId'=>$r['id'],'number'=>$r['number'],'totalMinor'=>-$t['totalMinor']];
  });
 }
 private function expectedCash(string $sessionId):int{$s=$this->session($sessionId,false);return (int)$s['float_minor']+(int)$this->get("SELECT coalesce(sum(total_minor),0) n FROM till_receipts WHERE tenant_id=? AND session_id=? AND method='cash'",$this->tenant,$sessionId)['n'];}
 /** Cash-up: the counted drawer against the float plus cash takings; the variance is recorded, never adjusted away. */
 public function close(string $sessionId,mixed $countedMinor,mixed $note,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$counted=Money::minor($countedMinor,'Counted cash');
  return $this->tx(function()use($sessionId,$counted,$note,$at,$who){$this->session($sessionId);$expected=$this->expectedCash($sessionId);$variance=$counted-$expected;if($variance!==0&&!V::truthy($note))V::bad('invalid_request','Explain the cash difference of '.$variance.' before closing.');
   $this->run("UPDATE till_sessions SET state='closed',counted_minor=?,expected_minor=?,closed_at=?,closed_by=?,close_note=? WHERE tenant_id=? AND id=?",$counted,$expected,$at,$who,V::optionalText($note,300),$this->tenant,$sessionId);return ['expectedMinor'=>$expected,'countedMinor'=>$counted,'varianceMinor'=>$variance];});
 }
 /** Day/session report: totals by kind and method, tax, receipt number range and cash variance. */
 public function report(string $sessionId):array{
  $s=$this->session($sessionId,false);$rows=$this->all('SELECT * FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number',$this->tenant,$sessionId);$by=[];$tax=0;$net=0;
  foreach($rows as $r){$by[$r['kind']][$r['method']]=($by[$r['kind']][$r['method']]??0)+(int)$r['total_minor'];$lt=0;foreach(json_decode($r['lines_json'],true) as $l)$lt+=$l['taxMinor'];$tax+=$lt*((int)$r['total_minor']<0?-1:1);$net+=(int)$r['total_minor'];}
  $last=$rows?end($rows):null;
  return ['register'=>$s['register'],'currency'=>$s['currency'],'state'=>$s['state'],'openedAt'=>$s['opened_at'],'closedAt'=>$s['closed_at']?:null,'receipts'=>count($rows),'firstNumber'=>$rows?(int)$rows[0]['number']:null,'lastNumber'=>$last?(int)$last['number']:null,
   'totals'=>$by?:new \stdClass,'taxMinor'=>$tax,'netTakingsMinor'=>$net,'expectedCashMinor'=>$this->expectedCash($sessionId),'countedMinor'=>$s['counted_minor']===null?null:(int)$s['counted_minor'],'varianceMinor'=>$s['counted_minor']===null?null:(int)$s['counted_minor']-(int)$s['expected_minor'],'note'=>$s['close_note']?:null,
   'fiscalNotice'=>'Not a certified fiscal register. Where a registered fiscal device is required, it remains the legal record.'];
 }
 public function sessions():array{return array_map(fn($r)=>['id'=>$r['id'],'register'=>$r['register'],'state'=>$r['state'],'openedAt'=>$r['opened_at'],'openedBy'=>$r['opened_by'],'closedAt'=>$r['closed_at']?:null],$this->all('SELECT * FROM till_sessions WHERE tenant_id=? ORDER BY opened_at DESC LIMIT 200',$this->tenant));}
 public function receipts(string $sessionId):array{$this->session($sessionId,false);return array_map(fn($r)=>['id'=>$r['id'],'number'=>(int)$r['number'],'kind'=>$r['kind'],'method'=>$r['method'],'totalMinor'=>(int)$r['total_minor'],'refersTo'=>$r['refers_to']?:null,'reason'=>$r['reason']?:null,'at'=>$r['at'],'by'=>$r['by_actor'],'lines'=>json_decode($r['lines_json'],true)],$this->all('SELECT * FROM till_receipts WHERE tenant_id=? AND session_id=? ORDER BY number DESC',$this->tenant,$sessionId));}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['sessions'=>fn($c,$p)=>['sessions'=>$c['store']->sessions()],'receipts'=>fn($c,$p)=>['receipts'=>$c['store']->receipts((string)($p['sessionId']??''))],'report'=>fn($c,$p)=>$c['store']->report((string)($p['sessionId']??''))],
 'commands'=>[
  'open'=>fn($c,$b)=>$c['store']->open(V::field($b,'register'),V::field($b,'currency'),$b['floatMinor']??null,$c['actor'],$c['now']),
  'sale'=>fn($c,$b)=>$c['store']->sale($b,$c['actor'],$c['now']),
  'void'=>fn($c,$b)=>$c['store']->void(V::field($b,'id'),V::field($b,'reason'),$c['actor'],$c['now']),
  'refund'=>fn($c,$b)=>$c['store']->refund($b,$c['actor'],$c['now']),
  'close'=>fn($c,$b)=>$c['store']->close(V::field($b,'sessionId'),$b['countedMinor']??null,$b['note']??null,$c['actor'],$c['now']),
 ]];
