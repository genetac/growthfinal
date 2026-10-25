<?php
declare(strict_types=1);
namespace Alma;
// Controlled stream boundary, including simulated TLS. This is not a live SMTP
// or certificate test; it executes the shipped SMTP state machine unchanged.
final class Config {public static function siteUrl():string{return 'https://client.example.test';}}
$responses=[];$writes=[];
function stream_socket_client(...$args){return \fopen('php://temp','w+');}
function stream_set_timeout(...$args):bool{return true;}
function stream_socket_enable_crypto(...$args):bool{return true;}
function fgets(...$args):string|false{global $responses;return array_shift($responses)??false;}
function fwrite($stream,string $line):int{global $writes;$writes[]=$line;return strlen($line);}
require __DIR__.'/almachaab-app/src/Smtp.php';
function check(bool $value,string $label):void{if(!$value)throw new \RuntimeException('FAIL: '.$label);}
function responses(?string $accepted):void{global $responses,$writes;$writes=[];$responses=["220 hello\r\n","250 STARTTLS\r\n","220 ready\r\n","250 hello\r\n","334 username\r\n","334 password\r\n","235 logged in\r\n","250 sender\r\n","250 recipient\r\n","354 body\r\n"];if($accepted!==null)$responses[]=$accepted;}
$smtp=new Smtp('smtp.example.test',587,false,'synthetic','synthetic');responses("250 accepted\r\n");$receipt=$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','<p>Fixture</p>');
check(str_starts_with($receipt['receiptId'],'<')&&str_contains(implode('',$writes),'Message-ID: '.$receipt['receiptId']),'accepted after DATA; lost QUIT remains accepted with matching receipt');
responses(null);try{$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','Fixture');throw new \RuntimeException('Expected unknown acceptance');}catch(SmtpFailure $e){check($e->deliveryState==='uncertain','lost DATA acceptance is uncertain');}
responses("451 temporary\r\n");try{$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','Fixture');throw new \RuntimeException('Expected temporary rejection');}catch(SmtpFailure $e){check($e->deliveryState==='pending','explicit temporary rejection safely retries');}
responses("550 rejected\r\n");try{$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','Fixture');throw new \RuntimeException('Expected hard rejection');}catch(SmtpFailure $e){check($e->deliveryState==='failed','permanent rejection stops');}
responses("garbled response\r\n");try{$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','Fixture');throw new \RuntimeException('Expected malformed acceptance');}catch(SmtpFailure $e){check($e->deliveryState==='uncertain','malformed acceptance is never safe to retry');}
$responses=[];try{$smtp->send('from@example.test','Synthetic','to@example.test','Fixture','Fixture');throw new \RuntimeException('Expected pre-send failure');}catch(SmtpFailure $e){check($e->deliveryState==='pending','state resets between send calls');}
echo json_encode(['runtime'=>'actual PHP; controlled SMTP stream boundary, no live network','status'=>'PASS','checks'=>['accepted DATA / lost QUIT','matching Message-ID','lost acceptance uncertain','4xx retry','5xx stop','send state reset','malformed acceptance uncertain']])."\n";
