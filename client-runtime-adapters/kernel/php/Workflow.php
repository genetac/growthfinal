<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Evidence workflows for the PHP client. Mirrors client-runtime-adapters/kernel/node/workflow.ts: the same tables, contract
 * checks, evidence rules (verified by another person, validity window, revocation), independent-actor rule, append-only
 * history, care findings closed only by a passing check, and the same error codes and messages. */
final class Workflow {
 public const KINDS=['document','measurement','checklist','execution','receipt','approval','recovery-test'];
 public static function refId(mixed $v,string $label='An ID'):string{if(!is_string($v)||preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/',$v)!==1)V::bad('invalid_request',$label.' is invalid.');return $v;}
 public static function check(array $c):array{
  $states=[$c['initialState']];foreach($c['actions'] as $a)array_push($states,...$a['from'],...[$a['to']]);$names=array_column($c['actions'],'action');
  if(($c['mode']??'')!=='manual-evidence-workflow'||($c['externalEffectsEnabled']??null)!==false||($c['providerVerified']??null)!==false)throw new \LogicException('Workflow '.$c['id'].' must be a manual evidence workflow without external effects.');
  $badAction=false;foreach($c['actions'] as $a)if(preg_match('/^[a-z][a-z0-9-]{0,40}$/',$a['action'])!==1||!$a['from']||array_diff($a['requiredEvidenceKinds'],self::KINDS))$badAction=true;
  if(count(array_unique($names))!==count($names)||in_array('replace-evidence',$names,true)||$badAction)throw new \LogicException('Workflow '.$c['id'].' has invalid actions.');
  if(array_diff($c['evidenceReplacementStates'],$states))throw new \LogicException('Workflow '.$c['id'].' names an unknown replacement state.');
  return $c;
 }
 /** Admin commands every evidence-workflow pack shares; $record is the pack's name for its record ID field. */
 public static function commands(string $record):array{
  return [
   'add-evidence'=>function($c,$b)use($record){$id=$b[$record]??null;$key=$b['requestKey']??null;unset($b[$record],$b['requestKey'],$b['action']);return $c['store']->addEvidence(self::refId($id,'The record'),$b,$c['actor'],$c['now'],$key);},
   'verify-evidence'=>fn($c,$b)=>$c['store']->verifyEvidence(V::field($b,'evidenceId'),$b['revision']??null,$c['actor'],$c['now']),
   'revoke-evidence'=>fn($c,$b)=>$c['store']->revokeEvidence(V::field($b,'evidenceId'),$b['revision']??null,$b['reason']??null,$c['actor'],$c['now']),
   'act'=>fn($c,$b)=>$c['store']->act(self::refId($b[$record]??null,'The record'),$b['workflowAction']??null,$b['revision']??null,array_key_exists('evidenceIds',$b)?$b['evidenceIds']:[],$b['input']??null,$c['actor'],$c['now']),
   'care-check'=>fn($c,$b)=>$c['store']->careCheck($c['actor'],$c['now']),
  ];
 }
}

abstract class WorkflowStore extends ScopedStore {
 public readonly array $contract;
 public function __construct(\PDO $db,string $tenant,array $contract){parent::__construct($db,$tenant);$this->contract=Workflow::check($contract);}
 protected function module():string{return $this->contract['id'];}
 protected function migrateWorkflow():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS growth_workflows (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL,
    created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, config_json TEXT NOT NULL, facts_json TEXT NOT NULL, applied_json TEXT NOT NULL, retired_json TEXT NOT NULL,
    PRIMARY KEY(tenant_id,module,record_id));
   CREATE TABLE IF NOT EXISTS growth_workflow_events (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, seq INTEGER NOT NULL, action TEXT NOT NULL,
    from_state TEXT, to_state TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL, detail_json TEXT, PRIMARY KEY(tenant_id,module,record_id,seq));
   CREATE TRIGGER IF NOT EXISTS growth_workflow_events_no_rewrite BEFORE UPDATE ON growth_workflow_events WHEN NEW.detail_json IS NOT NULL OR NEW.action<>OLD.action OR NEW.actor<>OLD.actor OR NEW.at<>OLD.at OR NEW.to_state<>OLD.to_state BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TRIGGER IF NOT EXISTS growth_workflow_events_no_delete BEFORE DELETE ON growth_workflow_events BEGIN SELECT RAISE(ABORT,'append_only'); END;
   CREATE TABLE IF NOT EXISTS growth_evidence (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL,
    content TEXT NOT NULL, sha256 TEXT NOT NULL, observed_at TEXT NOT NULL, valid_until TEXT NOT NULL, submitted_by TEXT NOT NULL, submitted_at TEXT NOT NULL,
    verified_by TEXT, verified_at TEXT, revoked INTEGER NOT NULL DEFAULT 0, revoked_by TEXT, revoked_at TEXT, revoke_reason TEXT, erased INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,module,id));
   CREATE INDEX IF NOT EXISTS growth_evidence_record ON growth_evidence(tenant_id,module,record_id,submitted_at);
   CREATE TABLE IF NOT EXISTS growth_care_findings (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, rule TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','closed')),
    opened_at TEXT NOT NULL, closed_at TEXT, last_result TEXT NOT NULL, last_reason TEXT NOT NULL, last_checked_at TEXT NOT NULL, detail_json TEXT, PRIMARY KEY(tenant_id,module,record_id,rule,opened_at));
   CREATE TABLE IF NOT EXISTS growth_care_checks (tenant_id TEXT NOT NULL, module TEXT NOT NULL, record_id TEXT NOT NULL, rule TEXT NOT NULL, result TEXT NOT NULL, reason TEXT NOT NULL, at TEXT NOT NULL,
    PRIMARY KEY(tenant_id,module,record_id,rule));");
 }
 protected function recordLive(string $recordId):bool{return false;}
 protected function validateConfig(array $config):array{return $config;}
 protected function validateInput(string $action,array $input):array{return $input;}
 /** Runs an action's rule or calculation; may change facts and may return the state to move to (a declared state). */
 protected function onAction(array &$c):?string{return null;}
 /** End states an action may compute that the kit contract does not list as a target (declared by the pack). */
 protected function extraStates():array{return [];}
 public function states():array{$s=[$this->contract['initialState']];foreach($this->contract['actions'] as $a)array_push($s,...$a['from'],...[$a['to']]);array_push($s,...$this->extraStates());return array_values(array_unique($s));}
 protected function careRules(array $view,string $now):array{return [];}

