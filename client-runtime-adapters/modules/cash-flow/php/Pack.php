<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\CashFlow;
use Alma\Growth\{V,Money,Workflow,WorkflowStore};

/** Cash flow (PHP twin of ../store.ts and ../api.ts). Runs with $contract (contract.json) in scope; the workflow contract
 * is $contract['workflow'], generated from the Node pack's cashFlowWorkflow. */
final class Calc {
 public const LIMIT=10_000_000_000_000;
 private const MAX_SAFE=9007199254740991;
 public static function signed(mixed $v,string $label):int{return V::whole($v,-self::LIMIT,self::LIMIT,'invalid_amount',$label);}
 public static function safe(int|float $n):int{if(!is_int($n)||abs($n)>self::MAX_SAFE)V::bad('invalid_amount','The total is too large.');return $n;}
 /** C04, as cashScenario in ../store.ts. */
 public static function scenario(array $s):array{
  $code=Money::currency($s['currency']);self::signed($s['openingMinor'],'The opening balance');if(!V::isDate($s['asOf'])||!V::isDate($s['horizon']))V::bad('invalid_scenario','Use calendar dates.');if(strcmp($s['horizon'],$s['asOf'])<0)V::bad('invalid_scenario','The horizon is before the opening date.');
  $seen=[];$unknown=[];$included=[];$balance=$s['openingMinor'];
  foreach($s['flows'] as $f){
   if(isset($seen[$f['economicEventId']]))V::bad('conflict','The same economic event is listed twice.');$seen[$f['economicEventId']]=true;
   if(array_key_exists('currency',$f)&&$f['currency']!==$code)V::bad('invalid_currency','Every flow must be in the scenario currency.');
   if(strcmp($f['date'],$s['asOf'])<=0||strcmp($f['date'],$s['horizon'])>0)continue;
   if($f['quality']!=='fresh'){$unknown[]=$f['id'];continue;}
   $balance=self::safe($balance+($f['direction']==='in'?$f['amountMinor']:-$f['amountMinor']));$included[]=$f['id'];
  }
  if($unknown)return ['status'=>'incomplete','currency'=>$code,'missingOrStale'=>$unknown,'included'=>$included];
  return ['status'=>'scenario','currency'=>$code,'asOf'=>$s['asOf'],'horizon'=>$s['horizon'],'endingMinor'=>$balance,'included'=>$included];
 }
}

