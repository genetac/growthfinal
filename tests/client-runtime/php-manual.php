<?php
/**
 * Activities staff record by hand (Phase 5) on the real PHP kit classes and native PDO SQLite: a restaurant till sale, and a
 * fitness club (imported program file) with visits and a membership payment that needs approval. Copy into a fresh extracted
 * PHP kit root (with the engine files) and run `php -f php-manual.php`.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{Coverage, Invariants, Program, Runtime, Units};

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

$dir = sys_get_temp_dir() . '/php-manual-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];
$now = fn(int $minutesAgo = 0) => Units::iso(Units::ms(Units::now()) - $minutesAgo * 60_000);
Db::insert('User', ['id' => 'u1', 'email' => 'ona@example.lt', 'name' => 'Ona Onaitė', 'phone' => '+37060012345', 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
$ona = Loyalty::contactForUser('u1')['id'];

// ---- restaurant: a sale at the till ---------------------------------------------------------------------------------
$found = Loyalty::findContacts('6001');
same([count($found), $found[0]['name'], $found[0]['email'], $found[0]['member']], [1, 'Ona Onaitė', 'on***@example.lt', true], 'staff find the member by part of the phone number; the address is masked');
$p = Loyalty::previewActivity(['contactId' => $ona, 'kind' => 'purchase', 'reference' => 'Kasa 77', 'occurredAt' => $now(10), 'amountEuro' => 15.5], 'staff1');
same(array_column($p['expected'], 'amount'), [15, 1], 'preview: 15 points and a stamp');
same(Loyalty::memberView('u1')['profile']['points'], 0, 'a preview changes nothing');
$r = Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'purchase', 'reference' => 'Kasa 77', 'occurredAt' => $now(10), 'amountEuro' => 15.5], 'staff1');
same($r['row']['state'], 'recorded', 'within the free limit it earns at once');
same(Loyalty::memberView('u1')['profile']['points'], 15, 'the member sees it');
throws(fn() => Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'purchase', 'reference' => 'kasa-77', 'occurredAt' => $now(5), 'amountEuro' => 15.5], 'staff2'), '/jau įrašyta/', 'the same receipt cannot earn twice');
Db::insert('Order', ['id' => 'o1', 'number' => 'AC-1042', 'trackToken' => 't1', 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'Ona', 'phone' => '', 'email' => 'ona@example.lt', 'itemsJson' => '[]', 'total' => 20, 'paymentStatus' => 'paid', 'userId' => 'u1', 'marketingConsent' => 0, 'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
throws(fn() => Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'purchase', 'reference' => 'AC-1042', 'occurredAt' => $now(5), 'amountEuro' => 20], 'staff1'), '/automatiškai/', 'an online order cannot be typed in again at the till');
throws(fn() => Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'visit', 'reference' => 'V-1', 'occurredAt' => $now(5)], 'staff1'), '/nieko neuždirba/', 'a restaurant program does not earn on visits');
$checks[] = 'restaurant: staff find the member, preview and record a till sale; the same receipt or an online order cannot earn twice';

// ---- fitness club from a program file: visits, a membership payment that needs approval, a correction ------------------
$bp = Program::blueprintFor('fitness', ['mode' => 'team']);
Settings::set('engagement:config', ['programs' => $bp['programs'], 'segments' => $bp['segments'], 'restrictedKeywords' => [], 'regulatedConfirmation' => null, 'businessType' => 'fitness',
    'source' => ['intakeId' => 'i', 'blueprintId' => 'b', 'version' => 1], 'payloadSha256' => str_repeat('c', 64), 'importedAt' => Units::now(), 'importedBy' => 'owner']);
Settings::reset();
Runtime::refreshPrograms();
$cov = Runtime::kitCoverage();
same([Coverage::statusOf($cov, 'points'), Coverage::statusOf($cov, 'activity:visit:manual'), Coverage::statusOf($cov, 'activity:visit:automatic')], ['owner_setup', 'owner_setup', 'provider_work'], 'a fitness club can start with staff recording; automatic check-ins stay provider work');
$before = Loyalty::memberView('u1')['profile']['points'];
Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'visit', 'reference' => 'Check-in 101', 'occurredAt' => $now(30)], 'staff1');
same(Loyalty::memberView('u1')['profile']['points'] - $before, 2, 'a visit earns 2 points');
$m = Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'membership', 'reference' => 'M-2026-10', 'occurredAt' => $now(60), 'note' => 'October'], 'staff1');
same($m['row']['state'], 'awaiting_approval', '50 points is above the free limit');
same(Loyalty::memberView('u1')['profile']['points'] - $before, 2, 'nothing is earned before approval');
same(Runtime::engine()->decideRequest($m['approval']['id'], ['by' => 'staff1', 'approve' => true, 'now' => Units::now(), 'role' => 'staff'])['ok'], false, 'not by the person who asked');
same(Runtime::engine()->decideRequest($m['approval']['id'], ['by' => 'owner', 'approve' => true, 'now' => Units::now(), 'role' => 'owner'])['ok'], true, 'approved by someone else');
same(Runtime::manual()->get($m['row']['id'])['state'], 'recorded', 'and then recorded');
same(Loyalty::memberView('u1')['profile']['points'] - $before, 52, 'the membership payment earned once approved');
$visit = array_values(array_filter(Runtime::manual()->list(), fn($x) => $x['reference'] === 'checkin101'))[0];
throws(fn() => Loyalty::correctActivity($visit['id'], '', 'staff1'), '/why/', 'a correction needs a reason');
Loyalty::correctActivity($visit['id'], 'recorded for the wrong member', 'staff1');
same(Loyalty::memberView('u1')['profile']['points'] - $before, 50, 'a correction takes the visit points back');
foreach (Db::all('SELECT id, program_id FROM eng_accounts') as $a) same(Invariants::checkAccount(Runtime::engine()->history($a['id']) + ['shortfall' => Runtime::engine()->config($a['program_id'])['shortfall']]), [], 'books balance');
throws(fn() => Loyalty::recordActivity(['contactId' => $ona, 'kind' => 'visit', 'reference' => 'Check-in 300', 'occurredAt' => $now(-60)], 'staff1'), '/ateityje/', 'no future dates');
$checks[] = 'fitness: visits earn at once; a membership payment above the limit waits for another person; a correction reverses it; books balance';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
