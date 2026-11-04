<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Accounting;
use Alma\Growth\{ModuleError,Money,ScopedStore,V};

/** Accounting (PHP twin of ../store.ts and ../api.ts): approved chart, balanced double entry, reversals instead of edits, period
 * locks, trial balance and ledgers, and an optional import from the invoicing pack's versioned view. */
final class Store extends ScopedStore {
 private const TYPES=['asset','liability','equity','income','expense'];
 private static function entry(mixed $v):array{
  $e=V::onlyKeys(V::plain($v,'invalid_entry'),['date','currency','memo','sourceRef','lines'],'invalid_entry');
  if(!V::isDate($e['date']??null))V::bad('invalid_entry','The entry date is invalid.');
  $ls=$e['lines']??null;if(!is_array($ls)||!array_is_list($ls)||count($ls)<2||count($ls)>200)V::bad('invalid_entry','An entry needs 2–200 lines.');
  $lines=array_map(function($x){$l=V::onlyKeys(V::plain($x,'invalid_entry'),['account','debitMinor','creditMinor','memo'],'invalid_entry');$d=Money::minor($l['debitMinor']??0,'Debit');$c=Money::minor($l['creditMinor']??0,'Credit');
   if(($d>0)===($c>0))V::bad('invalid_entry','Each line is either a debit or a credit.');return ['account'=>V::text($l['account']??null,20,'invalid_entry','Account'),'debitMinor'=>$d,'creditMinor'=>$c,'memo'=>V::optionalText($l['memo']??null,200,'invalid_entry')];},$ls);
  $dr=array_sum(array_column($lines,'debitMinor'));$cr=array_sum(array_column($lines,'creditMinor'));if($dr!==$cr)V::bad('unbalanced','Debits ('.$dr.') and credits ('.$cr.') must be equal.');
  return ['date'=>$e['date'],'currency'=>Money::currency($e['currency']??null),'memo'=>V::text($e['memo']??null,300,'invalid_entry','Memo'),'sourceRef'=>V::optionalText($e['sourceRef']??null,120,'invalid_entry'),'lines'=>$lines];
 }
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS ledger_accounts (tenant_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, active INTEGER NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,code));
   CREATE TABLE IF NOT EXISTS ledger_entries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, number INTEGER NOT NULL, on_date TEXT NOT NULL, currency TEXT NOT NULL, memo TEXT NOT NULL, source_ref TEXT, reverses TEXT, posted_at TEXT NOT NULL, posted_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number), UNIQUE(tenant_id,source_ref), UNIQUE(tenant_id,reverses));
   CREATE TABLE IF NOT EXISTS ledger_lines (tenant_id TEXT NOT NULL, entry_id TEXT NOT NULL, line INTEGER NOT NULL, account TEXT NOT NULL, debit_minor INTEGER NOT NULL CHECK(debit_minor>=0), credit_minor INTEGER NOT NULL CHECK(credit_minor>=0), memo TEXT, PRIMARY KEY(tenant_id,entry_id,line));
   CREATE INDEX IF NOT EXISTS ledger_lines_account ON ledger_lines(tenant_id,account);
   CREATE TABLE IF NOT EXISTS ledger_locks (tenant_id TEXT NOT NULL, period TEXT NOT NULL, locked_at TEXT NOT NULL, locked_by TEXT NOT NULL, PRIMARY KEY(tenant_id,period));
   CREATE TABLE IF NOT EXISTS ledger_mapping (tenant_id TEXT PRIMARY KEY, mapping_json TEXT NOT NULL);");
  foreach(['ledger_entries','ledger_lines','ledger_locks'] as $t)self::appendOnly($this->db,$t);
 }
 public function saveAccount(string $code,mixed $input,mixed $expected):array{
  if(preg_match('/^[0-9A-Za-z.-]{1,20}$/',$code)!==1)V::bad('invalid_account','Use a short account code.');$in=is_array($input)?$input:[];$name=V::text($in['name']??null,120,'invalid_account','Name');$type=V::oneOf($in['type']??null,self::TYPES,'invalid_account','Type');if(!is_bool($in['active']??null))V::bad('invalid_account','Active must be true or false.');$active=$in['active'];
  return $this->tx(function()use($code,$name,$type,$active,$expected){$old=$this->get('SELECT revision,type FROM ledger_accounts WHERE tenant_id=? AND code=?',$this->tenant,$code);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The account changed; reload.');
   if($old&&$old['type']!==$type&&$this->get('SELECT 1 FROM ledger_lines WHERE tenant_id=? AND account=? LIMIT 1',$this->tenant,$code))V::bad('invalid_state','An account with postings cannot change type; create a new account.');
   if($old)$this->run('UPDATE ledger_accounts SET name=?,type=?,active=?,revision=revision+1 WHERE tenant_id=? AND code=?',$name,$type,$active?1:0,$this->tenant,$code);else $this->run('INSERT INTO ledger_accounts(tenant_id,code,name,type,active,revision) VALUES(?,?,?,?,?,1)',$this->tenant,$code,$name,$type,$active?1:0);return ['code'=>$code,'revision'=>$expected+1];});
 }
 public function accounts():array{return array_map(fn($r)=>['code'=>$r['code'],'name'=>$r['name'],'type'=>$r['type'],'active'=>(bool)(int)$r['active'],'revision'=>(int)$r['revision']],$this->all('SELECT code,name,type,active,revision FROM ledger_accounts WHERE tenant_id=? ORDER BY code',$this->tenant));}
 private function locked(string $date):bool{return (bool)$this->get('SELECT 1 FROM ledger_locks WHERE tenant_id=? AND period=?',$this->tenant,substr($date,0,7));}
 private function insert(array $e,string $who,string $at,?string $reverses=null):array{
  if($this->locked($e['date']))V::bad('invalid_state','The period '.substr($e['date'],0,7).' is locked; post in an open period.');
  foreach($e['lines'] as $l){$a=$this->get('SELECT active FROM ledger_accounts WHERE tenant_id=? AND code=?',$this->tenant,$l['account']);if(!$a)V::bad('invalid_entry','Unknown account '.$l['account'].'.');if(!(int)$a['active'])V::bad('invalid_entry','Account '.$l['account'].' is inactive.');}
  $id=V::newId();$number=$this->nextNumber('ledger:entry');
  $this->run('INSERT INTO ledger_entries(tenant_id,id,number,on_date,currency,memo,source_ref,reverses,posted_at,posted_by) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$number,$e['date'],$e['currency'],$e['memo'],$e['sourceRef']??null,$reverses,$at,$who);
  foreach($e['lines'] as $i=>$l)$this->run('INSERT INTO ledger_lines(tenant_id,entry_id,line,account,debit_minor,credit_minor,memo) VALUES(?,?,?,?,?,?,?)',$this->tenant,$id,$i+1,$l['account'],$l['debitMinor'],$l['creditMinor'],$l['memo']??null);
  return ['id'=>$id,'number'=>$number];
 }
 /** Post a balanced entry. A source reference posts at most once; the same reference with different lines is a conflict. */
 public function post(mixed $input,string $by,string $now):array{
  $e=self::entry($input);$who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($e,$who,$at){
   if($e['sourceRef']){$prior=$this->get('SELECT id,number FROM ledger_entries WHERE tenant_id=? AND source_ref=?',$this->tenant,$e['sourceRef']);
    if($prior){$fresh=array_map(fn($l,$i)=>['line'=>$i+1,'account'=>$l['account'],'debitMinor'=>$l['debitMinor'],'creditMinor'=>$l['creditMinor']],$e['lines'],array_keys($e['lines']));
     if(V::json($this->entryLines($prior['id']))!==V::json($fresh))V::bad('request_conflict','This source was already posted with different amounts.');return ['id'=>$prior['id'],'number'=>(int)$prior['number'],'replayed'=>true];}}
   return $this->insert($e,$who,$at);
  });
 }
 private function entryLines(string $id):array{return array_map(fn($l)=>['line'=>(int)$l['line'],'account'=>$l['account'],'debitMinor'=>(int)$l['debit_minor'],'creditMinor'=>(int)$l['credit_minor']],$this->all('SELECT line,account,debit_minor,credit_minor FROM ledger_lines WHERE tenant_id=? AND entry_id=? ORDER BY line',$this->tenant,$id));}
 /** A correction reverses the original entry in full on a date in an open period; the original stays. */
 public function reverse(string $entryId,string $date,string $reason,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$why=V::text($reason,300,'invalid_request','A reason');if(!V::isDate($date))V::bad('invalid_request','The date is invalid.');
  return $this->tx(function()use($entryId,$date,$why,$who,$at){$o=$this->get('SELECT * FROM ledger_entries WHERE tenant_id=? AND id=?',$this->tenant,$entryId);if(!$o)V::bad('not_found','Entry not found.');if($o['reverses'])V::bad('invalid_state','A reversal cannot itself be reversed; post a new entry.');
   if($this->get('SELECT 1 FROM ledger_entries WHERE tenant_id=? AND reverses=?',$this->tenant,$entryId))V::bad('conflict','This entry was already reversed.');
   $lines=array_map(fn($l)=>['account'=>$l['account'],'debitMinor'=>$l['creditMinor'],'creditMinor'=>$l['debitMinor']],$this->entryLines($entryId));
   return $this->insert(['date'=>$date,'currency'=>$o['currency'],'memo'=>'Reversal of #'.$o['number'].': '.$why,'lines'=>$lines],$who,$at,$entryId);});
 }
 public function lock(string $period,string $by,string $now):array{
  if(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/',$period)!==1)V::bad('invalid_request','Use a YYYY-MM period.');$who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($period,$at,$who){if($this->get('SELECT 1 FROM ledger_locks WHERE tenant_id=? AND period=?',$this->tenant,$period))return ['locked'=>$period,'changed'=>false];$this->run('INSERT INTO ledger_locks(tenant_id,period,locked_at,locked_by) VALUES(?,?,?,?)',$this->tenant,$period,$at,$who);return ['locked'=>$period,'changed'=>true];});
 }
 public function locks():array{return array_map(fn($r)=>['period'=>$r['period'],'lockedAt'=>$r['locked_at'],'by'=>$r['locked_by']],$this->all('SELECT period,locked_at,locked_by FROM ledger_locks WHERE tenant_id=? ORDER BY period',$this->tenant));}
 /** Balances per account and currency up to a date; debits and credits always total equal. */
 public function trialBalance(string $asOf):array{
  if(!V::isDate($asOf))V::bad('invalid_request','Choose a date.');
  $rows=array_map(fn($r)=>['account'=>$r['code'],'name'=>$r['name'],'type'=>$r['type'],'currency'=>$r['currency'],'debitMinor'=>(int)$r['dr'],'creditMinor'=>(int)$r['cr'],'balanceMinor'=>(int)$r['dr']-(int)$r['cr']],
   $this->all('SELECT a.code,a.name,a.type,e.currency,sum(l.debit_minor) dr,sum(l.credit_minor) cr FROM ledger_lines l JOIN ledger_entries e ON e.tenant_id=l.tenant_id AND e.id=l.entry_id JOIN ledger_accounts a ON a.tenant_id=l.tenant_id AND a.code=l.account WHERE l.tenant_id=? AND e.on_date<=? GROUP BY a.code,e.currency ORDER BY a.code,e.currency',$this->tenant,$asOf));
  $totals=[];foreach($rows as $r){$totals[$r['currency']]??=['debitMinor'=>0,'creditMinor'=>0];$totals[$r['currency']]['debitMinor']+=$r['debitMinor'];$totals[$r['currency']]['creditMinor']+=$r['creditMinor'];}
  $balanced=true;foreach($totals as $t)if($t['debitMinor']!==$t['creditMinor'])$balanced=false;
  return ['accounts'=>$rows,'totals'=>$totals?:new \stdClass,'balanced'=>$balanced];
 }
 public function ledger(string $account,string $from,string $to):array{
  if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');
  return array_map(fn($r)=>['number'=>(int)$r['number'],'date'=>$r['on_date'],'memo'=>$r['memo'],'currency'=>$r['currency'],'source'=>$r['source_ref']?:null,'debitMinor'=>(int)$r['debit_minor'],'creditMinor'=>(int)$r['credit_minor']],
   $this->all('SELECT e.number,e.on_date,e.memo,e.currency,e.source_ref,l.debit_minor,l.credit_minor FROM ledger_lines l JOIN ledger_entries e ON e.tenant_id=l.tenant_id AND e.id=l.entry_id WHERE l.tenant_id=? AND l.account=? AND e.on_date>=? AND e.on_date<=? ORDER BY e.on_date,e.number,l.line',$this->tenant,V::text($account,20),$from,$to));
 }
 public function journal(string $from,string $to):array{
  if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');
  return array_map(fn($e)=>['id'=>$e['id'],'number'=>(int)$e['number'],'date'=>$e['on_date'],'currency'=>$e['currency'],'memo'=>$e['memo'],'source'=>$e['source_ref']?:null,'reverses'=>$e['reverses']?:null,'lines'=>$this->entryLines($e['id'])],$this->all('SELECT * FROM ledger_entries WHERE tenant_id=? AND on_date>=? AND on_date<=? ORDER BY number',$this->tenant,$from,$to));
 }
 public function saveMapping(mixed $input):array{
  $m=V::onlyKeys(V::plain($input,'invalid_mapping'),['receivable','income','tax','cash'],'invalid_mapping');$cash=V::plain($m['cash']??null,'invalid_mapping');
  $c=[];foreach($cash as $k=>$v)$c[V::oneOf((string)$k,['bank','cash','card','gateway','other'],'invalid_mapping','Method')]=V::text($v,20,'invalid_mapping');
  $mapping=['receivable'=>V::text($m['receivable']??null,20,'invalid_mapping'),'income'=>V::text($m['income']??null,20,'invalid_mapping'),'tax'=>V::text($m['tax']??null,20,'invalid_mapping'),'cash'=>$c?:new \stdClass];
  foreach([$mapping['receivable'],$mapping['income'],$mapping['tax'],...array_values($c)] as $code)if(!$this->get('SELECT 1 FROM ledger_accounts WHERE tenant_id=? AND code=?',$this->tenant,$code))V::bad('invalid_mapping','Unknown account '.$code.'.');
  $this->run('INSERT INTO ledger_mapping(tenant_id,mapping_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET mapping_json=excluded.mapping_json',$this->tenant,V::json($mapping));return ['mapping'=>$mapping];
 }
 /** Post issued invoices, credit notes and payments from the invoicing view, each once by its source reference. */
 public function importInvoicing(string $from,string $to,string $by,string $now):array{
  if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a date range.');
  if(!$this->get("SELECT 1 FROM sqlite_master WHERE type='view' AND name='growth_invoicing_journal_v1'"))V::bad('unavailable','The invoicing module is not installed.');
  $mr=$this->get('SELECT mapping_json FROM ledger_mapping WHERE tenant_id=?',$this->tenant);if(!$mr)V::bad('invalid_state','Save the account mapping first.');$m=json_decode($mr['mapping_json'],true);
  $posted=0;$skipped=0;$locked=[];
  foreach($this->all('SELECT * FROM growth_invoicing_journal_v1 WHERE tenant_id=? AND on_date>=? AND on_date<=? ORDER BY on_date,source_ref',$this->tenant,$from,$to) as $r){
   $abs=abs((int)$r['total_minor']);$net=abs((int)($r['net_minor']??0));$tax=abs((int)($r['tax_minor']??0));$credit=$r['kind']==='credit';
   if($r['kind']==='payment'){$cash=$m['cash'][V::str($r['method'])]??null;if(!$cash){$skipped++;continue;}$lines=[['account'=>$cash,'debitMinor'=>$abs,'creditMinor'=>0],['account'=>$m['receivable'],'debitMinor'=>0,'creditMinor'=>$abs]];}
   else{$lines=[['account'=>$m['receivable'],'debitMinor'=>$credit?0:$abs,'creditMinor'=>$credit?$abs:0],['account'=>$m['income'],'debitMinor'=>$credit?$net:0,'creditMinor'=>$credit?0:$net]];if($tax)$lines[]=['account'=>$m['tax'],'debitMinor'=>$credit?$tax:0,'creditMinor'=>$credit?0:$tax];}
   try{$out=$this->post(['date'=>$r['on_date'],'currency'=>$r['currency'],'memo'=>($r['kind']==='payment'?'Payment ':($credit?'Credit note ':'Invoice ')).$r['number'],'sourceRef'=>(string)$r['source_ref'],'lines'=>$lines],$by,$now);if(!empty($out['replayed']))$skipped++;else $posted++;}
   catch(ModuleError $e){if(str_contains($e->getMessage(),'locked')){$locked[]=(string)$r['source_ref'];continue;}throw $e;}
  }
  return ['posted'=>$posted,'skipped'=>$skipped,'lockedPeriod'=>$locked];
 }
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'accounts'=>fn($c,$p)=>['accounts'=>$c['store']->accounts(),'locks'=>$c['store']->locks()],
  'trial-balance'=>fn($c,$p)=>$c['store']->trialBalance(($p['asOf']??'')?:substr($c['now'],0,10)),
  'ledger'=>fn($c,$p)=>['lines'=>$c['store']->ledger((string)($p['account']??''),(string)($p['from']??''),(string)($p['to']??''))],
  'journal'=>fn($c,$p)=>['entries'=>$c['store']->journal((string)($p['from']??''),(string)($p['to']??''))],
 ],
 'commands'=>[
  'save-account'=>fn($c,$b)=>$c['store']->saveAccount(V::field($b,'code'),$b['account']??null,$b['revision']??null),
  'post'=>fn($c,$b)=>$c['store']->post($b['entry']??null,$c['actor'],$c['now']),
  'reverse'=>fn($c,$b)=>$c['store']->reverse(V::field($b,'id'),V::field($b,'date'),V::field($b,'reason'),$c['actor'],$c['now']),
  'lock'=>fn($c,$b)=>$c['store']->lock(V::field($b,'period'),$c['actor'],$c['now']),
  'save-mapping'=>fn($c,$b)=>$c['store']->saveMapping($b['mapping']??null),
  'import-invoicing'=>fn($c,$b)=>$c['store']->importInvoicing(V::field($b,'from'),V::field($b,'to'),$c['actor'],$c['now']),
 ]];
