<?php
/**
 * Client operations (plan Phase 11) on the real PHP kit classes and native PDO SQLite: backup, a restore drill, the
 * integrity check, a member's data export and the privacy log. Copy into a fresh extracted PHP kit root (with the engine
 * files) and run `php -f php-operations.php`. Creates its own database from the seed in a temporary folder.
 * Internally it also runs itself as `php php-operations.php restored FILE` to open a restored copy in a separate process.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{Operations, Runtime, Units};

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
$points = fn(string $userId) => (int) Db::value("SELECT balance FROM eng_accounts a JOIN eng_contacts c ON c.id = a.subject_id WHERE c.user_id = ? AND a.program_id = ?", [$userId, Runtime::POINTS_PROGRAM]);

// ---- child mode: a restored copy opened as the live database of a separate process ----------------------------------
if (($argv[1] ?? '') === 'restored') {
    Config::load(['db_path' => $argv[2], 'engagement_config_public_key' => '']);
    echo json_encode(['integrity' => Operations::integrity(), 'vika' => $points('u1'), 'orders' => (int) Db::value('SELECT COUNT(*) FROM "Order"')]), "\n";
    exit(0);
}

$dir = sys_get_temp_dir() . '/php-ops-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/custom.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '', 'app_secret_key' => bin2hex(random_bytes(32)), 'site_url' => 'https://client.example']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
Db::insert('MenuItem', ['id' => 'm-food', 'categoryId' => $cat, 'name' => 'Hummus su duona', 'price' => 10]);
$order = function (string $id, float $total) {
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Vika', 'phone' => '', 'email' => 'vika@example.lt',
        'itemsJson' => json_encode([['id' => 'm-food', 'name' => 'Hummus su duona', 'price' => $total, 'qty' => 1]]), 'total' => $total, 'paymentStatus' => 'paid', 'userId' => 'u1', 'marketingConsent' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
    Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]));
};
Db::insert('User', ['id' => 'u1', 'email' => 'vika@example.lt', 'name' => 'Vika', 'phone' => '', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$order('o1', 30);
same($points('u1'), 30, 'setup: 30 points');

// ---- integrity -------------------------------------------------------------------------------------------------------
$i = Operations::integrity();
same([$i['ok'], $i['sqlite'], $i['violations']], [true, ['ok'], []], 'a healthy ledger passes');
$checks[] = 'integrity: SQLite check and every account against the ledger rules';

// ---- backup, then a restore drill in a separate process ---------------------------------------------------------------
$b = Operations::backup($dir . '/backups');
check(is_file($b['path']) && $b['check']['ok'] && $b['restorable'] === true, 'the backup is written and checked');
// Windows has no POSIX file modes (PHP reports 0666 whatever chmod sets); there the folder's ACL governs access, so
// the owner-only check applies on POSIX hosts, where the kits are deployed.
if (PHP_OS_FAMILY !== 'Windows') same((fileperms($b['path']) & 0777), 0600, 'only the owner of the files can read the backup');
same(Settings::get('engagement:last-backup')['sha256'], hash_file('sha256', $b['path']), 'the health view sees this backup');
$order('o2', 20); // life goes on after the backup
same($points('u1'), 50, 'live: 50 points');
$restored = $dir . '/restored.db';
copy($b['path'], $restored);
$child = json_decode((string) shell_exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(__FILE__) . ' restored ' . escapeshellarg($restored)), true);
same([$child['integrity']['ok'], $child['vika']], [true, 30], 'the restored copy opens as a database of its own, passes the check and has the balance at backup time');
$checks[] = 'backup and restore drill: consistent copy (owner-only file), recorded for the health view; a restored copy opens in another process with the balance at backup time';

// ---- a damaged backup is caught before anyone restores it -------------------------------------------------------------
$bad = $dir . '/tampered.db';
copy($b['path'], $bad);
(new PDO('sqlite:' . $bad))->exec('UPDATE eng_accounts SET balance = balance + 7');
$r = Operations::restoreCheck($bad);
check(!$r['ok'] && count($r['balanceMismatches']) >= 1, 'balances that do not match the ledger are reported');
throws(fn() => Operations::restoreCheck($dir . '/missing.db'), '/no such file/', 'a missing file is an error');
$checks[] = 'restore check: a backup whose balances do not match its ledger is refused';

// ---- access request: export, owner only, logged without personal data -------------------------------------------------
throws(fn() => Operations::exportMember(['email' => 'vika@example.lt'], 'staff1', 'staff'), '/tik savininkas/', 'staff cannot export');
throws(fn() => Operations::exportMember(['email' => 'nobody@example.lt'], 'owner', 'owner'), '/nerastas/', 'unknown person');
$x = Operations::exportMember(['email' => ' Vika@Example.LT '], 'owner', 'owner');
$byProgram = array_column($x['data']['accounts'], 'balance', 'program');
same([$x['data']['contact']['email'], count($x['orders']), $byProgram['points'] ?? null, $byProgram['stamps'] ?? null], ['vika@example.lt', 2, 50, 2], 'contact, both orders, points and stamps');
check(count(array_filter($x['data']['entries'], fn($e) => $e['kind'] === 'earn')) >= 2, 'the ledger entries are included');
check(count(array_filter($x['data']['consents'], fn($c) => $c['purpose'] === 'loyalty' && $c['state'] === 'granted')) === 1, 'the loyalty consent is included');
$log = Operations::privacyLog();
same([$log[0]['action'], $log[0]['by']], ['export', 'owner'], 'the export is logged');
check(!str_contains(Json::encode($log), 'vika') && strlen($log[0]['contact']) === 64, 'the log holds a hash, not the person');
$checks[] = 'access request: owner-only export of contact, consents, ledger, orders; logged as a hash';

// ---- erasure is logged too ----------------------------------------------------------------------------------------------
$cid = Loyalty::contactForUser('u1')['id'];
Runtime::contacts()->erase($cid, ['now' => Units::now(), 'actor' => 'owner']);
Operations::log('erase', $cid, 'owner');
same(Operations::privacyLog()[0]['action'], 'erase', 'erasure logged');
$after = Operations::exportMember(['contactId' => $cid], 'owner', 'owner');
check($after['data']['contact']['pseudonymizedAt'] !== null && $after['data']['contact']['email'] === null, 'after erasure the export shows the person was removed');
same(Operations::integrity()['ok'], true, 'the ledger still balances after erasure');
$checks[] = 'erasure: logged; the person is unlinked and the ledger still balances';

echo json_encode(['status' => 'PASS', 'php' => PHP_VERSION, 'checks' => $checks], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