final class Store extends WorkflowStore {
 public function migrate():void{
  $this->migrateWorkflow();
  $this->db->exec("CREATE TABLE IF NOT EXISTS cash_scenarios (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL, opening_minor INTEGER NOT NULL,
    as_of TEXT NOT NULL, horizon TEXT NOT NULL, review_by TEXT, created_at TEXT NOT NULL, created_by TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS cash_flows (tenant_id TEXT NOT NULL, scenario_id TEXT NOT NULL, id TEXT NOT NULL, economic_event_id TEXT NOT NULL, label TEXT NOT NULL, date TEXT NOT NULL,
    direction TEXT NOT NULL CHECK(direction IN ('in','out')), kind TEXT NOT NULL CHECK(kind IN ('actual','committed','forecast')), quality TEXT NOT NULL CHECK(quality IN ('fresh','stale','unknown')),
    amount_minor INTEGER NOT NULL CHECK(amount_minor>=0), revision INTEGER NOT NULL, voided INTEGER NOT NULL DEFAULT 0, void_reason TEXT, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
    PRIMARY KEY(tenant_id,scenario_id,id));
   CREATE INDEX IF NOT EXISTS cash_flows_date ON cash_flows(tenant_id,scenario_id,date,id);");
 }
 private function scenario(string $id):?array{return $this->get('SELECT * FROM cash_scenarios WHERE tenant_id=? AND id=?',$this->tenant,$id);}
 private function live(string $id):array{$r=$this->scenario(Workflow::refId($id,'The scenario'));if(!$r||(int)$r['erased'])V::bad('not_found','Scenario not found.');return $r;}
 protected function recordLive(string $id):bool{$r=$this->scenario($id);return $r&&!(int)$r['erased'];}
 protected function validateConfig(array $c):array{return ['minimumReserveMinor'=>Calc::signed($c['minimumReserveMinor']??null,'The minimum reserve')];}
 protected function validateInput(string $action,array $i):array{
  if($action!=='close')return $i;
  if(!V::isDate($i['closingDate']??null))V::bad('invalid_input','The closing date must be a date.');
  return ['actualClosingMinor'=>Calc::signed($i['actualClosingMinor']??null,'The actual closing balance'),'closingDate'=>$i['closingDate']];
 }
 private function flows(string $id):array{
  return array_map(fn($f)=>['id'=>$f['id'],'economicEventId'=>$f['economic_event_id'],'date'=>$f['date'],'direction'=>$f['direction'],'kind'=>$f['kind'],'quality'=>$f['quality'],'amountMinor'=>(int)$f['amount_minor']],
   $this->all('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND voided=0 ORDER BY date,rowid',$this->tenant,$id));
 }
 public function preview(string $id):array{$s=$this->live($id);return Calc::scenario(['currency'=>$s['currency'],'openingMinor'=>(int)$s['opening_minor'],'asOf'=>$s['as_of'],'horizon'=>$s['horizon'],'flows'=>$this->flows($s['id'])]);}
 protected function onAction(array &$c):?string{
  $s=$this->live($c['recordId']);
  if($c['action']==='review'){
   $p=$this->preview($c['recordId']);if($p['status']!=='scenario')V::bad('invalid_state','Some flows in the period are stale or unknown; refresh them before the review.');
   $c['facts']['projection']=$p;$c['facts']['reserveBreached']=$p['endingMinor']<(int)$c['config']['minimumReserveMinor'];
  }
  if($c['action']==='close'){
   if($c['input']['closingDate']!==$s['horizon'])V::bad('invalid_input','The closing date must be the scenario horizon.');
   if(strcmp($s['horizon'],substr($c['now'],0,10))>0)V::bad('invalid_state','A future horizon cannot be closed yet.');
   $c['facts']['actualClosingMinor']=$c['input']['actualClosingMinor'];$c['facts']['varianceMinor']=Calc::safe($c['input']['actualClosingMinor']-(int)$c['facts']['projection']['endingMinor']);
  }
  return null;
 }
 protected function careRules(array $view,string $now):array{
  $s=$this->live($view['recordId']);$today=substr($now,0,10);$reserve=(int)$view['config']['minimumReserveMinor'];$out=[];
  if($view['state']==='closed')$out[]=['rule'=>'cash_reserve','result'=>'pass','reason'=>'scenario_closed'];
  else{$p=$this->preview($view['recordId']);
   $out[]=$p['status']==='incomplete'?['rule'=>'cash_reserve','result'=>'unknown','reason'=>'cash_inputs_incomplete','detail'=>['missingOrStale'=>$p['missingOrStale']]]:
    ['rule'=>'cash_reserve','result'=>$p['endingMinor']<$reserve?'fail':'pass','reason'=>'manual_amount_threshold','detail'=>['endingMinor'=>$p['endingMinor'],'minimumReserveMinor'=>$reserve,'currency'=>$p['currency']]];}
  $out[]=!$s['review_by']?['rule'=>'review_due','result'=>'unknown','reason'=>'no_review_date']:['rule'=>'review_due','result'=>$view['state']==='draft'&&strcmp($today,$s['review_by'])>0?'fail':'pass','reason'=>'explicit_review_deadline','detail'=>['reviewBy'=>$s['review_by']]];
  $out[]=['rule'=>'close_due','result'=>$view['state']==='approved'&&strcmp($today,$s['horizon'])>0?'fail':'pass','reason'=>'horizon_passed','detail'=>['horizon'=>$s['horizon']]];
  return $out;
 }
 public function createScenario(mixed $input,string $by,string $now,mixed $key=null):array{
  $who=V::actor($by);$at=V::iso($now);$i=V::onlyKeys(V::plain($input,'invalid_scenario'),['name','currency','openingMinor','asOf','horizon','minimumReserveMinor','reviewBy'],'invalid_scenario');
  $name=V::text($i['name']??null,120,'invalid_scenario','A name');$code=Money::currency($i['currency']??null);$opening=Calc::signed($i['openingMinor']??null,'The opening balance');$reserve=Calc::signed($i['minimumReserveMinor']??null,'The minimum reserve');
  if(!V::isDate($i['asOf']??null)||!V::isDate($i['horizon']??null))V::bad('invalid_scenario','Use calendar dates for the opening date and horizon.');
  $asOf=$i['asOf'];$horizon=$i['horizon'];$reviewBy=V::optionalText($i['reviewBy']??null,10,'invalid_scenario','The review date');
  if(strcmp($horizon,$asOf)<=0)V::bad('invalid_scenario','The horizon must be after the opening date.');
  if(V::stamp($horizon)-V::stamp($asOf)>400*86400000)V::bad('invalid_scenario','A scenario covers at most 400 days.');
  if($reviewBy!==null&&!V::isDate($reviewBy))V::bad('invalid_scenario','The review date must be a date.');
  $make=function()use($name,$code,$opening,$asOf,$horizon,$reviewBy,$reserve,$at,$who){$id=V::newId();
   $this->run('INSERT INTO cash_scenarios(tenant_id,id,name,currency,opening_minor,as_of,horizon,review_by,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)',$this->tenant,$id,$name,$code,$opening,$asOf,$horizon,$reviewBy,$at,$who);
   $w=$this->startWorkflow($id,['minimumReserveMinor'=>$reserve],$who,$at);return ['id'=>$id,'state'=>$w['state'],'revision'=>$w['revision']];};
  $payload=['name'=>$name,'code'=>$code,'opening'=>$opening,'asOf'=>$asOf,'horizon'=>$horizon,'reserve'=>$reserve,'reviewBy'=>$reviewBy];
  return $key!==null&&$key!==''?$this->command('cash-flow:scenario',$key,$payload,$now,$make):$this->tx($make);
 }
 private function mutable(string $id):array{$s=$this->live($id);if($this->workflowState($s['id'])!=='draft')V::bad('invalid_state','Flows are fixed once the scenario is reviewed.');return $s;}
 public function saveFlow(string $scenarioId,mixed $flow,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$f=V::onlyKeys(V::plain($flow,'invalid_flow'),['id','economicEventId','label','date','direction','kind','quality','amountMinor','currency'],'invalid_flow');
  $economic=V::text($f['economicEventId']??null,120,'invalid_flow','An economic event reference');$label=V::text($f['label']??null,200,'invalid_flow','A label');
  if(!V::isDate($f['date']??null))V::bad('invalid_flow','The flow date must be a date.');
  $direction=V::oneOf($f['direction']??null,['in','out'],'invalid_flow','The direction');$kind=V::oneOf($f['kind']??null,['actual','committed','forecast'],'invalid_flow','The kind');$quality=V::oneOf($f['quality']??null,['fresh','stale','unknown'],'invalid_flow','The quality');
  $amount=V::whole($f['amountMinor']??null,0,Calc::LIMIT,'invalid_amount','The amount');
  return $this->tx(function()use($scenarioId,$f,$expected,$economic,$label,$direction,$kind,$quality,$amount,$at,$who){
   $s=$this->mutable($scenarioId);if(array_key_exists('currency',$f)&&$f['currency']!==$s['currency'])V::bad('invalid_currency','Every flow must be in the scenario currency.');
   $flowId=array_key_exists('id',$f)?Workflow::refId($f['id'],'The flow'):null;$old=$flowId?$this->get('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND id=?',$this->tenant,$s['id'],$flowId):null;
   if($flowId&&!$old)V::bad('not_found','Flow not found.');
   if((int)($old['revision']??0)!==$expected)V::bad('stale_revision','This flow changed; reload it.');
   if($old&&(int)$old['voided'])V::bad('invalid_state','A voided flow cannot be changed.');
   if($this->get('SELECT 1 FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND economic_event_id=? AND voided=0 AND id<>?',$this->tenant,$s['id'],$economic,$flowId??''))V::bad('conflict','Another flow already records this economic event.');
   if(!$old&&(int)$this->get('SELECT count(*) n FROM cash_flows WHERE tenant_id=? AND scenario_id=?',$this->tenant,$s['id'])['n']>=2000)V::bad('invalid_state','A scenario holds at most 2000 flows.');
   $id=$flowId??V::newId();$revision=(int)($old['revision']??0)+1;
   if($old)$this->run('UPDATE cash_flows SET economic_event_id=?,label=?,date=?,direction=?,kind=?,quality=?,amount_minor=?,revision=?,updated_at=?,updated_by=? WHERE tenant_id=? AND scenario_id=? AND id=?',$economic,$label,$f['date'],$direction,$kind,$quality,$amount,$revision,$at,$who,$this->tenant,$s['id'],$id);
   else $this->run('INSERT INTO cash_flows(tenant_id,scenario_id,id,economic_event_id,label,date,direction,kind,quality,amount_minor,revision,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?)',$this->tenant,$s['id'],$id,$economic,$label,$f['date'],$direction,$kind,$quality,$amount,$at,$who);
   return ['id'=>$id,'revision'=>$revision];
  });
 }
 public function voidFlow(string $scenarioId,mixed $flowId,mixed $expected,mixed $reason,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$id=Workflow::refId($flowId,'The flow');$why=V::text($reason,300,'invalid_request','A reason');
  return $this->tx(function()use($scenarioId,$id,$expected,$why,$at,$who){
   $s=$this->mutable($scenarioId);$old=$this->get('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? AND id=?',$this->tenant,$s['id'],$id);
   if(!$old)V::bad('not_found','Flow not found.');if((int)$old['voided'])V::bad('invalid_state','The flow is already voided.');
   if((int)$old['revision']!==$expected)V::bad('stale_revision','This flow changed; reload it.');
   $this->run('UPDATE cash_flows SET voided=1,void_reason=?,revision=revision+1,updated_at=?,updated_by=? WHERE tenant_id=? AND scenario_id=? AND id=?',$why,$at,$who,$this->tenant,$s['id'],$id);
   return ['id'=>$id,'revision'=>(int)$old['revision']+1,'voided'=>true];
  });
 }
 private function summary(array $s,string $now):array{
  $w=$this->workflowView($s['id'],$now);$p=$this->preview($s['id']);$reserve=(int)$w['config']['minimumReserveMinor'];$ok=$p['status']==='scenario';
  return ['id'=>$s['id'],'name'=>$s['name'],'currency'=>$s['currency'],'openingMinor'=>(int)$s['opening_minor'],'asOf'=>$s['as_of'],'horizon'=>$s['horizon'],'reviewBy'=>$s['review_by']?:null,
   'state'=>$w['state'],'revision'=>$w['revision'],'minimumReserveMinor'=>$reserve,'preview'=>$p['status'],'endingMinor'=>$ok?$p['endingMinor']:null,'belowReserve'=>$ok?$p['endingMinor']<$reserve:null,
   'evidenceCurrent'=>$w['assurance']['evidenceCurrent'],'openFindings'=>count($this->findings(['recordId'=>$s['id'],'open'=>true])),'createdBy'=>$s['created_by'],'createdAt'=>$s['created_at']];
 }
 public function list(string $now):array{return array_map(fn($s)=>$this->summary($s,$now),$this->all('SELECT * FROM cash_scenarios WHERE tenant_id=? AND erased=0 ORDER BY horizon DESC,created_at DESC,rowid DESC LIMIT 200',$this->tenant));}
 public function detail(string $id,string $now):array{
  $s=$this->live($id);
  $flows=array_map(fn($f)=>['id'=>$f['id'],'economicEventId'=>$f['economic_event_id'],'label'=>$f['label'],'date'=>$f['date'],'direction'=>$f['direction'],'kind'=>$f['kind'],'quality'=>$f['quality'],'amountMinor'=>(int)$f['amount_minor'],'revision'=>(int)$f['revision'],'voided'=>(bool)(int)$f['voided'],'voidReason'=>$f['void_reason']?:null,'updatedAt'=>$f['updated_at'],'updatedBy'=>$f['updated_by']],
   $this->all('SELECT * FROM cash_flows WHERE tenant_id=? AND scenario_id=? ORDER BY date,rowid',$this->tenant,$s['id']));
  return ['scenario'=>$this->summary($s,$now),'flows'=>$flows,'projection'=>$this->preview($s['id']),'workflow'=>$this->workflowDetail($s['id'],$now)];
 }
 public function exportScenario(string $id,string $now):array{return ['format'=>'growth-cash-flow-v1','exportedAt'=>V::iso($now)]+$this->detail($id,$now);}
 public function erase(string $id,string $by,string $now):array{
  $who=V::actor($by);
  return $this->tx(function()use($id,$who,$now){
   $s=$this->scenario(Workflow::refId($id,'The scenario'));if(!$s)V::bad('not_found','Scenario not found.');if((int)$s['erased'])return ['erased'=>false];
   $this->run("UPDATE cash_scenarios SET name='[erased]',erased=1 WHERE tenant_id=? AND id=?",$this->tenant,$s['id']);
   $this->run("UPDATE cash_flows SET label='[erased]',void_reason=NULL WHERE tenant_id=? AND scenario_id=?",$this->tenant,$s['id']);
   $this->eraseWorkflow($s['id'],$who,$now);return ['erased'=>true];
  });
 }
}
$id=fn(array $p)=>(string)($p['id']??'');
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant,$contract['workflow']),
 'queries'=>[
  'scenarios'=>fn($c,$p)=>['scenarios'=>$c['store']->list($c['now'])],
  'scenario'=>fn($c,$p)=>$c['store']->detail($id($p),$c['now']),
  'flows'=>function($c,$p)use($id){$d=$c['store']->detail($id($p),$c['now']);$pr=$d['projection'];return ['state'=>$d['scenario']['state'],'currency'=>$d['scenario']['currency'],'projection'=>$pr['status'],'endingMinor'=>$pr['status']==='scenario'?$pr['endingMinor']:null,
   'flows'=>array_map(fn($f)=>$f+['scenarioId'=>$d['scenario']['id'],'currency'=>$d['scenario']['currency']],$d['flows'])];},
  'evidence'=>function($c,$p)use($id){$w=$c['store']->detail($id($p),$c['now'])['workflow'];return ['state'=>$w['state'],'revision'=>$w['revision'],'evidenceCurrent'=>$w['assurance']['evidenceCurrent'],'evidence'=>array_map(fn($e)=>$e+['applied'=>in_array($e['id'],$w['appliedEvidence'],true)],$w['evidence'])];},
  'history'=>fn($c,$p)=>['history'=>$c['store']->detail($id($p),$c['now'])['workflow']['history']],
  'findings'=>fn($c,$p)=>['findings'=>$c['store']->findings(['open'=>($p['open']??'')==='1'])],
  'export'=>fn($c,$p)=>$c['store']->exportScenario($id($p),$c['now']),
 ],
 'commands'=>[
  'create-scenario'=>fn($c,$b)=>$c['store']->createScenario($b['scenario']??null,$c['actor'],$c['now'],$b['requestKey']??null),
  'save-flow'=>fn($c,$b)=>$c['store']->saveFlow(V::field($b,'scenarioId'),$b['flow']??null,$b['revision']??null,$c['actor'],$c['now']),
  'void-flow'=>fn($c,$b)=>$c['store']->voidFlow(V::field($b,'scenarioId'),$b['flowId']??null,$b['revision']??null,$b['reason']??null,$c['actor'],$c['now']),
 ]+Workflow::commands('scenarioId')+[
  'erase'=>fn($c,$b)=>$c['store']->erase(V::field($b,'scenarioId'),$c['actor'],$c['now']),
 ]];
