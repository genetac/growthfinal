<?php
/**
 * Tiers (VALUE-TIERS-3) and referrals (VALUE-REFER-4) on the real PHP kit classes and native PDO SQLite. Copy into a fresh
 * extracted PHP kit root (with the engine files) and run `php -f php-tiers-referrals.php`. Creates its own database from the seed.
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
function throws(callable $fn, string $pattern, string $label): void
{
    try { $fn(); } catch (Throwable $e) { if (preg_match($pattern, $e->getMessage())) return; throw new RuntimeException("FAIL: $label — wrong error: " . $e->getMessage()); }
    throw new RuntimeException("FAIL: $label — nothing was refused");
}

$dir = sys_get_temp_dir() . '/php-tiers-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$ms = fn(string $iso) => Units::ms($iso);
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
Db::insert('MenuItem', ['id' => 'm-food', 'categoryId' => $cat, 'name' => 'Hummus su duona', 'price' => 6.25]);
$user = fn(string $id, string $email, string $name) => Db::insert('User', ['id' => $id, 'email' => $email, 'name' => $name, 'phone' => '', 'createdAt' => $ms('2026-01-01T10:00:00Z'), 'updatedAt' => $ms('2026-01-01T10:00:00Z')]);
$order = function (string $id, string $userId, string $email, float $total, int $qty) use ($ms) {
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'x', 'phone' => '', 'email' => $email,
        'itemsJson' => json_encode([['id' => 'm-food', 'name' => 'Hummus su duona', 'price' => 6.25, 'qty' => $qty]]), 'total' => $total, 'paymentStatus' => 'paid', 'userId' => $userId, 'marketingConsent' => 0,
        'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
    return Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]);
};
$points = fn(string $userId) => (int) Db::value("SELECT balance FROM eng_accounts a JOIN eng_contacts c ON c.id = a.subject_id WHERE c.user_id = ? AND a.program_id = ?", [$userId, Runtime::POINTS_PROGRAM]);

// ---- settings: owner only, in euros ----------------------------------------------------------------------------------
throws(fn() => Runtime::saveTierSettings(['enabled' => true], 'staff1', 'staff'), '/savininkas/', 'staff cannot change tiers');
throws(fn() => Runtime::saveTierSettings(['enabled' => true, 'tiers' => [['name' => 'Auksinis', 'threshold' => 50], ['name' => 'Sidabrinis', 'threshold' => 40]]], 'owner', 'owner'), '/daugiau/', 'each tier needs more than the one before');
throws(fn() => Runtime::saveTierSettings(['enabled' => true, 'tiers' => array_fill(0, 5, ['name' => 'Lygis', 'threshold' => 10])], 'owner', 'owner'), '/1–4/', 'at most 4 tiers');
throws(fn() => Runtime::saveReferralSettings(['enabled' => true, 'referrerAward' => 0, 'refereeAward' => 0], 'owner', 'owner'), '/Bent viena/', 'someone must receive something');
Runtime::saveTierSettings(['enabled' => true, 'basis' => 'spend', 'tiers' => [['name' => 'Sidabrinis', 'threshold' => 20], ['name' => 'Auksinis', 'threshold' => 100]]], 'owner', 'owner');
Runtime::saveReferralSettings(['enabled' => true, 'referrerAward' => 30, 'refereeAward' => 10, 'minEuro' => 5, 'lapseDays' => 60], 'owner', 'owner');
same(Runtime::engine()->config(Runtime::POINTS_PROGRAM)['ladder']['tiers'][0]['threshold'], 2000, 'euros are stored as cents');
same(Runtime::engine()->config(Runtime::POINTS_PROGRAM)['referral']['minAmountMinor'], 500, 'the minimum first order in cents');
$checks[] = 'settings: owner only; up to 4 rising tiers; thresholds entered in euros';

// ---- a tier from spend, shown with what is missing ---------------------------------------------------------------------
$user('u7', 'vika@example.lt', 'Vika'); $user('u8', 'tomas@example.lt', 'Tomas'); $user('u9', 'ieva@example.lt', 'Ieva');
Loyalty::enrolMember('u7', ['consent' => true, 'adultConfirmed' => true]);
Loyalty::awardForOrder($order('t1', 'u7', 'vika@example.lt', 25, 4));
$v = Loyalty::memberView('u7');
same($v['tier']['name'], 'Sidabrinis', 'spend of 25 € reaches the first tier');
same($v['tier']['next'], ['name' => 'Auksinis', 'missing' => '75 €'], 'what is missing for the next tier');
same(count($v['tier']['levels']), 2, 'the member sees every level');
$checks[] = 'tiers: the member moves up from spend and sees what is missing';

// ---- a referral pays each side once and is taken back on refund ------------------------------------------------------
$code = $v['referral']['code'];
check((bool) preg_match('/^ALM[2-9A-Z]{5}$/', $code), 'the member has a code to share');
same(Loyalty::memberView('u7')['referral']['code'], $code, 'one code per member');
$before7 = $points('u7');
$j = Loyalty::enrolMember('u8', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => ' ' . strtolower($code)]);
same($j['referral'], ['ok' => true, 'state' => 'joined'], 'a new customer joins with the code');
$t2 = $order('t2', 'u8', 'tomas@example.lt', 12.5, 2);
Loyalty::awardForOrder($t2);
Loyalty::awardForOrder($t2);
same($points('u7') - $before7, 30, 'the member who shared the code is paid once');
same($points('u8'), 12 + 10, 'the new customer gets the order points and the welcome points');
$r = Loyalty::reverseForOrder('t2', 'staff');
same($r['referralsReversed'], 1, 'refunding the first order reverses the referral');
same($points('u7'), $before7, 'and takes the referral points back');
same(Loyalty::enrolMember('u7', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => $code])['referral']['state'], 'blocked', 'nobody refers themselves');
same(Loyalty::enrolMember('u9', ['consent' => true, 'adultConfirmed' => true, 'referralCode' => 'NOPE2345'])['referral'], ['ok' => false, 'refusal' => 'unknown_code'], 'an unknown code is reported');
check(Loyalty::memberView('u9')['enrolled'] === true, 'a wrong code does not stop the joining');
$checks[] = 'referrals: one code per member; each side paid once; refunded first order takes it back; self-referral blocked; a wrong code never blocks joining';

// ---- nightly job and switching off ------------------------------------------------------------------------------------
$rec = Alma\Api\LoyaltyApi::reconcile();
check(isset($rec['tiers']['evaluated'], $rec['referralsLapsed']), 'the reconcile job evaluates tiers and lapses referrals');
Runtime::saveReferralSettings(['enabled' => false], 'owner', 'owner');
same(Loyalty::memberView('u7')['referral'], null, 'switched off: no code is shown');
Runtime::saveTierSettings(['enabled' => false], 'owner', 'owner');
same(Loyalty::memberView('u7')['tier'], null, 'switched off: no tier is shown');
$checks[] = 'nightly job runs tiers and referrals; switching either off hides it from members';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
