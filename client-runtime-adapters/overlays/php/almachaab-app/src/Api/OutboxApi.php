<?php
declare(strict_types=1);
namespace Alma\Api;
use Alma\{Auth,Http,Outbox,Orders};
final class OutboxApi {
 public static function get():void {Auth::require('orders');Http::ok(['jobs'=>Outbox::listing()]);}
 public static function post():void {
  Auth::require('orders');$body=Http::json(false,4096);
  if(!empty($body['action'])){$identity=Auth::state();Outbox::resolve((string)($body['key']??''),(string)$body['action'],(string)($body['note']??''),(string)($body['effectId']??''),(string)($identity['staffId']??'owner'));Http::ok(['ok'=>true]);}
  Http::ok(['effects'=>Outbox::drain(10),'expired'=>Orders::expireUnpaidInventory()]);
 }
}
