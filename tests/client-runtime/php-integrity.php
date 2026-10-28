<?php
// Loyalty checks moved to php-engagement.php when loyalty moved onto the engagement ledger (the old LoyaltyProfile tables are no longer written).
declare(strict_types=1);
register_shutdown_function(function(){if($error=error_get_last())fwrite(STDERR,$error['message']."\n");});
require __DIR__.'/almachaab-app/bootstrap.php';
set_exception_handler(function(Throwable $error){fwrite(STDERR,$error->getMessage()." at ".$error->getLine()."\n");exit(1);});
use Alma\{Db,Orders,Settings,Json,Outbox};
function check(bool $value,string $label):void{if(!$value)throw new RuntimeException('FAIL: '.$label);}
if(($argv[1]??'')==='number'){echo Orders::nextNumber();exit;}
$item=Db::one('SELECT * FROM MenuItem WHERE active=1 LIMIT 1');check((bool)$item,'seed item');Db::exec('UPDATE MenuItem SET stockCount=2,inStock=1 WHERE id=?',[$item['id']]);
$cart=Orders::priceCart([['id'=>$item['id'],'qty'=>50],['id'=>$item['id'],'qty'=>50]]);check(count($cart['clean'])===0,'aggregate stock');
$one=Orders::priceCart([['id'=>$item['id'],'qty'=>1]]);$reserved=Db::tx(fn()=>Orders::reserveStock($one['clean']));check((int)Db::value('SELECT stockCount FROM MenuItem WHERE id=?',[$item['id']])===1,'conditional stock');
Db::tx(function(){Outbox::enqueue('outcome-created','controlled-order');Outbox::enqueue('outcome-created','controlled-order');});check((int)Db::value("SELECT COUNT(*) FROM Setting WHERE key='outbox:outcome-created:controlled-order'")===1,'durable deduplicated outcome job');
echo Json::encode(['runtime'=>'actual PHP + PDO SQLite','status'=>'PASS','checks'=>['aggregate-stock','conditional-stock','durable-outbox']]);