 private function requireLive(string $id):void{if(!$this->recordLive($id))V::bad('not_found','Record not found.');}
 private function raw(string $id):?array{return $this->get('SELECT * FROM growth_workflows WHERE tenant_id=? AND module=? AND record_id=?',$this->tenant,$this->module(),$id);}
 private function evidenceRow(string $id):?array{return $this->get('SELECT * FROM growth_evidence WHERE tenant_id=? AND module=? AND id=?',$this->tenant,$this->module(),$id);}
 private function history(string $id,string $action,?string $from,string $to,int $revision,string $by,string $at,mixed $detail,bool $hasDetail=true):void{
  $seq=(int)$this->get('SELECT coalesce(max(seq),0)+1 n FROM growth_workflow_events WHERE tenant_id=? AND module=? AND record_id=?',$this->tenant,$this->module(),$id)['n'];
  $this->run('INSERT INTO growth_workflow_events(tenant_id,module,record_id,seq,action,from_state,to_state,revision,actor,at,detail_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)',$this->tenant,$this->module(),$id,$seq,$action,$from,$to,$revision,$by,$at,$hasDetail?V::json($detail):null);
 }
 protected function evidenceCurrent(?array $r,string $now):bool{
  if(!$r||(int)$r['revoked']||(int)$r['erased']||!$r['verified_by']||$r['verified_by']===$r['submitted_by']||V::sha((string)$r['content'])!==$r['sha256'])return false;
  $t=V::stamp($now);return V::stamp($r['observed_at'])<=$t&&V::stamp($r['valid_until'])>=$t;
 }
 protected function evidenceView(array $r,string $now,bool $withContent=false):array{
  return ['id'=>$r['id'],'recordId'=>$r['record_id'],'kind'=>$r['kind'],'description'=>$r['description']]+($withContent?['content'=>$r['content']]:[])+['sha256'=>$r['sha256'],
   'observedAt'=>$r['observed_at'],'validUntil'=>$r['valid_until'],'submittedBy'=>$r['submitted_by'],'submittedAt'=>$r['submitted_at'],'verifiedBy'=>$r['verified_by']?:null,'verifiedAt'=>$r['verified_at']?:null,
   'revoked'=>(bool)(int)$r['revoked'],'revokedBy'=>$r['revoked_by']?:null,'revokeReason'=>$r['revoke_reason']?:null,'erased'=>(bool)(int)$r['erased'],'revision'=>(int)$r['revision'],'current'=>$this->evidenceCurrent($r,$now)];
 }
 private static function decode(string $json):mixed{return V::object($json);}
 protected function startWorkflow(string $id,mixed $config,string $by,string $now,array $facts=[]):array{
  $who=V::actor($by);$at=V::iso($now);$clean=$this->validateConfig(V::onlyKeys(V::plain($config,'invalid_config'),$this->contract['configFields'],'invalid_config'));
  foreach($this->contract['configFields'] as $k)if(!array_key_exists($k,$clean)||$clean[$k]===null)V::bad('invalid_config','Every workflow setting is required.');
  return $this->tx(function()use($id,$who,$at,$clean,$facts){
   if($this->raw($id))V::bad('conflict','This record already has a workflow.');
   $this->run('INSERT INTO growth_workflows(tenant_id,module,record_id,state,revision,created_by,created_at,updated_at,config_json,facts_json,applied_json,retired_json) VALUES(?,?,?,?,1,?,?,?,?,?,?,?)',$this->tenant,$this->module(),$id,$this->contract['initialState'],$who,$at,$at,V::json((object)$clean),V::json((object)$facts),'[]','[]');
   $this->history($id,'created',null,$this->contract['initialState'],1,$who,$at,['config'=>(object)$clean]);
   return ['state'=>$this->contract['initialState'],'revision'=>1];
  });
 }
 public function workflowState(string $id):?string{return $this->raw($id)['state']??null;}
 public function workflowView(string $id,string $now):array{
  $r=$this->raw($id);if(!$r)V::bad('not_found','Workflow not found.');
  $applied=json_decode($r['applied_json'],true);$invalid=array_values(array_filter($applied,fn($e)=>!$this->evidenceCurrent($this->evidenceRow($e),$now)));$state=$r['state'];
  $actions=[];foreach($this->contract['actions'] as $a)if(in_array($state,$a['from'],true))$actions[]=['action'=>$a['action'],'to'=>$a['to'],'inputFields'=>$a['inputFields'],'requiredEvidenceKinds'=>$a['requiredEvidenceKinds'],'independentActor'=>$a['independentActor']];
  return ['recordId'=>$id,'state'=>$state,'revision'=>(int)$r['revision'],'createdBy'=>$r['created_by'],'createdAt'=>$r['created_at'],'updatedAt'=>$r['updated_at'],'config'=>json_decode($r['config_json'],true),
   'facts'=>json_decode($r['facts_json'],true),'appliedEvidence'=>$applied,'retiredEvidenceCycles'=>json_decode($r['retired_json'],true),'nextActions'=>$actions,
   'canReplaceEvidence'=>in_array($state,$this->contract['evidenceReplacementStates'],true),
   'assurance'=>['evidenceCurrent'=>!$invalid,'invalidEvidenceIds'=>$invalid,'providerVerified'=>false,'classification'=>'manual-human-attestation']];
 }
 public function workflowDetail(string $id,string $now):array{
  $view=$this->workflowView($id,$now);
  $evidence=array_map(fn($e)=>$this->evidenceView($e,$now,true),$this->all('SELECT * FROM growth_evidence WHERE tenant_id=? AND module=? AND record_id=? ORDER BY submitted_at,rowid',$this->tenant,$this->module(),$id));
  $history=array_map(fn($h)=>['seq'=>(int)$h['seq'],'action'=>$h['action'],'from'=>$h['from_state'],'to'=>$h['to_state'],'revision'=>(int)$h['revision'],'actor'=>$h['actor'],'at'=>$h['at'],'detail'=>$h['detail_json']===null?null:self::decode($h['detail_json'])],
   $this->all('SELECT seq,action,from_state,to_state,revision,actor,at,detail_json FROM growth_workflow_events WHERE tenant_id=? AND module=? AND record_id=? ORDER BY seq',$this->tenant,$this->module(),$id));
  return $view+['evidence'=>$evidence,'history'=>$history,'findings'=>$this->findings(['recordId'=>$id])];
 }
 public function addEvidence(string $id,mixed $input,string $by,string $now,mixed $key=null):array{
  $who=V::actor($by);$at=V::iso($now);$e=V::onlyKeys(V::plain($input,'invalid_evidence'),['kind','description','content','observedAt','validUntil'],'invalid_evidence');
  $kind=V::oneOf($e['kind']??null,Workflow::KINDS,'invalid_evidence','The evidence kind');$description=V::text($e['description']??null,300,'invalid_evidence','A description');$content=V::text($e['content']??null,16000,'invalid_evidence','The evidence');
  $observed=V::iso($e['observedAt']??null);$until=V::iso($e['validUntil']??null);$t=V::stamp($at);
  if(V::stamp($observed)>$t||V::stamp($until)<$t||V::stamp($until)<=V::stamp($observed))V::bad('invalid_evidence','Evidence must be observed already and still valid now.');
  $make=function()use($id,$kind,$description,$content,$observed,$until,$who,$at){$this->requireLive($id);if(!$this->raw($id))V::bad('not_found','Workflow not found.');$eid=V::newId();
   $this->run('INSERT INTO growth_evidence(tenant_id,module,record_id,id,kind,description,content,sha256,observed_at,valid_until,submitted_by,submitted_at,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1)',$this->tenant,$this->module(),$id,$eid,$kind,$description,$content,V::sha($content),$observed,$until,$who,$at);
   return $this->evidenceView($this->evidenceRow($eid),$at);};
  if($key!==null&&$key!=='')return $this->command($this->module().':evidence',$key,['recordId'=>$id,'kind'=>$kind,'description'=>$description,'content'=>$content,'observed'=>$observed,'until'=>$until],$now,$make);
  return $this->tx($make);
 }
 public function verifyEvidence(string $evidenceId,mixed $expected,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$id=Workflow::refId($evidenceId,'The evidence');
  return $this->tx(function()use($id,$expected,$who,$at){
   $r=$this->evidenceRow($id);if(!$r||(int)$r['erased'])V::bad('not_found','Evidence not found.');
   if((int)$r['revoked']||$r['verified_by'])V::bad('invalid_state','Only unverified evidence can be verified.');
   if((int)$r['revision']!==$expected)V::bad('stale_revision','This evidence changed; reload it.');
   if($r['submitted_by']===$who)V::bad('forbidden','Another person must verify evidence they did not submit.');
   $t=V::stamp($at);if(V::sha((string)$r['content'])!==$r['sha256']||V::stamp($r['valid_until'])<$t||V::stamp($r['observed_at'])>$t)V::bad('invalid_state','The evidence is no longer intact or valid.');
   $this->run('UPDATE growth_evidence SET verified_by=?,verified_at=?,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?',$who,$at,$this->tenant,$this->module(),$id);
   return $this->evidenceView($this->evidenceRow($id),$at);
  });
 }
 public function revokeEvidence(string $evidenceId,mixed $expected,mixed $reason,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$id=Workflow::refId($evidenceId,'The evidence');$why=V::text($reason,500,'invalid_request','A reason');
  return $this->tx(function()use($id,$expected,$why,$who,$at){
   $r=$this->evidenceRow($id);if(!$r||(int)$r['erased'])V::bad('not_found','Evidence not found.');
   if((int)$r['revoked'])V::bad('invalid_state','The evidence is already revoked.');
   if((int)$r['revision']!==$expected)V::bad('stale_revision','This evidence changed; reload it.');
   $this->run('UPDATE growth_evidence SET revoked=1,revoked_by=?,revoked_at=?,revoke_reason=?,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?',$who,$at,$why,$this->tenant,$this->module(),$id);
   $w=$this->raw($r['record_id']);$this->history($r['record_id'],'evidence-revoked',null,(string)($w['state']??''),(int)($w['revision']??0),$who,$at,['evidenceId'=>$id,'reason'=>$why]);
   return $this->evidenceView($this->evidenceRow($id),$at);
  });
 }
 public function act(string $id,mixed $action,mixed $expected,mixed $evidenceIds,mixed $input,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$name=V::text($action,60,'invalid_request','An action');
  if(is_array($evidenceIds)&&array_is_list($evidenceIds)&&count($evidenceIds)<=20)$ids=array_values(array_unique(array_map(fn($x)=>Workflow::refId($x,'The evidence'),$evidenceIds)));
  else V::bad('invalid_request','Give up to 20 evidence IDs.');
  $raw=$input===null?[]:V::plain($input,'invalid_input');
  return $this->tx(function()use($id,$name,$expected,$ids,$raw,$who,$at){
   $this->requireLive($id);$r=$this->raw($id);if(!$r)V::bad('not_found','Workflow not found.');
   if((int)$r['revision']!==$expected)V::bad('stale_revision','This workflow changed; reload it.');
   $view=$this->workflowView($id,$at);$state=$view['state'];
   $evidence=[];foreach($ids as $e){$row=$this->evidenceRow($e);if(!$row||$row['record_id']!==$id||!$this->evidenceCurrent($row,$at))V::bad('invalid_evidence','Each piece of evidence must belong to this record, be verified by another person and be valid now.');$evidence[]=['id'=>$e,'kind'=>$row['kind'],'observedAt'=>$row['observed_at'],'submittedAt'=>$row['submitted_at'],'verifiedAt'=>$row['verified_at']];}
   $facts=$view['facts'];$applied=$view['appliedEvidence'];$retired=$view['retiredEvidenceCycles'];
   if($name==='replace-evidence'){
    $v=V::onlyKeys($raw,['replacedEvidenceId','replacementEvidenceId'],'invalid_input');$old=Workflow::refId($v['replacedEvidenceId']??null,'The replaced evidence');$fresh=Workflow::refId($v['replacementEvidenceId']??null,'The replacement evidence');
    if(!$view['canReplaceEvidence'])V::bad('invalid_state','Evidence of an approved or closed workflow cannot be replaced.');
    if($who===$view['createdBy'])V::bad('forbidden','Another person must replace evidence on a workflow they did not start.');
    if(!in_array($old,$applied,true)||in_array($fresh,$applied,true)||!in_array($fresh,$ids,true))V::bad('invalid_evidence','Replace evidence in use with new, current evidence given here.');
    $freshKind=null;foreach($evidence as $e)if($e['id']===$fresh)$freshKind=$e['kind'];
    if($this->evidenceRow($old)['kind']!==$freshKind)V::bad('invalid_evidence','The replacement must be the same kind of evidence.');
    $applied=array_map(fn($e)=>$e===$old?$fresh:$e,$applied);$next=$state;$detail=['replacedEvidenceId'=>$old,'replacementEvidenceId'=>$fresh];
   }else{
    $def=null;foreach($this->contract['actions'] as $a)if($a['action']===$name)$def=$a;if(!$def)V::bad('invalid_request','Unknown workflow action.');
    if(!in_array($state,$def['from'],true))V::bad('invalid_state',"The action $name is not available in the state $state.");
    $clean=$this->validateInput($name,V::onlyKeys($raw,$def['inputFields'],'invalid_input'));
    foreach($def['inputFields'] as $k)if(!array_key_exists($k,$clean)||$clean[$k]===null)V::bad('invalid_input','Every field of this action is required.');
    if($def['independentActor']&&$who===$view['createdBy'])V::bad('forbidden','Another person must take this step on a workflow they started.');
    if($def['independentActor']&&!$def['startsEvidenceCycle']&&!$view['assurance']['evidenceCurrent'])V::bad('invalid_evidence','Earlier evidence must still be current before an independent step.');
    foreach($def['requiredEvidenceKinds'] as $k)if(!in_array($k,array_column($evidence,'kind'),true))V::bad('invalid_evidence','This step needs verified evidence of kind: '.implode(', ',$def['requiredEvidenceKinds']).'.');
    $c=['recordId'=>$id,'action'=>$name,'state'=>$state,'actor'=>$who,'author'=>$view['createdBy'],'config'=>$view['config'],'facts'=>$facts,'input'=>$clean,'now'=>$at,'transitionedAt'=>$view['updatedAt'],'appliedEvidence'=>$applied,'evidence'=>$evidence];
    $dynamic=$this->onAction($c);$facts=$c['facts'];
    if($dynamic!==null&&!in_array($dynamic,$this->states(),true))throw new \LogicException('Workflow '.$this->module().' returned an undeclared state.');
    if($def['startsEvidenceCycle']){$retired[]=['revision'=>$view['revision'],'state'=>$state,'evidenceIds'=>$applied];$applied=[];}
    if(isset($c['restoreEvidenceIds']))$applied=$c['restoreEvidenceIds'];
    $applied=array_values(array_unique([...$applied,...$ids]));$next=$dynamic??$def['to'];$detail=['input'=>(object)$clean,'evidenceIds'=>$ids];
   }
   $revision=$view['revision']+1;
   if(strlen(V::json((object)$facts))+strlen(V::json($retired))>250000)V::bad('invalid_state','This workflow is full; start a new reviewed record.');
   $this->run('UPDATE growth_workflows SET state=?,revision=?,updated_at=?,facts_json=?,applied_json=?,retired_json=? WHERE tenant_id=? AND module=? AND record_id=?',$next,$revision,$at,V::json((object)$facts),V::json($applied),V::json($retired),$this->tenant,$this->module(),$id);
   $this->history($id,$name,$state,$next,$revision,$who,$at,$detail);
   return $this->workflowView($id,$at);
  });
 }
 public function careCheck(string $by,string $now,int $limit=200):array{
  $who=V::actor($by);$at=V::iso($now);V::whole($limit,1,1000,'invalid_request','The limit');
  return $this->tx(function()use($who,$at,$limit){
   $checked=0;$opened=0;$closed=0;
   foreach($this->all('SELECT record_id FROM growth_workflows WHERE tenant_id=? AND module=? ORDER BY updated_at,rowid LIMIT ?',$this->tenant,$this->module(),$limit) as $w){
    $id=$w['record_id'];if(!$this->recordLive($id))continue;
    $view=$this->workflowView($id,$at);$checked++;$ok=$view['assurance']['evidenceCurrent'];
    $evidence=$view['appliedEvidence']?['rule'=>'workflow_evidence','result'=>$ok?'pass':'fail','reason'=>'manual_evidence_validity']+($ok?[]:['detail'=>['invalidEvidenceIds'=>$view['assurance']['invalidEvidenceIds']]]):['rule'=>'workflow_evidence','result'=>'unknown','reason'=>'no_workflow_evidence'];
    foreach([$evidence,...$this->careRules($view,$at)] as $res){
     $detail=array_key_exists('detail',$res)?V::json($res['detail']):null;
     $this->run('INSERT INTO growth_care_checks(tenant_id,module,record_id,rule,result,reason,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(tenant_id,module,record_id,rule) DO UPDATE SET result=excluded.result,reason=excluded.reason,at=excluded.at',$this->tenant,$this->module(),$id,$res['rule'],$res['result'],$res['reason'],$at);
     $open=$this->get("SELECT opened_at FROM growth_care_findings WHERE tenant_id=? AND module=? AND record_id=? AND rule=? AND state='open'",$this->tenant,$this->module(),$id,$res['rule']);
     if($res['result']==='fail'&&!$open){$this->run("INSERT INTO growth_care_findings(tenant_id,module,record_id,rule,state,opened_at,last_result,last_reason,last_checked_at,detail_json) VALUES(?,?,?,?,'open',?,?,?,?,?)",$this->tenant,$this->module(),$id,$res['rule'],$at,$res['result'],$res['reason'],$at,$detail);$opened++;$this->history($id,'finding-opened',null,$view['state'],$view['revision'],$who,$at,['rule'=>$res['rule'],'reason'=>$res['reason']]);
      $this->ueEmit('care.finding.opened',$this->module(),['type'=>'care-finding','id'=>$id.':'.$res['rule']],['recordId'=>$id,'rule'=>$res['rule'],'reason'=>$res['reason'],'openedAt'=>$at],$at);}
     elseif($open){
      $close=$res['result']==='pass';
      if($close)$this->run("UPDATE growth_care_findings SET last_result=?,last_reason=?,last_checked_at=?,detail_json=?,state='closed',closed_at=? WHERE tenant_id=? AND module=? AND record_id=? AND rule=? AND opened_at=?",$res['result'],$res['reason'],$at,$detail,$at,$this->tenant,$this->module(),$id,$res['rule'],$open['opened_at']);
      else $this->run('UPDATE growth_care_findings SET last_result=?,last_reason=?,last_checked_at=?,detail_json=? WHERE tenant_id=? AND module=? AND record_id=? AND rule=? AND opened_at=?',$res['result'],$res['reason'],$at,$detail,$this->tenant,$this->module(),$id,$res['rule'],$open['opened_at']);
      if($close){$closed++;$this->history($id,'finding-closed',null,$view['state'],$view['revision'],$who,$at,['rule'=>$res['rule'],'reason'=>$res['reason']]);
       $this->ueEmit('care.finding.closed',$this->module(),['type'=>'care-finding','id'=>$id.':'.$res['rule']],['recordId'=>$id,'rule'=>$res['rule'],'reason'=>$res['reason'],'openedAt'=>$open['opened_at'],'closedAt'=>$at],$at);}
     }
    }
   }
   return ['checked'=>$checked,'opened'=>$opened,'closed'=>$closed,'open'=>(int)$this->get("SELECT count(*) n FROM growth_care_findings WHERE tenant_id=? AND module=? AND state='open'",$this->tenant,$this->module())['n']];
  });
 }
 public function findings(array $filter=[]):array{
  $where=['tenant_id=?','module=?'];$p=[$this->tenant,$this->module()];
  if(!empty($filter['recordId'])){$where[]='record_id=?';$p[]=$filter['recordId'];}if(!empty($filter['open']))$where[]="state='open'";
  return array_map(fn($f)=>['recordId'=>$f['record_id'],'rule'=>$f['rule'],'state'=>$f['state'],'openedAt'=>$f['opened_at'],'closedAt'=>$f['closed_at']?:null,'lastResult'=>$f['last_result'],'lastReason'=>$f['last_reason'],'lastCheckedAt'=>$f['last_checked_at'],'detail'=>$f['detail_json']===null?null:self::decode($f['detail_json'])],
   $this->all('SELECT * FROM growth_care_findings WHERE '.implode(' AND ',$where).' ORDER BY opened_at DESC,rowid DESC LIMIT 500',...$p));
 }
 protected function eraseWorkflow(string $id,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($id,$who,$at){
   $r=$this->raw($id);if(!$r)return ['erased'=>false];
   $this->run("UPDATE growth_evidence SET description='[erased]',content='[erased]',revoke_reason=NULL,erased=1,revision=revision+1 WHERE tenant_id=? AND module=? AND record_id=? AND erased=0",$this->tenant,$this->module(),$id);
   $this->run('UPDATE growth_workflow_events SET detail_json=NULL WHERE tenant_id=? AND module=? AND record_id=?',$this->tenant,$this->module(),$id);
   $this->run('UPDATE growth_care_findings SET detail_json=NULL WHERE tenant_id=? AND module=? AND record_id=?',$this->tenant,$this->module(),$id);
   $this->run("UPDATE growth_workflows SET facts_json='{}',config_json='{}',updated_at=? WHERE tenant_id=? AND module=? AND record_id=?",$at,$this->tenant,$this->module(),$id);
   $this->history($id,'erased',null,$r['state'],(int)$r['revision'],$who,$at,null,false);
   return ['erased'=>true];
  });
 }
}

