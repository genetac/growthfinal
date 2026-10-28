<?php
/**
 * Refunds, explanations and the backup before the first migration, on the real PHP kit classes and native PDO SQLite.
 * Copy into a fresh extracted PHP kit root (with the engine files) and run `php -f php-ledger.php`.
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

$dir = sys_get_temp_dir() . '/php-ledger-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$ms = fn(string $iso) => Units::ms($iso);
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
foreach ([['m-food', 'Hummus su duona', 6.25], ['m-wine', 'Raudonasis vynas', 8.7]] as [$id, $n, $p]) Db::insert('MenuItem', ['id' => $id, 'categoryId' => $cat, 'name' => $n, 'price' => $p]);
Db::insert('User', ['id' => 'u1', 'email' => 'ana@example.lt', 'name' => 'Ana', 'phone' => '', 'createdAt' => $ms('2026-01-01T10:00:00Z'), 'updatedAt' => $ms('2026-01-01T10:00:00Z')]);
Db::insert('User', ['id' => 'u2', 'email' => 'old@example.lt', 'name' => 'Old', 'phone' => '', 'createdAt' => $ms('2026-01-01T10:00:00Z'), 'updatedAt' => $ms('2026-01-01T10:00:00Z')]);
// An old loyalty profile: the first boot must copy the database file before carrying it over.
Db::insert('LoyaltyProfile', ['id' => 'lp2', 'userId' => 'u2', 'points' => 40, 'lifetimePoints' => 40, 'stamps' => 0, 'totalStamps' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Db::insert('LoyaltyTransaction', ['id' => 'lt1', 'profileId' => 'lp2', 'type' => 'earn', 'points' => 40, 'orderId' => 'old1', 'note' => 'x', 'createdAt' => $ms('2026-01-05T10:00:00Z')]);
$order = function (string $id, string $user, array $lines, float $total) {
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Ana', 'phone' => '', 'email' => 'ana@example.lt',
        'itemsJson' => json_encode(array_map(fn($x) => ['id' => $x[0], 'name' => $x[1], 'price' => $x[2], 'qty' => $x[3]], $lines)), 'total' => $total, 'paymentStatus' => 'paid', 'userId' => $user, 'marketingConsent' => 0,
        'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
    return Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]);
};

// ---- backup before the first migration ----------------------------------------------------------------------------------
$report = Runtime::bootReport();
check(is_string($report['backup'] ?? null) && is_file($dir . '/' . $report['backup']), 'the database file was copied before the old loyalty rows were carried over');
$copy = new PDO('sqlite:' . $dir . '/' . $report['backup']);
same((int) $copy->query('SELECT COUNT(*) FROM eng_accounts')->fetchColumn(), 0, 'the copy is from before the migration');
same((int) $copy->query('SELECT points FROM "LoyaltyProfile"')->fetchColumn(), 40, 'and holds the old balance');
$checks[] = 'migration: the PHP kit copies its database file before carrying old loyalty over; the copy restores the state before';

// ---- partial and full refunds -----------------------------------------------------------------------------------------
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$o = $order('o1', 'u1', [['m-food', 'Hummus su duona', 6.25, 2], ['m-wine', 'Raudonasis vynas', 8.75, 2]], 30.0);
same(Loyalty::awardForOrder($o), ['points' => 12, 'stamps' => 1], '30 € with 17.50 € of wine earns on 12.50 €');
throws(fn() => Loyalty::refundOrder('o1', 31, 'R-0', 'staff'), '/viršyti/', 'a refund above the order total is refused');
throws(fn() => Loyalty::refundOrder('o1', 5, ' ', 'staff'), '/numerį/', 'a refund needs a reference');
$r1 = Loyalty::refundOrder('o1', 10, 'R-1', 'staff');
same([$r1['tookBack'], $r1['full']], [3, false], '10 € of 30 €: 3 of 12 points back');
same(Loyalty::refundOrder('o1', 10, 'R-1', 'staff')['replay'], true, 'the same refund reference changes nothing');
$v = Loyalty::memberView('u1');
same([$v['profile']['points'], $v['profile']['stamps']], [9, 1], 'the stamp stays on a partial refund');
$r2 = Loyalty::refundOrder('o1', 20, 'R-2', 'staff');
same($r2['full'], true, 'the rest of the order');
$v = Loyalty::memberView('u1');
same([$v['profile']['points'], $v['profile']['stamps']], [0, 0], 'a full refund takes everything back');
foreach (Db::all('SELECT id, program_id FROM eng_accounts') as $a) same(Invariants::checkAccount(Runtime::engine()->history($a['id']) + ['shortfall' => Runtime::engine()->config($a['program_id'])['shortfall']]), [], 'books balance');
$checks[] = 'refunds: partial refunds take back the eligible share (rounded down), replays change nothing, the full refund takes everything back, books balance';

// ---- why an order earned what it did ----------------------------------------------------------------------------------
$x = Loyalty::explainOrder('o1');
same([count($x['refunds']), $x['eligibleMinor'], $x['enrolled']], [2, 1250, true], 'refunds, eligible amount and membership are shown');
check(in_array('Alkoholis ir tabakas taškų neuždirba: skaičiuojama tik tinkama dalis.', $x['reasons'], true), 'the alcohol exclusion is explained');
Db::insert('User', ['id' => 'u3', 'email' => 'no@example.lt', 'name' => 'No', 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
$order('o2', 'u3', [['m-food', 'Hummus su duona', 6.25, 1]], 6.25);
Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', ['o2']));
check(in_array('Klientas nedalyvauja lojalumo programoje.', Loyalty::explainOrder('o2')['reasons'], true), 'an order that earned nothing says why');
$checks[] = 'explanations: what an order earned, refunds, and why nothing was earned';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
