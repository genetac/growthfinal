<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\Invoicing;
use Alma\Growth\{Money,ScopedStore,V};

/** Invoicing (PHP twin of ../store.ts and ../api.ts): drafts, gap-free numbering at issue, an immutable issued snapshot with JSON
 * byte-identical to Node's, manual payments, credit notes and void, plus the growth_invoicing_journal_v1 view for accounting. */
final class Store extends ScopedStore {
 private const METHODS=['bank','cash','card','gateway','other'];
 private static function defined(array $a,array $keys):array{foreach($keys as $k)if(array_key_exists($k,$a)&&$a[$k]===null)unset($a[$k]);return $a;}
 private static function seller(mixed $v):array{
  $s=V::onlyKeys(V::plain($v,'invalid_settings'),['legalName','address','taxId','registrationId','email','bankDetails','currency','prefix','termsDays','footer'],'invalid_settings');
  $prefix=V::text($s['prefix']??null,12,'invalid_settings','Number prefix');if(preg_match('/^[A-Z0-9-]{1,12}$/',$prefix)!==1)V::bad('invalid_settings','The prefix uses capital letters, digits and -.');
  $email=V::optionalText($s['email']??null,254,'invalid_settings','Email');if($email&&!V::isEmail($email))V::bad('invalid_settings','The seller email is invalid.');
  return self::defined(['legalName'=>V::text($s['legalName']??null,200,'invalid_settings','Legal name'),'address'=>V::text($s['address']??null,500,'invalid_settings','Address'),'taxId'=>V::optionalText($s['taxId']??null,40,'invalid_settings'),'registrationId'=>V::optionalText($s['registrationId']??null,40,'invalid_settings'),'email'=>$email,'bankDetails'=>V::optionalText($s['bankDetails']??null,500,'invalid_settings'),'currency'=>Money::currency($s['currency']??null),'prefix'=>$prefix,'termsDays'=>V::whole($s['termsDays']??null,0,365,'invalid_settings','Payment terms'),'footer'=>V::optionalText($s['footer']??null,1000,'invalid_settings')],['taxId','registrationId','email','bankDetails','footer']);
 }
 private static function customer(mixed $v):array{
  $c=V::onlyKeys(V::plain($v,'invalid_customer'),['name','email','address','taxId'],'invalid_customer');$email=V::optionalText($c['email']??null,254,'invalid_customer','Email');if($email&&!V::isEmail($email))V::bad('invalid_customer','The customer email is invalid.');
  $o=['name'=>V::text($c['name']??null,200,'invalid_customer','Customer name')];if($email)$o['email']=$email;if(V::truthy($c['address']??null))$o['address']=V::text($c['address'],500,'invalid_customer');if(V::truthy($c['taxId']??null))$o['taxId']=V::text($c['taxId'],40,'invalid_customer');return $o;
 }
 private static function draft(mixed $v):array{
  $d=V::onlyKeys(V::plain($v,'invalid_invoice'),['customer','currency','lines','notes','issueDate','dueDate','sourceRef'],'invalid_invoice');
  foreach(['issueDate','dueDate'] as $k)if(array_key_exists($k,$d)&&$d[$k]!==''&&!V::isDate($d[$k]))V::bad('invalid_invoice',$k.' must be a date.');
  return self::defined(['customer'=>self::customer($d['customer']??null),'currency'=>Money::currency($d['currency']??null),'lines'=>Money::lines($d['lines']??null),'notes'=>V::optionalText($d['notes']??null,2000,'invalid_invoice'),'issueDate'=>V::truthy($d['issueDate']??null)?V::str($d['issueDate']):null,'dueDate'=>V::truthy($d['dueDate']??null)?V::str($d['dueDate']):null,'sourceRef'=>V::optionalText($d['sourceRef']??null,120,'invalid_invoice')],['notes','issueDate','dueDate','sourceRef']);
 }
 private static function addDays(string $date,int $n):string{return substr(V::isoMs(V::stamp($date.'T00:00:00Z')+$n*86400000),0,10);}
 private static function plainLines(array $ls):array{return array_map(fn($l)=>['description'=>$l['description'],'quantity'=>$l['quantity'],'unitMinor'=>$l['unitMinor'],'taxBasisPoints'=>$l['taxBasisPoints']],$ls);}
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS invoice_settings (tenant_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, seller_json TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS invoices (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('invoice','credit')), credit_of TEXT, number TEXT,
    state TEXT NOT NULL CHECK(state IN ('draft','issued','partly_paid','paid','void','credited')), currency TEXT NOT NULL, draft_json TEXT,
    snapshot_json TEXT, total_minor INTEGER NOT NULL, paid_minor INTEGER NOT NULL DEFAULT 0, credited_minor INTEGER NOT NULL DEFAULT 0,
    issue_date TEXT, due_date TEXT, customer_email TEXT, revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    CHECK(paid_minor>=0 AND credited_minor>=0 AND paid_minor+credited_minor<=abs(total_minor)), PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,number));
   CREATE INDEX IF NOT EXISTS invoices_due ON invoices(tenant_id,state,due_date);
   CREATE TRIGGER IF NOT EXISTS invoices_issued_immutable BEFORE UPDATE ON invoices WHEN OLD.state<>'draft' AND (NEW.number IS NOT OLD.number OR NEW.snapshot_json IS NOT OLD.snapshot_json OR NEW.total_minor<>OLD.total_minor OR NEW.currency<>OLD.currency OR NEW.issue_date IS NOT OLD.issue_date OR NEW.kind<>OLD.kind OR NEW.state='draft')
    BEGIN SELECT RAISE(ABORT,'issued_immutable'); END;
   CREATE TRIGGER IF NOT EXISTS invoices_no_delete_issued BEFORE DELETE ON invoices WHEN OLD.state<>'draft' BEGIN SELECT RAISE(ABORT,'issued_immutable'); END;
   CREATE TABLE IF NOT EXISTS invoice_payments (
    tenant_id TEXT NOT NULL, id TEXT NOT NULL, invoice_id TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), method TEXT NOT NULL,
    reference TEXT, received_on TEXT NOT NULL, recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
  self::appendOnly($this->db,'invoice_payments');
  $this->db->exec("DROP VIEW IF EXISTS growth_invoicing_journal_v1;
   CREATE VIEW growth_invoicing_journal_v1 AS
    SELECT tenant_id, 'document:'||number source_ref, kind, issue_date on_date, number, currency, json_extract(snapshot_json,'$.netMinor') net_minor, json_extract(snapshot_json,'$.taxMinor') tax_minor, json_extract(snapshot_json,'$.totalMinor') total_minor, NULL method FROM invoices WHERE state NOT IN ('draft','void')
    UNION ALL SELECT p.tenant_id, 'payment:'||p.id, 'payment', p.received_on, i.number, i.currency, NULL, NULL, p.amount_minor, p.method FROM invoice_payments p JOIN invoices i ON i.tenant_id=p.tenant_id AND i.id=p.invoice_id;");
 }
 protected function translate(\Throwable $e):\Throwable{return parent::translate(str_contains($e->getMessage(),'issued_immutable')?new \RuntimeException('append_only'):$e);}
 public function saveSettings(mixed $input,mixed $expected,string $by,string $now):array{
  $s=self::seller($input);$who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($s,$expected,$who,$at){$old=$this->get('SELECT revision FROM invoice_settings WHERE tenant_id=?',$this->tenant);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','Settings changed; reload before saving.');
   if($old)$this->run('UPDATE invoice_settings SET revision=revision+1,seller_json=?,updated_at=?,updated_by=? WHERE tenant_id=?',V::json($s),$at,$who,$this->tenant);else $this->run('INSERT INTO invoice_settings(tenant_id,revision,seller_json,updated_at,updated_by) VALUES(?,1,?,?,?)',$this->tenant,V::json($s),$at,$who);return ['revision'=>$expected+1];});
 }
 public function settings():?array{$r=$this->get('SELECT revision,seller_json FROM invoice_settings WHERE tenant_id=?',$this->tenant);return $r?['revision'=>(int)$r['revision'],'seller'=>json_decode($r['seller_json'],true)]:null;}
 private function row(mixed $id):array{$r=$this->get('SELECT * FROM invoices WHERE tenant_id=? AND id=?',$this->tenant,V::str($id));if(!$r)V::bad('not_found','Invoice not found.');return $r;}
 public function saveDraft(mixed $invoiceId,mixed $input,mixed $expected,string $by,string $now):array{
  $d=self::draft($input);$who=V::actor($by);$at=V::iso($now);$t=Money::totals($d['lines']);$email=isset($d['customer']['email'])?mb_strtolower($d['customer']['email']):null;$tot=['netMinor'=>$t['netMinor'],'taxMinor'=>$t['taxMinor'],'totalMinor'=>$t['totalMinor']];
  return $this->tx(function()use($invoiceId,$d,$expected,$who,$at,$t,$email,$tot){
   if(!V::truthy($invoiceId)){$fresh=V::newId();$this->run("INSERT INTO invoices(tenant_id,id,kind,state,currency,draft_json,total_minor,customer_email,revision,created_at,updated_at,updated_by) VALUES(?,?,'invoice','draft',?,?,?,?,1,?,?,?)",$this->tenant,$fresh,$d['currency'],V::json($d),$t['totalMinor'],$email,$at,$at,$who);return ['id'=>$fresh,'revision'=>1,'totals'=>$tot];}
   $r=$this->row($invoiceId);if($r['state']!=='draft')V::bad('invalid_state','Only a draft can be edited; issue a credit note to correct an issued invoice.');if((int)$r['revision']!==$expected)V::bad('stale_revision','The draft changed; reload before saving.');
   $this->run('UPDATE invoices SET currency=?,draft_json=?,total_minor=?,customer_email=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$d['currency'],V::json($d),$t['totalMinor'],$email,$at,$who,$this->tenant,$r['id']);
   return ['id'=>$invoiceId,'revision'=>$expected+1,'totals'=>$tot];
  });
 }
 private function allocate(string $prefix,string $date):string{$year=substr($date,0,4);return $prefix.'-'.$year.'-'.str_pad((string)$this->nextNumber("invoice:$prefix:$year"),4,'0',STR_PAD_LEFT);}
 /** Freezes seller, customer, lines and totals; the number is allocated in the same transaction, so numbers have no gaps. */
 public function issue(string $invoiceId,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($invoiceId,$expected,$who,$at){
   $s=$this->settings();if(!$s)V::bad('invalid_state','Configure the seller details before issuing.');
   $r=$this->row($invoiceId);if($r['state']!=='draft')V::bad('invalid_state','This invoice was already issued.');if((int)$r['revision']!==$expected)V::bad('stale_revision','The draft changed; reload before issuing.');
   $d=json_decode($r['draft_json'],true);$issueDate=$d['issueDate']??substr($at,0,10);$dueDate=$d['dueDate']??self::addDays($issueDate,$s['seller']['termsDays']);
   if($dueDate<$issueDate)V::bad('invalid_invoice','The due date is before the issue date.');
   $number=$this->allocate($s['seller']['prefix'],$issueDate);$t=Money::totals($d['lines']);
   $snapshot=array_merge(['kind'=>'invoice','number'=>$number,'issueDate'=>$issueDate,'dueDate'=>$dueDate,'seller'=>$s['seller'],'customer'=>$d['customer'],'currency'=>$d['currency']],$t,['notes'=>$d['notes']??null,'sourceRef'=>$d['sourceRef']??null,'issuedAt'=>$at,'issuedBy'=>$who]);
   $this->run("UPDATE invoices SET state='issued',number=?,snapshot_json=?,total_minor=?,issue_date=?,due_date=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$number,V::json($snapshot),$t['totalMinor'],$issueDate,$dueDate,$at,$who,$this->tenant,$invoiceId);
   return ['id'=>$invoiceId,'number'=>$number,'revision'=>$expected+1];
  });
 }
 private function outstanding(array $r):int{return abs((int)$r['total_minor'])-(int)$r['paid_minor']-(int)$r['credited_minor'];}
 private function stateAfter(array $r,int $paid,int $credited):string{$total=abs((int)$r['total_minor']);return $paid+$credited>=$total?($credited>=$total&&$paid===0?'credited':'paid'):($paid+$credited>0?'partly_paid':'issued');}
 /** Manual payment record. A retry with the same key records once; over-payment is refused. */
 public function recordPayment(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$amount=Money::minor($in['amountMinor']??null,'The amount',1);$method=V::oneOf($in['method']??null,self::METHODS,'invalid_payment','Method');$reference=V::optionalText($in['reference']??null,120,'invalid_payment');
  if(!V::isDate($in['receivedOn']??null))V::bad('invalid_payment','The received date is invalid.');
  return $this->command('invoicing:payment',$in['requestKey']??null,$in,$now,function()use($in,$amount,$method,$reference,$at,$who){
   $r=$this->row($in['invoiceId']??null);if($r['kind']!=='invoice'||!in_array($r['state'],['issued','partly_paid'],true))V::bad('invalid_state','Payments can be recorded only on an open issued invoice.');
   if($amount>$this->outstanding($r))V::bad('invalid_payment','The amount exceeds the outstanding balance.');
   $this->run('INSERT INTO invoice_payments(tenant_id,id,invoice_id,amount_minor,method,reference,received_on,recorded_at,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$r['id'],$amount,$method,$reference,$in['receivedOn'],$at,$who);
   $paid=(int)$r['paid_minor']+$amount;$state=$this->stateAfter($r,$paid,(int)$r['credited_minor']);
   $this->run('UPDATE invoices SET paid_minor=?,state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$paid,$state,$at,$who,$this->tenant,$r['id']);
   return ['state'=>$state,'outstandingMinor'=>abs((int)$r['total_minor'])-$paid-(int)$r['credited_minor']];
  });
 }
 /** A credit note is its own numbered, immutable document that reduces the original's open balance. */
 public function credit(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$reason=V::text($in['reason']??null,500,'invalid_credit','A reason');
  return $this->command('invoicing:credit',$in['requestKey']??null,$in,$now,function()use($in,$reason,$who,$at){
   $s=$this->settings();$r=$this->row($in['invoiceId']??null);if($r['kind']!=='invoice'||!in_array($r['state'],['issued','partly_paid','paid'],true))V::bad('invalid_state','Only an issued invoice can be credited.');
   $original=json_decode($r['snapshot_json'],true);$creditLines=V::truthy($in['lines']??null)?Money::lines($in['lines']):self::plainLines($original['lines']);
   $t=Money::totals($creditLines);$available=abs((int)$r['total_minor'])-(int)$r['credited_minor'];if($t['totalMinor']>$available)V::bad('invalid_credit','The credit exceeds what remains creditable.');
   if($t['totalMinor']>$this->outstanding($r)&&(int)$r['paid_minor']>0)V::bad('invalid_credit','Part of this invoice is paid; record the refund outside this module and credit only the unpaid part.');
   $issueDate=substr($at,0,10);$number=$this->allocate($s['seller']['prefix'].'-CN',$issueDate);$creditId=V::newId();
   $snapshot=['kind'=>'credit','number'=>$number,'issueDate'=>$issueDate,'creditOf'=>$original['number'],'reason'=>$reason,'seller'=>$s['seller'],'customer'=>$original['customer'],'currency'=>$original['currency'],'lines'=>$t['lines'],'netMinor'=>-$t['netMinor'],'taxMinor'=>-$t['taxMinor'],'totalMinor'=>-$t['totalMinor'],'issuedAt'=>$at,'issuedBy'=>$who];
   $this->run("INSERT INTO invoices(tenant_id,id,kind,credit_of,number,state,currency,snapshot_json,total_minor,issue_date,customer_email,revision,created_at,updated_at,updated_by) VALUES(?,?,'credit',?,?,'issued',?,?,?,?,?,1,?,?,?)",$this->tenant,$creditId,$r['id'],$number,$original['currency'],V::json($snapshot),-$t['totalMinor'],$issueDate,$r['customer_email'],$at,$at,$who);
   $credited=(int)$r['credited_minor']+$t['totalMinor'];$state=$this->stateAfter($r,(int)$r['paid_minor'],$credited);
   $this->run('UPDATE invoices SET credited_minor=?,state=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?',$credited,$state,$at,$who,$this->tenant,$r['id']);
   return ['creditId'=>$creditId,'number'=>$number,'originalState'=>$state];
  });
 }
 /** Void keeps the number and snapshot (no gaps); only an issued invoice without payments or credits can be voided. */
 public function void(string $invoiceId,string $reason,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($invoiceId,$reason,$expected,$who,$at){
   $r=$this->row($invoiceId);if((int)$r['revision']!==$expected)V::bad('stale_revision','The invoice changed; reload it.');
   if($r['state']==='draft'){$this->run('DELETE FROM invoices WHERE tenant_id=? AND id=?',$this->tenant,$invoiceId);return ['deleted'=>true];}
   if($r['kind']!=='invoice'||$r['state']!=='issued'||(int)$r['paid_minor']||(int)$r['credited_minor'])V::bad('invalid_state','Only an unpaid, uncredited issued invoice can be voided; use a credit note.');
   $this->run("UPDATE invoices SET state='void',revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND id=?",$at,$who,$this->tenant,$invoiceId);return ['state'=>'void','reason'=>$reason];
  });
 }
 private function present(array $r,?string $today=null):array{
  $snap=$r['snapshot_json']?json_decode($r['snapshot_json'],true):null;$d=$r['draft_json']?json_decode($r['draft_json'],true):null;$open=in_array($r['state'],['issued','partly_paid'],true)&&$r['kind']==='invoice';
  return ['id'=>$r['id'],'kind'=>$r['kind'],'number'=>$r['number']?:null,'state'=>$r['state'],'currency'=>$r['currency'],'customer'=>($snap??$d)['customer']['name']??null,'totalMinor'=>(int)$r['total_minor'],'paidMinor'=>(int)$r['paid_minor'],'creditedMinor'=>(int)$r['credited_minor'],
   'outstandingMinor'=>$r['kind']==='invoice'&&$r['state']!=='void'?$this->outstanding($r):0,'issueDate'=>$r['issue_date']?:null,'dueDate'=>$r['due_date']?:null,'overdue'=>(bool)($today&&$open&&$r['due_date']&&$r['due_date']<$today),'revision'=>(int)$r['revision']];
 }
 public function list(array $filter=[],?string $now=null):array{
  $state=$filter['state']??null;if($state)V::oneOf($state,['draft','issued','partly_paid','paid','void','credited']);$today=$now?substr(V::iso($now),0,10):null;
  $rows=$state?$this->all('SELECT * FROM invoices WHERE tenant_id=? AND state=? ORDER BY coalesce(issue_date,created_at) DESC,id LIMIT 500',$this->tenant,$state):$this->all('SELECT * FROM invoices WHERE tenant_id=? ORDER BY coalesce(issue_date,created_at) DESC,id LIMIT 500',$this->tenant);
  return array_values(array_filter(array_map(fn($r)=>$this->present($r,$today),$rows),fn($i)=>empty($filter['overdue'])||$i['overdue']));
 }
 public function document(string $invoiceId):array{
  $r=$this->row($invoiceId);$payments=array_map(fn($p)=>['amountMinor'=>(int)$p['amount_minor'],'method'=>$p['method'],'reference'=>$p['reference']?:null,'receivedOn'=>$p['received_on']],$this->all('SELECT amount_minor,method,reference,received_on FROM invoice_payments WHERE tenant_id=? AND invoice_id=? ORDER BY received_on,rowid',$this->tenant,$invoiceId));
  $dv=$r['draft_json']?json_decode($r['draft_json'],true):null;
  $doc=$r['snapshot_json']?json_decode($r['snapshot_json'],true):array_merge(['kind'=>'draft'],$dv,Money::totals($dv['lines']),['seller'=>$this->settings()['seller']??null]);
  return $this->present($r)+['document'=>$doc,'payments'=>$payments];
 }
 /** Journal-style read model for accountants: one row per issued document and per payment. */
 public function journal(string $from,string $to):array{
  if(!V::isDate($from)||!V::isDate($to)||$to<$from)V::bad('invalid_request','Choose a valid date range.');
  $docs=array_map(function($r){$s=json_decode($r['snapshot_json'],true);return ['type'=>$r['kind']==='credit'?'credit-note':'invoice','date'=>$r['issue_date'],'number'=>$r['number'],'state'=>$r['state'],'currency'=>$r['currency'],'netMinor'=>$s['netMinor'],'taxMinor'=>$s['taxMinor'],'totalMinor'=>$s['totalMinor'],'customer'=>$s['customer']['name']];},
   $this->all("SELECT * FROM invoices WHERE tenant_id=? AND state<>'draft' AND issue_date>=? AND issue_date<=? ORDER BY issue_date,number",$this->tenant,$from,$to));
  $pays=array_map(fn($p)=>['type'=>'payment','date'=>$p['received_on'],'number'=>$p['number'],'currency'=>$p['currency'],'totalMinor'=>(int)$p['amount_minor'],'method'=>$p['method'],'reference'=>$p['reference']?:null],
   $this->all('SELECT p.*,i.number,i.currency FROM invoice_payments p JOIN invoices i ON i.tenant_id=p.tenant_id AND i.id=p.invoice_id WHERE p.tenant_id=? AND p.received_on>=? AND p.received_on<=? ORDER BY p.received_on,p.rowid',$this->tenant,$from,$to));
  return ['documents'=>$docs,'payments'=>$pays];
 }
 public function exportFor(string $email):array{$e=mb_strtolower(V::text($email,254));return array_map(fn($r)=>$this->document($r['id']),$this->all('SELECT id FROM invoices WHERE tenant_id=? AND customer_email=? ORDER BY created_at',$this->tenant,$e));}
 /** Drafts are deleted on erasure; issued documents are retained under the business's accounting obligation and reported as such. */
 public function eraseCustomer(string $email,string $by,string $now):array{
  V::actor($by);V::iso($now);$e=mb_strtolower(V::text($email,254));
  return $this->tx(function()use($e){$drafts=$this->run("DELETE FROM invoices WHERE tenant_id=? AND customer_email=? AND state='draft'",$this->tenant,$e);
   $retained=(int)$this->get("SELECT count(*) n FROM invoices WHERE tenant_id=? AND customer_email=? AND state<>'draft'",$this->tenant,$e)['n'];
   return ['deletedDrafts'=>$drafts,'retainedIssued'=>$retained,'retentionReason'=>$retained?'Issued invoices and credit notes are kept for the accounting retention period agreed with the business’s accountant.':null];});
 }
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>[
  'list'=>fn($c,$p)=>['invoices'=>$c['store']->list(['state'=>($p['state']??'')?:null,'overdue'=>($p['overdue']??'')==='1'],$c['now'])],
  'document'=>fn($c,$p)=>$c['store']->document((string)($p['id']??'')),'settings'=>fn($c,$p)=>['settings'=>$c['store']->settings()],
  'journal'=>fn($c,$p)=>$c['store']->journal((string)($p['from']??''),(string)($p['to']??'')),'export'=>fn($c,$p)=>['invoices'=>$c['store']->exportFor((string)($p['email']??''))],
 ],
 'commands'=>[
  'save-settings'=>fn($c,$b)=>$c['store']->saveSettings($b['seller']??null,$b['revision']??null,$c['actor'],$c['now']),
  'save-draft'=>fn($c,$b)=>$c['store']->saveDraft(V::truthy($b['id']??null)?$b['id']:null,$b['invoice']??null,$b['revision']??0,$c['actor'],$c['now']),
  'issue'=>fn($c,$b)=>$c['store']->issue(V::field($b,'id'),$b['revision']??null,$c['actor'],$c['now']),
  'record-payment'=>fn($c,$b)=>$c['store']->recordPayment($b,$c['actor'],$c['now']),
  'credit'=>fn($c,$b)=>$c['store']->credit($b,$c['actor'],$c['now']),
  'void'=>fn($c,$b)=>$c['store']->void(V::field($b,'id'),V::field($b,'reason'),$b['revision']??null,$c['actor'],$c['now']),
  'erase-customer'=>fn($c,$b)=>$c['store']->eraseCustomer(V::field($b,'email'),$c['actor'],$c['now']),
 ]];