/** Record workflows (PHP twin of RecordWorkflowStore and recordWorkflowModule in ../node/workflow.ts): the same fields,
 * validation messages, table, edit rule, export and erasure. The pack's contract.json carries the schema as "records". */
final class RecordFields {
 public const LIMIT=10_000_000_000_000;
 public static function value(array $f,mixed $v,string $code='invalid_record'):mixed{
  if($v===null||$v===''){if(($f['required']??true)!==false)V::bad($code,$f['label'].' is required.');return $f['kind']==='list'?[]:null;}
  switch($f['kind']){
   case 'text':case 'textarea':return V::text($v,$f['max']??($f['kind']==='textarea'?4000:200),$code,$f['label']);
   case 'date':if(!V::isDate($v))V::bad($code,$f['label'].' must be a date.');return $v;
   case 'instant':return V::iso($v);
   case 'currency':return Money::currency($v);
   case 'signedMinor':return V::whole($v,-self::LIMIT,self::LIMIT,'invalid_amount',$f['label']);
   case 'whole':return V::whole($v,$f['min']??0,$f['max']??1_000_000_000,$code,$f['label']);
   case 'choice':return V::oneOf($v,$f['options']??[],$code,$f['label']);
   case 'rows':$min=$f['min']??1;$max=$f['max']??100;$cols=$f['columns']??[];if(!is_array($v)||!array_is_list($v)||count($v)<$min||count($v)>$max)V::bad($code,$f['label']." must have {$min}–{$max} rows.");
    $rows=array_map(fn($x)=>self::values($cols,$x,$code),$v);$first=$cols[0]['key']??null;if($first!==null&&count(array_unique(array_map(fn($r)=>V::json($r[$first]??null),$rows)))!==count($rows))V::bad($code,$f['label'].' lists the same '.strtolower($cols[0]['label']).' twice.');return $rows;
   case 'list':$min=$f['min']??1;$max=$f['max']??50;if(!is_array($v)||!array_is_list($v)||count($v)<$min||count($v)>$max)V::bad($code,$f['label']." must list {$min}–{$max} names.");
    $out=array_map(fn($x)=>V::text($x,120,$code,$f['label']),$v);if(count(array_unique($out))!==count($out))V::bad($code,$f['label'].' lists a name twice.');return $out;
  }
  return null;
 }
 public static function values(array $fields,mixed $raw,string $code='invalid_record'):array{
  $r=V::onlyKeys(V::plain($raw??[],$code),array_column($fields,'key'),$code);$out=[];
  foreach($fields as $f){$v=self::value($f,$r[$f['key']]??null,$code);if($v!==null)$out[$f['key']]=$v;}
  return $out;
 }
}

