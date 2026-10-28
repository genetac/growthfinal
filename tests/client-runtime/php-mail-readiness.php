<?php
/**
 * Newsletter readiness (plan Phase 9, decision D4) on the real PHP kit classes and native PDO SQLite. Copy into a fresh
 * extracted PHP kit root (with the engine files) and run `php -f php-mail-readiness.php`. Creates its own database from
 * the seed. No mailbox is contacted: the only connection attempt goes to a closed port on 127.0.0.1.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, MailServices, MarketingEmail, Settings};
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
$item = fn(array $r, string $key) => array_values(array_filter($r['items'], fn($i) => $i['key'] === $key))[0];

$dir = sys_get_temp_dir() . '/php-mail-ready-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'app_secret_key' => bin2hex(random_bytes(32)), 'site_url' => 'https://client.example']);
$checks = [];
MailServices::$transport = null;
MarketingEmail::$transport = null;

// ---- nothing set up: not ready, and nothing can be switched on --------------------------------------------------------
$r = MarketingEmail::readiness();
same([$r['ready'], $r['enabled'], $item($r, 'service')['ok'], $item($r, 'real_test')['ok']], [false, false, false, false], 'a fresh kit is not ready');
check(str_contains($item($r, 'enabled')['detail'], 'Užsakymų laiškai siunčiami bet kuriuo atveju'), 'the checklist says order e-mails do not depend on newsletters');
check($item($r, 'bounces')['required'] === false && str_contains($item($r, 'bounces')['detail'], 'automatiškai neskaitomi'), 'the checklist says later bounces and complaints are recorded by hand');
$checks[] = 'fresh kit: not ready; order e-mails independent; manual handling of later bounces stated';

// ---- a service, sender and address, but no real test: still refused ---------------------------------------------------
MailServices::save('newsletter', ['useMain' => false, 'preset' => 'custom', 'host' => '127.0.0.1', 'port' => 1, 'secure' => true, 'user' => 'news@client.example', 'pass' => 'S3cret-never-shown!', 'from' => 'news@client.example', 'fromName' => 'Alma', 'enabled' => true], 'owner', 'owner');
MarketingEmail::setSettings(['senderName' => 'Alma Chaab', 'postalAddress' => 'Didžioji g. 25, Kėdainiai'], 'owner', 'owner');
$r = MarketingEmail::readiness();
same([$r['ready'], $item($r, 'service')['ok'], $item($r, 'sender')['ok'], $item($r, 'postal_address')['ok'], $item($r, 'unsubscribe_key')['ok'], $item($r, 'real_test')['ok']], [false, true, true, true, true, false], 'only the real test is missing');
throws(fn() => MarketingEmail::setSettings(['enabled' => true], 'owner', 'owner'), '/bandomąjį laišką/', 'newsletters cannot be switched on before a real test');
check(!str_contains(Json::encode($r), 'S3cret'), 'the checklist never shows the password');
$checks[] = 'configured but untested: switching on refused (D4); no password in the checklist';

// ---- a failed real test: the error names no credential and verifies nothing ------------------------------------------
$t = MailServices::test('newsletter', 'owner@client.example', 'owner', 'owner');
same($t['ok'], false, 'a closed port fails');
check(!str_contains(Json::encode($t), 'S3cret') && !str_contains(Json::encode(MailServices::view()), 'S3cret'), 'neither the failure nor the panel shows the password');
same(MailServices::newsletterVerified()['verified'], false, 'a failed test verifies nothing');
$checks[] = 'failed test: no credential in the error or panel; not verified';

// ---- a real test that passed for these settings (recorded as the kit records it) -------------------------------------
$fp = (new ReflectionMethod(MailServices::class, 'fingerprint'))->invoke(null, MailServices::smtpFor('newsletter'));
Settings::set('engagement:newsletter-verified', ['fingerprint' => $fp, 'at' => Units::now(), 'to' => 'owner@client.example', 'by' => 'owner']);
Settings::reset();
$r = MarketingEmail::readiness();
same([$r['ready'], $item($r, 'real_test')['ok']], [true, true], 'ready once a real test passed');
MarketingEmail::setSettings(['enabled' => true], 'owner', 'owner');
same(MarketingEmail::readiness()['enabled'], true, 'switched on');
$checks[] = 'real test passed: ready; switching on allowed';

// ---- the provider or sender changes: not ready again, and nothing is sent ---------------------------------------------
MailServices::save('newsletter', ['useMain' => false, 'preset' => 'custom', 'host' => '127.0.0.1', 'port' => 1, 'secure' => true, 'user' => 'news@client.example', 'pass' => '', 'from' => 'other@client.example', 'fromName' => 'Alma', 'enabled' => true], 'owner', 'owner');
$r = MarketingEmail::readiness();
same([$r['ready'], $item($r, 'real_test')['ok']], [false, false], 'a new sender address needs a new test');
throws(fn() => MarketingEmail::sendBatch('any-campaign'), '/bandomąjį laišką/', 'no batch goes out until the new settings are tested');
$checks[] = 'settings changed after switching on: not ready; sending refused until a new real test';

// ---- suppressions are counted, never listed --------------------------------------------------------------------------
Runtime::campaigns()->suppress('benas@example.lt', 'complaint', 'staff:owner', Units::now());
Runtime::campaigns()->suppress('benas@example.lt', 'complaint', 'staff:owner', Units::now());
Runtime::campaigns()->suppress('ona@example.lt', 'bounce', 'staff:owner', Units::now());
$r = MarketingEmail::readiness();
check(str_contains($item($r, 'bounces')['detail'], 'Užblokuotų adresų: 2.'), 'two blocked addresses counted once each');
check(!str_contains(Json::encode($r), 'benas@'), 'the addresses are not shown');
$checks[] = 'blocked addresses counted, not listed';

echo json_encode(['status' => 'PASS', 'php' => PHP_VERSION, 'checks' => $checks], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), "\n";
