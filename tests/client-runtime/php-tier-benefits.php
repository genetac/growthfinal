<?php
/**
 * Tier benefits and staff tier overrides (Phase 6) on the real PHP kit classes and native PDO SQLite. Copy into a fresh extracted
 * PHP kit root (with the engine files) and run `php -f php-tier-benefits.php`.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{Invariants, Runtime, Units};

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

$dir = sys_get_temp_dir() . '/php-tierben-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
Db::insert('MenuItem', ['id' => 'm-food', 'categoryId' => $cat, 'name' => 'Hummus su duona', 'price' => 5.0]);
Db::insert('User', ['id' => 'u1', 'email' => 'ana@example.lt', 'name' => 'Ana', 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
$order = function (string $id, int $qty) {
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Ana', 'phone' => '', 'email' => 'ana@example.lt',
        'itemsJson' => json_encode([['id' => 'm-food', 'name' => 'Hummus su duona', 'price' => 5.0, 'qty' => $qty]]), 'total' => 5.0 * $qty, 'paymentStatus' => 'paid', 'userId' => 'u1', 'marketingConsent' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
    return Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]));
};
$pts = fn() => Loyalty::memberView('u1')['profile']['points'];

// ---- settings: each benefit is its own switch; staff cannot change them ------------------------------------------------
$tiers = [['name' => 'Sidabrinis', 'threshold' => 20, 'boostPct' => 10, 'thankYou' => 10], ['name' => 'Auksinis', 'threshold' => 100, 'boostPct' => 25, 'thankYou' => 50]];
throws(fn() => Runtime::saveTierSettings(['enabled' => true, 'tiers' => $tiers, 'benefits' => ['boost' => true]], 'staff1', 'staff'), '/savininkas/', 'staff cannot change benefits');
throws(fn() => Runtime::saveTierSettings(['enabled' => true, 'tiers' => [['name' => 'Sidabrinis', 'threshold' => 20, 'boostPct' => 150]]], 'owner', 'owner'), '/0–100/', 'a boost above 100% is refused');
Runtime::saveTierSettings(['enabled' => true, 'basis' => 'spend', 'downgrade' => 'immediate', 'tiers' => $tiers, 'benefits' => ['boost' => true, 'tierRewards' => true, 'thankYou' => true]], 'owner', 'owner');
same(Runtime::engine()->config(Runtime::POINTS_PROGRAM)['ladder']['benefits'], ['boost' => true, 'tierRewards' => true, 'thankYou' => true], 'the three benefits are live');
$checks[] = 'settings: three separate benefit switches, owner only, boost 0–100%';

// ---- boost and thank-you ---------------------------------------------------------------------------------------------
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$order('o1', 5);
same(Loyalty::memberView('u1')['tier']['name'], 'Sidabrinis', '25 € reaches Silver');
same($pts(), 25 + 10, 'order points and the Silver thank-you (no boost on the order that reached the tier)');
$order('o2', 2);
same($pts(), 35 + 10 + 1, 'Silver +10% on the next order');
same(Loyalty::memberView('u1')['tier']['boostPct'], 10, 'the member sees the benefit');
$checks[] = 'boost and thank-you: the boost follows the tier held when the order comes in; the thank-you is paid once on reaching the tier';

// ---- tier-only reward ------------------------------------------------------------------------------------------------
Db::insert('Reward', ['id' => 'chef', 'name' => 'Šefo stalas', 'description' => '', 'pointsCost' => 20, 'active' => 1, 'sortOrder' => 9, 'createdAt' => Db::now()]);
throws(fn() => Runtime::setRewardTier('chef', 'tier-2', 'staff'), '/savininkas/', 'staff cannot make a reward tier-only');
Runtime::setRewardTier('chef', 'tier-2', 'owner');
$r = array_values(array_filter(Loyalty::memberView('u1')['rewards'], fn($x) => $x['id'] === 'chef'))[0];
same([$r['affordable'], $r['lockedReason']], [false, 'Nuo lygio „Auksinis“'], 'shown locked with the level it needs');
throws(fn() => Loyalty::redeem('u1', 'chef'), '/aukštesnio lygio/', 'the server refuses it below Gold');
$checks[] = 'tier-only rewards: shown locked to lower tiers and refused by the server';

// ---- staff override with approval -------------------------------------------------------------------------------------
$contact = Loyalty::contactForUser('u1')['id'];
$acct = null; foreach (Runtime::engine()->accountsOfSubject($contact) as $a) if ($a['programKey'] === 'points') $acct = $a;
$until = Units::iso(Units::ms(Units::now()) + 30 * 86_400_000);
$req = Runtime::tiers()->requestOverride($acct['id'], 'tier-2', $until, 'Renginio vedėja', 'staff1', Units::now());
same(Runtime::engine()->decideRequest($req['approval']['id'], ['by' => 'staff1', 'approve' => true, 'now' => Units::now(), 'role' => 'staff'])['ok'], false, 'not approved by the person who asked');
same(Runtime::engine()->decideRequest($req['approval']['id'], ['by' => 'owner', 'approve' => true, 'now' => Units::now(), 'role' => 'owner'])['ok'], true, 'approved by the owner');
$v = Loyalty::memberView('u1');
same([$v['tier']['name'], $v['tier']['overrideUntil'] !== null], ['Auksinis', true], 'the member holds Gold until the date');
$voucher = Loyalty::redeem('u1', 'chef');
check($voucher['code'] !== '', 'the Gold reward can now be redeemed');
$thanks = (int) Db::value("SELECT COUNT(*) FROM eng_entries WHERE key LIKE 'thanks:%tier-2'");
same($thanks, 0, 'no thank-you for a level given by hand');
check(Runtime::tiers()->cancelOverride($req['override']['id'], 'owner', Units::now()), 'the owner can end it early');
same(Loyalty::memberView('u1')['tier']['name'], 'Sidabrinis', 'then the earned tier counts again');
$checks[] = 'override: approved by someone else; raises the tier until the date; no thank-you; can be ended early';

// ---- refunds and switching a benefit off --------------------------------------------------------------------------------
$before = $pts();
Loyalty::refundOrder('o2', 10, 'R-1', 'staff');
same($before - $pts(), 10 + 1, 'a full refund of the boosted order takes the boost back too');
Runtime::saveTierSettings(['benefits' => ['boost' => false, 'tierRewards' => true, 'thankYou' => true]], 'owner', 'owner');
$before = $pts();
$order('o3', 2);
same($pts() - $before, 10, 'with the boost switched off only the order points are earned');
foreach (Db::all('SELECT id, program_id FROM eng_accounts') as $a) same(Invariants::checkAccount(Runtime::engine()->history($a['id']) + ['shortfall' => Runtime::engine()->config($a['program_id'])['shortfall']]), [], 'books balance');
$checks[] = 'refunds take the boost back; switching the boost off stops it; books balance';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