abstract class RecordWorkflowStore extends WorkflowStore {
 public readonly array $schema;
 public function __construct(\PDO $db,string $tenant,array $contract,array $schema){
  parent::__construct($db,$tenant,$contract);
  $a=array_column($schema['config'],'key');$b=$contract['configFields'];sort($a);sort($b);if($a!==$b)throw new \LogicException('Record schema of '.$contract['id'].' must declare every workflow setting.');
  $this->schema=$schema;
 }
 public function migrate():void{
  $this->migrateWorkflow();
  $this->db->exec("CREATE TABLE IF NOT EXISTS growth_workflow_records (tenant_id TEXT NOT NULL, module TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL, data_json TEXT NOT NULL,
   revision INTEGER NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL, updated_at TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,module,id));");
 }
 protected function checkRecord(array $data,array $config,string $now):void{}
 /** Settings a pack derives from a linked source record (for example order lines from the online store). */
 protected function completeConfig(array $data,array $config,string $now):array{return $config;}
 /** Facts the workflow starts with (for example every candidate as applied). */
 protected function initialFacts(array $data,array $config,string $now):array{return [];}
 protected function validateConfig(array $c):array{return RecordFields::values($this->schema['config'],$c,'invalid_config');}
 protected function recordLive(string $id):bool{$r=$this->recordRow($id);return $r&&!(int)$r['erased'];}
 private function recordRow(string $id):?array{return $this->get('SELECT * FROM growth_workflow_records WHERE tenant_id=? AND module=? AND id=?',$this->tenant,$this->module(),$id);}
 protected function record(string $id):array{$r=$this->recordRow(Workflow::refId($id,'The record'));if(!$r||(int)$r['erased'])V::bad('not_found','Record not found.');
  return ['id'=>$r['id'],'title'=>$r['title'],'data'=>V::object($r['data_json']),'revision'=>(int)$r['revision'],'createdAt'=>$r['created_at'],'createdBy'=>$r['created_by'],'updatedAt'=>$r['updated_at']];}
 public function createRecord(mixed $input,string $by,string $now,mixed $key=null):array{
  $who=V::actor($by);$at=V::iso($now);$i=V::onlyKeys(V::plain($input,'invalid_record'),['title','data','config'],'invalid_record');
  $title=V::text($i['title']??null,200,'invalid_record','A title');$data=RecordFields::values($this->schema['fields'],$i['data']??null);
  $config=$this->validateConfig(V::onlyKeys(V::plain($i['config']??[],'invalid_config'),$this->contract['configFields'],'invalid_config'));
  $config=$this->completeConfig($data,$config,$at);$this->checkRecord($data,$config,$at);
  $make=function()use($title,$data,$config,$who,$at){$id=V::newId();
   $this->run('INSERT INTO growth_workflow_records(tenant_id,module,id,title,data_json,revision,created_at,created_by,updated_at) VALUES(?,?,?,?,?,1,?,?,?)',$this->tenant,$this->module(),$id,$title,V::json((object)$data),$at,$who,$at);
   $w=$this->startWorkflow($id,$config,$who,$at,$this->initialFacts($data,$config,$at));return ['id'=>$id,'state'=>$w['state'],'revision'=>$w['revision']];};
  return $key!==null&&$key!==''?$this->command($this->module().':record',$key,['title'=>$title,'data'=>(object)$data,'config'=>(object)$config],$now,$make):$this->tx($make);
 }
 public function updateRecord(string $id,mixed $input,mixed $expected,string $by,string $now):array{
  V::actor($by);$at=V::iso($now);$i=V::onlyKeys(V::plain($input,'invalid_record'),['title','data'],'invalid_record');$title=V::text($i['title']??null,200,'invalid_record','A title');$data=RecordFields::values($this->schema['fields'],$i['data']??null);
  return $this->tx(function()use($id,$expected,$title,$data,$at){
   $r=$this->record($id);if($r['revision']!==$expected)V::bad('stale_revision','This record changed; reload it.');
   if($this->workflowState($r['id'])!==$this->contract['initialState'])V::bad('invalid_state','The record is fixed once its workflow has started.');
   $this->checkRecord($data,$this->workflowView($r['id'],$at)['config'],$at);
   $this->run('UPDATE growth_workflow_records SET title=?,data_json=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND module=? AND id=?',$title,V::json((object)$data),$at,$this->tenant,$this->module(),$r['id']);
   return ['id'=>$r['id'],'revision'=>$r['revision']+1];
  });
 }
 private function summary(string $id,string $now):array{
  $r=$this->record($id);$w=$this->workflowView($id,$now);
  return ['id'=>$r['id'],'title'=>$r['title']]+(array)$r['data']+['recordRevision'=>$r['revision'],'state'=>$w['state'],'revision'=>$w['revision'],'evidenceCurrent'=>$w['assurance']['evidenceCurrent'],'nextActions'=>array_column($w['nextActions'],'action'),'openFindings'=>count($this->findings(['recordId'=>$id,'open'=>true])),'createdBy'=>$r['createdBy'],'updatedAt'=>$w['updatedAt']];
 }
 public function list(string $now):array{return array_map(fn($r)=>$this->summary($r['id'],$now),$this->all('SELECT id FROM growth_workflow_records WHERE tenant_id=? AND module=? AND erased=0 ORDER BY created_at DESC,rowid DESC LIMIT 200',$this->tenant,$this->module()));}
 public function detail(string $id,string $now):array{$r=$this->record($id);return ['record'=>$r,'workflow'=>$this->workflowDetail($r['id'],$now)];}
 public function exportRecord(string $id,string $now):array{return ['format'=>'growth-'.$this->module().'-v1','exportedAt'=>V::iso($now)]+$this->detail($id,$now);}
 public function erase(string $id,string $by,string $now):array{
  $who=V::actor($by);
  return $this->tx(function()use($id,$who,$now){
   $r=$this->recordRow(Workflow::refId($id,'The record'));if(!$r)V::bad('not_found','Record not found.');if((int)$r['erased'])return ['erased'=>false];
   $data=json_decode($r['data_json'],true)?:[];
   foreach($this->schema['fields'] as $f)if(array_key_exists($f['key'],$data)&&(in_array($f['kind'],['text','textarea','list'],true)||!empty($f['personal'])))$data[$f['key']]=$f['kind']==='list'?['[erased]']:'[erased]';
   $this->run("UPDATE growth_workflow_records SET title='[erased]',data_json=?,erased=1,revision=revision+1 WHERE tenant_id=? AND module=? AND id=?",V::json((object)$data),$this->tenant,$this->module(),$r['id']);
   $this->eraseWorkflow($r['id'],$who,$now);return ['erased'=>true];
  });
 }
 /** The standard handlers of a record-workflow pack (PHP twin of recordWorkflowModule). */
 public static function handlers(callable $store):array{
  $id=fn(array $p)=>(string)($p['id']??'');
  return ['store'=>$store,
   'queries'=>[
    'records'=>fn($c,$p)=>['records'=>$c['store']->list($c['now'])],
    'record'=>fn($c,$p)=>$c['store']->detail($id($p),$c['now']),
    'evidence'=>function($c,$p)use($id){$w=$c['store']->detail($id($p),$c['now'])['workflow'];return ['state'=>$w['state'],'revision'=>$w['revision'],'evidenceCurrent'=>$w['assurance']['evidenceCurrent'],'evidence'=>array_map(fn($e)=>$e+['applied'=>in_array($e['id'],$w['appliedEvidence'],true)],$w['evidence'])];},
    'history'=>fn($c,$p)=>['history'=>$c['store']->detail($id($p),$c['now'])['workflow']['history']],
    'findings'=>fn($c,$p)=>['findings'=>$c['store']->findings(['open'=>($p['open']??'')==='1'])],
    'export'=>fn($c,$p)=>$c['store']->exportRecord($id($p),$c['now']),
   ],
   'commands'=>[
    'create-record'=>fn($c,$b)=>$c['store']->createRecord($b['record']??null,$c['actor'],$c['now'],$b['requestKey']??null),
    'update-record'=>fn($c,$b)=>$c['store']->updateRecord(V::field($b,'recordId'),$b['record']??null,$b['revision']??null,$c['actor'],$c['now']),
   ]+Workflow::commands('recordId')+[
    'erase'=>fn($c,$b)=>$c['store']->erase(V::field($b,'recordId'),$c['actor'],$c['now']),
   ]];
 }
}

