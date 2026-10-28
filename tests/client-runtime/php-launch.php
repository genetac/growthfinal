<?php
/**
 * Owner controls (plan Phase 10): launch checklist, health view, sample transaction simulator and the owner's liability
 * estimate, on the real PHP kit classes and native PDO SQLite. Copy into a fresh extracted PHP kit root (with the engine
 * files) and run `php -f php-launch.php`. Creates its own database from the seed; nothing is sent.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{Launch, Runtime, Units};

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
$item = fn(array $list, string $key) => array_values(array_filter($list, fn($i) => $i['key'] === $key))[0];

$dir = sys_get_temp_dir() . '/php-launch-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '', 'app_secret_key' => bin2hex(random_bytes(32)), 'site_url' => 'https://client.example']);
$checks = [];

// ---- checklist before launch -----------------------------------------------------------------------------------------
Db::exec('UPDATE "Reward" SET active = 0');
$c = Launch::checklist();
same([$c['ready'], $item($c['items'], 'rewards')['ok'], $item($c['items'], 'enabled')['ok']], [false, false, false], 'no active reward: not ready to launch');
Db::exec('UPDATE "Reward" SET active = 1');
$c = Launch::checklist();
same([$c['ready'], $item($c['items'], 'rewards')['ok']], [true, true], 'with rewards it is ready; switching on is the launch itself');
same($item($c['items'], 'program_source')['detail'], 'Naudojami šios svetainės nustatymai (be Growth OS failo).', 'no program file yet');
check(str_contains($item($c['health'], 'backup')['detail'], 'Neužregistruota'), 'no backup recorded yet');
$checks[] = 'checklist: not ready without an active reward; the program source and missing backup are shown';

// ---- health: a refused program file and a waiting approval are visible -------------------------------------------------
Runtime::engine()->attention('config_file_refused', 'file:engagement-config.json', ['reason' => 'signature does not match'], Units::now());
$c = Launch::checklist();
same([$item($c['health'], 'imports')['ok'], $item($c['health'], 'attention')['ok']], [false, false], 'a refused file shows in health');
check(str_contains($item($c['health'], 'imports')['detail'], 'signature does not match'), 'with its reason');
$checks[] = 'health: a refused program file is shown with its reason';

// ---- simulator: what an order would earn, nothing recorded -----------------------------------------------------------
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
Runtime::saveTierSettings(['enabled' => true, 'basis' => 'spend', 'benefits' => ['boost' => true], 'tiers' => [['name' => 'Sidabrinis', 'threshold' => 20, 'boostPct' => 10], ['name' => 'Auksinis', 'threshold' => 100, 'boostPct' => 50]]], 'owner', 'owner');
$entries = (int) Db::value('SELECT COUNT(*) FROM eng_entries');
$s = Launch::simulate(['kind' => 'purchase', 'amountEuro' => '30', 'excludedEuro' => '5.50', 'tier' => '']);
same([$s['points'], $s['boost'], $s['stamps']], [24, 0, 1], '€30 with €5.50 of drinks: 24 points and a stamp');
$gold = $s['tiers'][1]['key'];
$s = Launch::simulate(['kind' => 'purchase', 'amountEuro' => 30, 'excludedEuro' => 5.5, 'tier' => $gold]);
same([$s['points'], $s['boost']], [36, 12], 'at the top tier +50%');
$s = Launch::simulate(['kind' => 'purchase', 'amountEuro' => 12, 'excludedEuro' => 12, 'tier' => '']);
check($s['points'] === 0 && str_contains(implode(' ', $s['notes']), 'alkoholis'), 'only drinks: nothing, with the reason');
$s = Launch::simulate(['kind' => 'visit', 'amountEuro' => 0, 'tier' => 'nope']);
check($s['points'] === 0 && count($s['notes']) === 2, 'a visit in a restaurant has no rule; an unknown tier is explained');
throws(fn() => Launch::simulate(['kind' => 'purchase', 'amountEuro' => 5, 'excludedEuro' => 6]), '/negali būti didesnė/', 'excluded part above the amount');
throws(fn() => Launch::simulate(['kind' => 'refund']), '/Pasirinkite veiklą/', 'unknown activity');
same((int) Db::value('SELECT COUNT(*) FROM eng_entries'), $entries, 'the simulator recorded nothing');
$checks[] = 'simulator: eligible part only, tier boost, reasons for nothing; records nothing';

// ---- the owner's estimate turns outstanding points into an estimated amount ----------------------------------------
throws(fn() => Launch::setOwnerEstimates(['costPerPointCents' => 5], 'staff1', 'staff'), '/savininkas/', 'staff cannot set the estimate');
throws(fn() => Launch::setOwnerEstimates(['costPerPointCents' => 2.5], 'owner', 'owner'), '/sveiką centų/', 'whole cents only');
Db::insert('User', ['id' => 'u1', 'email' => 'ana@example.lt', 'name' => 'Ana', 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
Db::insert('MenuItem', ['id' => 'm-food', 'categoryId' => $cat, 'name' => 'Hummus su duona', 'price' => 40]);
Db::insert('Order', ['id' => 'o1', 'number' => 'AC-1', 'trackToken' => 't1', 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Ana', 'phone' => '', 'email' => 'ana@example.lt',
    'itemsJson' => json_encode([['id' => 'm-food', 'name' => 'Hummus su duona', 'price' => 40, 'qty' => 1]]), 'total' => 40, 'paymentStatus' => 'paid', 'userId' => 'u1', 'marketingConsent' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', ['o1']));
same(Launch::liability(Units::now())['points']['estimatedCostMinor'], null, 'no estimate before the owner gives one');
Launch::setOwnerEstimates(['costPerPointCents' => 5, 'costPerStampCents' => ''], 'owner', 'owner');
$l = Launch::liability(Units::now());
same([$l['points']['outstanding'], $l['points']['estimatedCostMinor'], $l['stamps']['estimatedCostMinor']], [40, 200, null], '40 points × 5 ct = 2 € estimated; stamps not estimated');
same($item(Launch::checklist()['items'], 'estimate')['ok'], true, 'the checklist sees the estimate');
$checks[] = 'estimate: owner only, whole cents; outstanding × cost, empty means none';

echo json_encode(['status' => 'PASS', 'php' => PHP_VERSION, 'checks' => $checks], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
