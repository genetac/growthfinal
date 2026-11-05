<?php
declare(strict_types=1);
namespace Alma\Growth\Packs\AdCampaigns;
use Alma\Growth\{Money,ScopedStore,V};

/** Advertising plans (PHP twin of ../store.ts and ../api.ts): owner-approved monthly budgets, "live" only with the platform's
 * campaign ID, spend entered from platform reports. Nothing is launched from here. */
final class Store extends ScopedStore {
 private const PLATFORMS=['google-ads','meta-ads','microsoft-ads','tiktok-ads','other'];
 private const FLOW=['draft'=>['approved'],'approved'=>['live','draft'],'live'=>['paused','ended'],'paused'=>['live','ended'],'ended'=>[]];
 public function migrate():void{
  $this->migrateKernel();
  $this->db->exec("CREATE TABLE IF NOT EXISTS ad_campaigns (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, platform TEXT NOT NULL, objective TEXT NOT NULL, audience TEXT, landing_page TEXT, currency TEXT NOT NULL,
    monthly_budget_minor INTEGER NOT NULL, starts_on TEXT, ends_on TEXT, state TEXT NOT NULL, provider_campaign_id TEXT, approved_by TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS ad_spend (tenant_id TEXT NOT NULL, id TEXT NOT NULL, campaign_id TEXT NOT NULL, on_date TEXT NOT NULL, spend_minor INTEGER NOT NULL, impressions INTEGER, clicks INTEGER, conversions INTEGER, source TEXT NOT NULL, recorded_at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,campaign_id,on_date,source));
   CREATE TABLE IF NOT EXISTS ad_events (tenant_id TEXT NOT NULL, id TEXT NOT NULL, campaign_id TEXT NOT NULL, event TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));");
  self::appendOnly($this->db,'ad_spend');self::appendOnly($this->db,'ad_events');
 }
 private function event(string $id,string $event,string $by,string $at,?string $detail=null):void{$this->run('INSERT INTO ad_events(tenant_id,id,campaign_id,event,detail,at,by_actor) VALUES(?,?,?,?,?,?,?)',$this->tenant,V::newId(),$id,$event,$detail,$at,$by);}
 private function row(string $id):array{$r=$this->get('SELECT * FROM ad_campaigns WHERE tenant_id=? AND id=?',$this->tenant,$id);if(!$r)V::bad('not_found','Campaign not found.');return $r;}
 public function saveDraft(string $campaignId,mixed $input,mixed $expected,string $by,string $now):array{
  V::id($campaignId);$who=V::actor($by);$at=V::iso($now);$c=V::onlyKeys(V::plain($input,'invalid_campaign'),['name','platform','objective','audience','landingPage','currency','monthlyBudgetMinor','startsOn','endsOn'],'invalid_campaign');
  foreach(['startsOn','endsOn'] as $k)if(array_key_exists($k,$c)&&$c[$k]!==''&&!V::isDate($c[$k]))V::bad('invalid_campaign',$k.' must be a date.');
  if(V::truthy($c['startsOn']??null)&&V::truthy($c['endsOn']??null)&&V::str($c['endsOn'])<V::str($c['startsOn']))V::bad('invalid_campaign','The end is before the start.');
  $v=[V::text($c['name']??null,120,'invalid_campaign','Name'),V::oneOf($c['platform']??null,self::PLATFORMS,'invalid_campaign','Platform'),V::text($c['objective']??null,200,'invalid_campaign','Objective'),V::optionalText($c['audience']??null,1000),V::optionalText($c['landingPage']??null,300),Money::currency($c['currency']??null),Money::minor($c['monthlyBudgetMinor']??null,'Monthly budget',1),V::truthy($c['startsOn']??null)?$c['startsOn']:null,V::truthy($c['endsOn']??null)?$c['endsOn']:null];
  return $this->tx(function()use($campaignId,$expected,$v,$who,$at){
   $old=$this->get('SELECT revision,state FROM ad_campaigns WHERE tenant_id=? AND id=?',$this->tenant,$campaignId);if(($old?(int)$old['revision']:0)!==$expected)V::bad('stale_revision','The campaign changed; reload.');
   if($old&&$old['state']!=='draft')V::bad('invalid_state','Move the campaign back to draft before changing it; approval must then be given again.');
   if($old)$this->run('UPDATE ad_campaigns SET name=?,platform=?,objective=?,audience=?,landing_page=?,currency=?,monthly_budget_minor=?,starts_on=?,ends_on=?,revision=revision+1 WHERE tenant_id=? AND id=?',...[...$v,$this->tenant,$campaignId]);
   else $this->run("INSERT INTO ad_campaigns(tenant_id,id,name,platform,objective,audience,landing_page,currency,monthly_budget_minor,starts_on,ends_on,state,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,'draft',1)",...[$this->tenant,$campaignId,...$v]);
   $this->event($campaignId,$old?'edited':'drafted',$who,$at);return ['id'=>$campaignId,'revision'=>$expected+1];
  });
 }
 /** Owner approval of the budget; going live needs the platform's campaign ID so spend can be matched. */
 public function move(string $campaignId,string $state,mixed $expected,string $by,string $now,bool $owner,mixed $providerCampaignId=null):array{
  $who=V::actor($by);$at=V::iso($now);
  return $this->tx(function()use($campaignId,$state,$expected,$who,$at,$owner,$providerCampaignId){
   $r=$this->row($campaignId);if((int)$r['revision']!==$expected)V::bad('stale_revision','The campaign changed; reload.');
   if(!in_array($state,self::FLOW[$r['state']]??[],true))V::bad('invalid_state',"A campaign cannot move from {$r['state']} to $state.");
   if(in_array($state,['approved','live'],true)&&!$owner)V::bad('forbidden','Only the owner approves budgets and live campaigns.');
   $pid=$r['provider_campaign_id']?:null;if($state==='live')$pid=V::text($providerCampaignId??$pid,80,'invalid_state','The ad platform campaign ID');
   $this->run("UPDATE ad_campaigns SET state=?,provider_campaign_id=?,approved_by=CASE WHEN ?='approved' THEN ? WHEN ?='draft' THEN NULL ELSE approved_by END,revision=revision+1 WHERE tenant_id=? AND id=?",$state,$pid,$state,$who,$state,$this->tenant,$campaignId);
   $this->event($campaignId,$state,$who,$at,$state==='approved'?'budget '.$r['monthly_budget_minor'].' '.$r['currency']:$pid);return ['state'=>$state,'revision'=>$expected+1];
  });
 }
 /** Daily spend from the platform report; conversions are optional and blank means unknown. A report line is recorded once. */
 public function recordSpend(array $in,string $by,string $now):array{
  $who=V::actor($by);$at=V::iso($now);$on=$in['onDate']??null;if(!V::isDate($on))V::bad('invalid_spend','The date is invalid.');$spend=Money::minor($in['spendMinor']??null,'Spend');$source=V::text($in['source']??null,200,'invalid_spend','Source');
  $opt=fn(mixed $v,string $l)=>$v===null||$v===''?null:V::whole($v,0,1e12,'invalid_spend',$l);
  return $this->tx(function()use($in,$on,$spend,$source,$opt,$at,$who){
   $r=$this->row(V::id($in['campaignId']??null));if(!in_array($r['state'],['live','paused','ended'],true))V::bad('invalid_state','Spend can only be recorded for a campaign that ran.');
   if($this->get('SELECT 1 FROM ad_spend WHERE tenant_id=? AND campaign_id=? AND on_date=? AND source=?',$this->tenant,$in['campaignId'],$on,$source))V::bad('conflict','That report line was already recorded.');
   $this->run('INSERT INTO ad_spend(tenant_id,id,campaign_id,on_date,spend_minor,impressions,clicks,conversions,source,recorded_at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',$this->tenant,V::newId(),$in['campaignId'],$on,$spend,$opt($in['impressions']??null,'Impressions'),$opt($in['clicks']??null,'Clicks'),$opt($in['conversions']??null,'Conversions'),$source,$at,$who);
   return $this->monthStatus($in['campaignId'],substr($on,0,7));
  });
 }
 private function monthStatus(string $id,string $month):array{
  $r=$this->row($id);$s=$this->get('SELECT coalesce(sum(spend_minor),0) spend,coalesce(sum(conversions),0) conv,count(conversions) known,count(*) rows FROM ad_spend WHERE tenant_id=? AND campaign_id=? AND substr(on_date,1,7)=?',$this->tenant,$id,$month);
  $known=(int)$s['rows']>0&&(int)$s['known']===(int)$s['rows'];$spend=(int)$s['spend'];$conv=(int)$s['conv'];
  return ['month'=>$month,'spendMinor'=>$spend,'budgetMinor'=>(int)$r['monthly_budget_minor'],'currency'=>$r['currency'],'overBudget'=>$spend>(int)$r['monthly_budget_minor'],'conversions'=>$known?$conv:null,'costPerConversionMinor'=>$known&&$conv>0?(int)floor($spend/$conv+0.5):null];
 }
 public function list(string $month):array{if(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/',$month)!==1)V::bad('invalid_request','Use a YYYY-MM month.');
  return array_map(fn($r)=>['id'=>$r['id'],'name'=>$r['name'],'platform'=>$r['platform'],'state'=>$r['state'],'providerCampaignId'=>$r['provider_campaign_id']?:null,'revision'=>(int)$r['revision']]+$this->monthStatus($r['id'],$month),$this->all('SELECT * FROM ad_campaigns WHERE tenant_id=? ORDER BY state,name',$this->tenant));}
 public function history(string $id):array{$this->row($id);return array_map(fn($e)=>['event'=>$e['event'],'detail'=>$e['detail']?:null,'at'=>$e['at'],'by'=>$e['by_actor']],$this->all('SELECT event,detail,at,by_actor FROM ad_events WHERE tenant_id=? AND campaign_id=? ORDER BY at,rowid',$this->tenant,$id));}
}
return ['store'=>fn(\PDO $db,string $tenant)=>new Store($db,$tenant),
 'queries'=>['list'=>fn($c,$p)=>['campaigns'=>$c['store']->list(($p['month']??'')?:substr($c['now'],0,7))],'history'=>fn($c,$p)=>['events'=>$c['store']->history((string)($p['id']??''))]],
 'commands'=>[
  'save-draft'=>fn($c,$b)=>$c['store']->saveDraft(V::field($b,'id'),$b['campaign']??null,$b['revision']??null,$c['actor'],$c['now']),
  'move'=>fn($c,$b)=>$c['store']->move(V::field($b,'id'),V::field($b,'state'),$b['revision']??null,$c['actor'],$c['now'],$c['owner'],$b['providerCampaignId']??null),
  'record-spend'=>function($c,$b){unset($b['action']);return $c['store']->recordSpend($b,$c['actor'],$c['now']);},
 ]];