/** Exact non-negative integer arithmetic on decimal strings, so PHP matches Node's BigInt without bcmath or GMP. */
final class Exact {
 /** A decimal string times a non-negative int up to 1e9. */
 public static function mul(string $a,int $b):string{
  $out='';$carry=0;for($i=strlen($a)-1;$i>=0;$i--){$p=(int)$a[$i]*$b+$carry;$out=($p%10).$out;$carry=intdiv($p,10);}
  while($carry>0){$out=($carry%10).$out;$carry=intdiv($carry,10);}return ltrim($out,'0')?:'0';
 }
 /** A decimal string plus a non-negative int up to 1e15. */
 public static function add(string $a,int $b):string{
  $out='';$carry=$b;for($i=strlen($a)-1;$i>=0;$i--){$p=(int)$a[$i]+$carry%10;$carry=intdiv($carry,10)+intdiv($p,10);$out=($p%10).$out;}
  while($carry>0){$out=($carry%10).$out;$carry=intdiv($carry,10);}return ltrim($out,'0')?:'0';
 }
 /** A decimal string divided by an int up to 1e12: [quotient string, remainder]. */
 public static function div(string $a,int $d):array{
  $q='';$r=0;for($i=0;$i<strlen($a);$i++){$r=$r*10+(int)$a[$i];$q.=intdiv($r,$d);$r%=$d;}return [ltrim($q,'0')?:'0',$r];
 }
}
