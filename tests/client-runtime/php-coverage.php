<?php
/**
 * Coverage map and decision D7 on the real PHP kit classes and native PDO SQLite. Copy into a fresh extracted PHP kit root
 * (with the engine files, which include kit-capabilities.json) and run `php -f php-coverage.php`.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, MailServices, Settings};
use Alma\Engagement\{Coverage, Program, Runtime, Units};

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

$dir = sys_get_temp_dir() . '/php-coverage-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '', 'app_secret_key' => bin2hex(random_bytes(32))]);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
Settings::reset();
$checks = [];

// ---- this kit's own view ----------------------------------------------------------------------------------------------
same(Runtime::kitCapabilities(), json_decode((string) file_get_contents(ALMA_APP_DIR . '/src/Engagement/kit-capabilities.json'), true)['capabilities'], 'the kit reads the capabilities the builder copied');
check(in_array('orders', Runtime::kitCapabilities(), true), 'the PHP kit records its own orders');
$c = Runtime::kitCoverage();
same([$c['businessType'], Coverage::statusOf($c, 'points'), Coverage::statusOf($c, 'activity:purchase:automatic')], ['restaurant', 'owner_setup', 'owner_setup'], 'a restaurant kit earns from its orders');
check(Coverage::statusOf($c, 'member_page') !== 'provider_work', 'the PHP member page is built from the Node source (Phase 8), so it is no longer provider work');
same(Coverage::statusOf($c, 'newsletters'), 'owner_setup', 'newsletters are not ready without a real test send');
check(count($c['providerTasks']) > 0, 'provider tasks are listed');
$checks[] = 'kit coverage: restaurant on the PHP kit; the member page is offered; booking/visit intake is provider work; newsletters not ready before a real test';

// ---- D4: a test transport never verifies newsletters ------------------------------------------------------------------
Settings::set('email', ['enabled' => true, 'host' => 'smtp.example', 'port' => 465, 'secure' => true, 'user' => 'news@client.example', 'pass' => 'controlled', 'from' => '', 'fromName' => 'Alma', 'notifyEmail' => '']);
Settings::reset();
MailServices::$transport = fn() => ['ok' => true, 'receipt' => 'recorded'];
same(MailServices::test('main', 'owner@client.example', 'owner', 'owner')['ok'], true, 'the recorded test send succeeds');
same(MailServices::newsletterVerified()['verified'], false, 'but a recorded transport never counts as a real provider test');
same(Coverage::statusOf(Runtime::kitCoverage(), 'newsletters'), 'owner_setup', 'so newsletters stay owner setup');
$checks[] = 'D4: only a real test send can make newsletters ready';

// ---- D7: an imported ladder and referral policy are suggestions, not live ---------------------------------------------
$bp = Program::blueprintFor('beauty');
$bp['programs'][0]['ladder'] = ['basis' => 'spend_minor', 'windowDays' => 365, 'downgrade' => 'period_end', 'periodMonths' => 12, 'tiers' => [['key' => 'vip', 'name' => 'VIP', 'rank' => 1, 'threshold' => 20000]]];
Settings::set('engagement:config', ['programs' => $bp['programs'], 'segments' => $bp['segments'], 'restrictedKeywords' => [], 'regulatedConfirmation' => null, 'businessType' => 'beauty',
    'source' => ['intakeId' => 'i', 'blueprintId' => 'b', 'version' => 1], 'coverage' => ['version' => 1, 'providerTasks' => [['feature' => 'activity:booking', 'task' => 'Connect the salon booking system', 'price' => 'custom quote']]],
    'payloadSha256' => str_repeat('a', 64), 'importedAt' => Units::now(), 'importedBy' => 'owner']);
Settings::reset();
Runtime::refreshPrograms();
$pts = Runtime::engine()->config(Runtime::POINTS_PROGRAM);
same([$pts['ladder'], $pts['referral']], [null, null], 'nothing from the file runs before the owner switches it on');
$sug = Runtime::importedSuggestions();
same([$sug['tiers']['tiers'][0], $sug['referral']['referrerAward']], [['name' => 'VIP', 'threshold' => 200], 50], 'the file\'s settings are offered as suggestions in euros');
$c = Runtime::kitCoverage();
check(in_array('Connect the salon booking system', array_column($c['providerTasks'], 'task'), true), 'the operator\'s provider task from the file is listed');
same([Coverage::statusOf($c, 'activity:booking:manual'), Coverage::statusOf($c, 'activity:booking:automatic')], ['owner_setup', 'provider_work'], 'bookings: staff can record them here; an automatic connection is provider work');
$checks[] = 'D7: imported tiers and referrals are suggestions until the owner switches them on; file provider tasks and unrecordable rules are listed';

// ---- health without an adviser: not offered --------------------------------------------------------------------------
$h = Program::blueprintFor('health');
Settings::set('engagement:config', ['programs' => $h['programs'] ?: Program::blueprintFor('restaurant')['programs'], 'segments' => $h['segments'], 'restrictedKeywords' => [], 'regulatedConfirmation' => null, 'businessType' => 'health',
    'source' => ['intakeId' => 'i', 'blueprintId' => 'b', 'version' => 2], 'payloadSha256' => str_repeat('b', 64), 'importedAt' => Units::now(), 'importedBy' => 'owner']);
Settings::reset();
same(Coverage::statusOf(Runtime::kitCoverage(), 'referrals'), 'not_offered', 'health referrals are not offered without an adviser');
throws(fn() => Runtime::saveReferralSettings(['enabled' => true, 'referrerAward' => 10, 'refereeAward' => 0], 'owner', 'owner'), '/neprieinamos/', 'the owner cannot switch on what is not offered');
$checks[] = 'health: referrals not offered and cannot be switched on without an adviser confirmation';

// ---- a newer program file than this kit knows ---------------------------------------------------------------------------
$cfg = Settings::get('engagement:config'); $cfg['coverage'] = ['version' => 99, 'providerTasks' => []];
Settings::set('engagement:config', $cfg); Settings::reset();
check(array_reduce(Runtime::kitCoverage()['entries'], fn($ok, $e) => $ok && $e['status'] === 'provider_work', true), 'everything is provider work when the file is newer than the kit');
$checks[] = 'a program file newer than the kit makes everything provider work';

echo json_encode(['runtime' => 'native PHP + PDO SQLite', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
