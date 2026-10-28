<?php
/**
 * Releasing and cancelling blocked referrals (Phase 7) on the real PHP kit classes and native PDO SQLite. Copy into a fresh
 * extracted PHP kit root (with the engine files) and run `php -f php-referral-release.php`.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{Runtime, Units};

define('ALMA_APP_DIR', __DIR__ . '/almachaab-app');
spl_autoload_register(function (string $class) {
    if (!str_starts_with($class, 'Alma\\')) return;
    $f = ALMA_APP_DIR . '/src/' . str_replace('\\', '/', substr($class, 5)) . '.php';
    if (is_file($f)) require $f;
});
set_exception_handler(function (Throwable $e) { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . ' at ' . basename($e->getFile()) . ':' . $e->getLine() . "\n"); exit(1); });
function check(bool $ok, string $label): void { if (!$ok) throw new RuntimeException('FAIL: ' . $label); }
function same(mixed $a, mixed $b, string $label): void { if ($a !== $b) throw new RuntimeException("FAIL: $label — expected " . json_encode($b) . ' got ' . json_encode($a)); }

$dir = sys_get_temp_dir() . '/php-release-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
Db::insert('MenuItem', ['id' => 'm-food', 'categoryId' => $cat, 'name' => 'Hummus su duona', 'price' => 6.25]);
foreach ([['u1', 'jonaitis@example.lt', 'Jonas'], ['u2', 'Jonaitis+ona@example.lt', 'Ona'], ['u3', 'brolis@example.lt', 'Brolis']] as [$id, $e, $n]) Db::insert('User', ['id' => $id, 'email' => $e, 'name' => $n, 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Runtime::saveReferralSettings(['enabled' => true, 'referrerAward' => 30, 'refereeAward' => 10, 'minEuro' => 5, 'lapseDays' => 60, 'releasable' => ['same_email']], 'owner', 'owner');
same(Runtime::engine()->config(Runtime::POINTS_PROGRAM)['referral']['releasable'], ['same_email'], 'the owner chose which blocks may be released');
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$code = Loyalty::memberView('u1')['referral']['code'];
$j = Loyalty::enrolMember('u2', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => $code]);
same($j['referral']['state'], 'blocked', 'a shared mailbox is blocked at first');
Db::insert('Order', ['id' => 'o1', 'number' => 'AC-1', 'trackToken' => 't1', 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Ona', 'phone' => '', 'email' => 'jonaitis+ona@example.lt',
    'itemsJson' => json_encode([['id' => 'm-food', 'name' => 'Hummus su duona', 'price' => 6.25, 'qty' => 2]]), 'total' => 12.5, 'paymentStatus' => 'paid', 'userId' => 'u2', 'marketingConsent' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', ['o1']));
same(Loyalty::memberView('u1')['profile']['points'], 0, 'nothing is paid while blocked');
$ref = Runtime::referrals()->list()[0];
$rq = Runtime::referrals()->requestRelease($ref['id'], 'staff1', 'Married couple sharing one mailbox', Units::now());
check($rq['ok'] && !$rq['replayed'], 'staff ask to release it');
same(Runtime::engine()->decideRequest($rq['approval']['id'], ['by' => 'staff1', 'approve' => true, 'now' => Units::now(), 'role' => 'staff'])['ok'], false, 'not approved by the person who asked');
same(Runtime::engine()->decideRequest($rq['approval']['id'], ['by' => 'owner', 'approve' => true, 'now' => Units::now(), 'role' => 'owner'])['ok'], true, 'approved by the owner');
same(Runtime::referrals()->get($ref['id'])['state'], 'rewarded', 'the order made while blocked qualifies it at once');
same(Loyalty::memberView('u1')['profile']['points'], 30, 'the member who shared the code is paid');
$checks[] = 'release: a shared-mailbox referral is released by another person and paid for the order made while it was blocked';

$j3 = Loyalty::enrolMember('u3', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => Loyalty::memberView('u2')['referral']['code']]);
same($j3['referral']['state'], 'joined', 'a clean referral');
check(Runtime::referrals()->cancel(array_values(array_filter(Runtime::referrals()->list(), fn($x) => $x['state'] === 'joined'))[0]['id'], 'staff1', 'Entered by mistake', Units::now()), 'an unpaid referral can be cancelled with a reason');
same(count(array_filter(Runtime::referrals()->list(), fn($x) => $x['state'] === 'cancelled')), 1, 'and stays on record as cancelled');
$self = Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => $code]);
$selfRow = array_values(array_filter(Runtime::referrals()->list(), fn($x) => in_array('self_referral', $x['flags'], true)))[0];
same(Runtime::referrals()->requestRelease($selfRow['id'], 'owner', 'please count it', Units::now()), ['ok' => false, 'refusal' => 'never_releasable'], 'using one\'s own code is never released');
$checks[] = 'cancel and limits: unpaid referrals are cancelled with a reason; self-referral can never be released';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
