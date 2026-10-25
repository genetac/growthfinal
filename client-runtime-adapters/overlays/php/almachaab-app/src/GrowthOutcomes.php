<?php
declare(strict_types=1);
namespace Alma;
final class GrowthOutcomes {
 public static function send(array $order,string $kind):array {
  $origin=getenv('GROWTH_OS_OUTCOME_ORIGIN');$token=getenv('GROWTH_OS_OUTCOME_TOKEN');$business=getenv('GROWTH_OS_BUSINESS_ID');
  if(!$origin||!$token||!$business)return ['state'=>'waiting','detail'=>'Configure a scoped outcomes:write API connection.'];
  $parts=parse_url($origin);if(($parts['scheme']??'')!=='https'||!empty($parts['user'])||!empty($parts['pass'])||!empty($parts['query'])||!empty($parts['fragment'])||!in_array($parts['path']??'',['','/'],true))throw new \RuntimeException('Invalid Growth OS origin.');
  if(!preg_match('/^gos_(test|live)\.[^.]+\.([^.]+)$/',$token,$match))throw new \RuntimeException('Invalid scoped API token.');
  $event=hash('sha256',$business.':'.$order['id'].':'.$kind);
  $body=Json::encode(['business_id'=>$business,'receipt'=>['event_type'=>$kind==='paid'?'sale.recorded':($order['type']==='reservation'?'booking.created':'lead.received'),'occurred_at'=>Db::iso(Db::ms($kind==='paid'?($order['paidAt']??$order['createdAt']):$order['createdAt'])),'quantity'=>1,'amount'=>$kind==='paid'?(float)$order['total']:null,'currency'=>getenv('CLIENT_CURRENCY')?:'EUR','source_system'=>'growth-client-runtime','source_event_id'=>$event,'association'=>'unattributed','channel'=>'website','metadata'=>['runtime'=>'php','paymentVerified'=>$kind==='paid']]]);
  $at=(string)time();$nonce=bin2hex(random_bytes(16));$path='/api/v1/outcomes';$signature=hash_hmac('sha256',implode("\n",['v1',$at,$nonce,'POST',$path,hash('sha256',$body)]),$match[2]);
  $curl=curl_init(rtrim($origin,'/').$path);curl_setopt_array($curl,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_HTTPHEADER=>['Content-Type: application/json','Authorization: Bearer '.$token,'Idempotency-Key: client-outcome-'.$event,'x-growthos-timestamp: '.$at,'x-growthos-nonce: '.$nonce,'x-growthos-signature: v1='.$signature],CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_TIMEOUT=>15]);
  $response=curl_exec($curl);$status=(int)curl_getinfo($curl,CURLINFO_RESPONSE_CODE);curl_close($curl);$result=json_decode($response?:'{}',true);if(($result['error']['code']??'')==='operation_review_required')return ['state'=>'uncertain','detail'=>'Growth OS needs reconciliation of the original key.'];if($status<200||$status>=300||$response===false)throw new \RuntimeException('Growth OS outcome delivery failed.');if(empty($result['data']['id']))return ['state'=>'uncertain','detail'=>'No usable API outcome receipt. Review before replay.'];return ['state'=>'complete','receiptId'=>$result['data']['id'],'recorded'=>true];
 }
}
