<?php
declare(strict_types=1);
namespace Alma\Growth;

/** Provider callback signatures, compared in constant time. Mirrors client-runtime-adapters/kernel/node/signatures.ts. */
final class Signatures {
 /** Twilio: base64 HMAC-SHA1 of the exact public URL followed by POST params sorted by name (name+value). */
 public static function twilio(string $url,array $params,?string $signature,string $authToken):bool{
  if(!$signature||$authToken==='')return false;$keys=array_map('strval',array_keys($params));sort($keys,SORT_STRING);
  $data=$url;foreach($keys as $k)$data.=$k.$params[$k];
  return hash_equals(base64_encode(hash_hmac('sha1',$data,$authToken,true)),$signature);
 }
 /** Generic "sha256=<hex>" HMAC of a raw body, as used for signed inbound webhooks. */
 public static function hmacSha256(string $raw,?string $header,string $secret):bool{
  if(!$header||$secret===''||!str_starts_with($header,'sha256='))return false;return hash_equals(self::signHmacSha256($raw,$secret),$header);
 }
 public static function signHmacSha256(string $raw,string $secret):string{return 'sha256='.hash_hmac('sha256',$raw,$secret);}
}
