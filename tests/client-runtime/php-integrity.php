<?php
declare(strict_types=1);
register_shutdown_function(function(){if($error=error_get_last())fwrite(STDERR,$error['message']."\n");});
require __DIR__.'/almachaab-app/bootstrap.php';
set_exception_handler(function(Throwable $error){fwrite(STDERR,$error->getMessage()." at ".$error->getLine()."\n");exit(1);});
use Alma\{Db,Orders,Settings,Json,Loyalty,Outbox};
function check(bool $value,string $label):void{if(!$value)throw new RuntimeException('FAIL: '.$label);}
if(($argv[1]??'')==='number'){echo Orders::nextNumber();exit;}
$item=Db::one('SELECT * FROM MenuItem WHERE active=1 LIMIT 1');check((bool)$item,'seed item');Db::exec('UPDATE MenuItem SET stockCount=2,inStock=1 WHERE id=?',[$item['id']]);
$cart=Orders::priceCart([['id'=>$item['id'],'qty'=>50],['id'=>$item['id'],'qty'=>50]]);check(count($cart['clean'])===0,'aggregate stock');
$one=Orders::priceCart([['id'=>$item['id'],'qty'=>1]]);$reserved=Db::tx(fn()=>Orders::reserveStock($one['clean']));check((int)Db::value('SELECT stockCount FROM MenuItem WHERE id=?',[$item['id']])===1,'conditional stock');
Settings::put('loyalty',Json::encode(['enabled'=>true,'pointsPerEuro'=>1,'stampGoal'=>8,'welcomeBonus'=>0]));
$suffix=bin2hex(random_bytes(5));$userId='controlled-user-'.$suffix;$rewardId='controlled-reward-'.$suffix;Db::exec('DROP TRIGGER IF EXISTS reject_loyalty_balance');
$now=Db::now();Db::insert('User',['id'=>$userId,'email'=>$suffix.'@example.test','name'=>'Synthetic','passwordHash'=>'not-a-login','createdAt'=>$now,'updatedAt'=>$now]);
$profile=Loyalty::profile($userId);Db::exec('UPDATE LoyaltyProfile SET points=10 WHERE id=?',[$profile['id']]);
Db::exec("CREATE TRIGGER reject_loyalty_balance BEFORE UPDATE ON LoyaltyProfile BEGIN SELECT RAISE(ABORT,'controlled failure'); END");
try{Loyalty::awardForOrder(['id'=>'controlled-order','number'=>'TEST','userId'=>$userId,'total'=>10]);throw new RuntimeException('fault was hidden');}catch(PDOException $error){}check((int)Db::value('SELECT COUNT(*) FROM LoyaltyTransaction WHERE profileId=?',[$profile['id']])===0,'ledger rollback');
Db::exec('DROP TRIGGER reject_loyalty_balance');$award=Loyalty::awardForOrder(['id'=>'controlled-order','number'=>'TEST','userId'=>$userId,'total'=>10]);check($award['points']===10,'recover award');check(Loyalty::awardForOrder(['id'=>'controlled-order','number'=>'TEST','userId'=>$userId,'total'=>10])===null,'deduplicate award');
Db::exec('UPDATE LoyaltyProfile SET points=10 WHERE id=?',[$profile['id']]);Db::insert('Reward',['id'=>$rewardId,'name'=>'Synthetic','pointsCost'=>10,'active'=>1,'createdAt'=>$now]);
$accepted=0;for($i=0;$i<5;$i++){try{$voucher=Loyalty::redeem($userId,$rewardId);$accepted++;}catch(Throwable $error){}}check($accepted===1,'single redemption');check((int)Db::value('SELECT points FROM LoyaltyProfile WHERE id=?',[$profile['id']])===0,'nonnegative points');
$used=Loyalty::useVoucher($voucher['code']);check($used['status']==='used','voucher used');try{Loyalty::useVoucher($voucher['code']);throw new RuntimeException('duplicate voucher');}catch(Alma\HttpError $error){}
Db::tx(function(){Outbox::enqueue('outcome-created','controlled-order');Outbox::enqueue('outcome-created','controlled-order');});check((int)Db::value("SELECT COUNT(*) FROM Setting WHERE key='outbox:outcome-created:controlled-order'")===1,'durable deduplicated outcome job');
echo Json::encode(['runtime'=>'actual PHP + PDO SQLite','status'=>'PASS','checks'=>['aggregate-stock','conditional-stock','atomic-loyalty','deduplicated-award','single-redemption','nonnegative-balance','durable-outbox']]);
