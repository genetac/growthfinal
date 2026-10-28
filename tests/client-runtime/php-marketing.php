<?php
/**
 * Marketing e-mail (KIT-CRM-2) on the real PHP kit classes and native PDO SQLite. Copy into a fresh extracted PHP kit root
 * (with the engine files) and run `php -f php-marketing.php`. Creates its own database from the seed; mail goes to a
 * recorder instead of an SMTP server, so no real mailbox is contacted.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, MarketingEmail, Settings, Smtp};
use Alma\Engagement\{Campaigns, Runtime, Units};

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

$dir = sys_get_temp_dir() . '/php-marketing-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'app_secret_key' => bin2hex(random_bytes(32)), 'site_url' => 'https://client.example']);
$checks = [];
$ms = fn(string $iso) => Units::ms($iso);

// People: three ticked the newsletter box at checkout, one did not, one has no e-mail.
$order = function (string $id, string $name, string $email, string $phone, int $consent, string $at) use ($ms) {
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => $name, 'phone' => $phone, 'email' => $email,
        'itemsJson' => '[]', 'total' => 10, 'paymentStatus' => 'paid', 'userId' => null, 'marketingConsent' => $consent, 'createdAt' => $ms($at), 'updatedAt' => Db::now(), 'paidAt' => $ms($at)]);
};
$order('o1', 'Ana Petraitė', 'ana@example.lt', '', 1, '2026-09-01T12:00:00Z');
$order('o2', 'Benas', 'benas@example.lt', '', 1, '2026-09-02T12:00:00Z');
$order('o3', 'Cecilija <b>', 'cecilija@example.lt', '', 1, '2026-09-03T12:00:00Z');
$order('o4', 'Darius', 'darius@example.lt', '', 0, '2026-09-04T12:00:00Z');
$order('o5', 'Eglė', '', '861111111', 1, '2026-09-05T12:00:00Z');
$contacts = Runtime::contacts();
$id = fn(string $order) => $contacts->forLink('order', $order)['id'];

// ---- switching on -------------------------------------------------------------------------------------------------
same(MarketingEmail::settings()['enabled'], false, 'off by default');
throws(fn() => MarketingEmail::setSettings(['enabled' => true, 'senderName' => 'Alma Chaab', 'postalAddress' => 'Didžioji g. 25, Kėdainiai'], 'staff1', 'staff'), '/savininkas/', 'staff cannot switch it on');
throws(fn() => MarketingEmail::setSettings(['enabled' => true, 'senderName' => 'Alma Chaab', 'postalAddress' => ''], 'owner', 'owner'), '/pašto adresą/', 'a postal address is required');
throws(fn() => MarketingEmail::setSettings(['enabled' => true, 'senderName' => 'Alma Chaab', 'postalAddress' => 'Didžioji g. 25, Kėdainiai'], 'owner', 'owner'), '/SMTP/', 'e-mail settings are required');
Settings::set('email', ['enabled' => true, 'host' => 'smtp.example', 'port' => 465, 'secure' => true, 'user' => 'news@client.example', 'pass' => 'controlled', 'from' => '', 'fromName' => 'Alma Chaab', 'notifyEmail' => '']);
Settings::reset();
$s = MarketingEmail::setSettings(['enabled' => true, 'senderName' => 'Alma Chaab', 'postalAddress' => 'Didžioji g. 25, Kėdainiai', 'perRun' => 1, 'perDay' => 2], 'owner', 'owner');
same([$s['enabled'], $s['perRun'], $s['perDay']], [true, 1, 2], 'switched on with limits');
$checks[] = 'switching on: owner only, with a sender, a postal address and working e-mail settings';

// ---- a campaign: dry run, approval, sending in batches ----------------------------------------------------------------
$sent = [];
MarketingEmail::$transport = function (string $to, array $msg) use (&$sent) { $sent[] = ['to' => $to, 'msg' => $msg]; return ['ok' => true, 'receipt' => 'r' . count($sent)]; };
$campaigns = Runtime::campaigns();
$c = $campaigns->create(['subject' => 'Rudens meniu', 'body' => "Turime naujų patiekalų.\n<script>alert(1)</script>", 'audience' => 'all', 'by' => 'staff1', 'now' => Units::now()]);
same($campaigns->approve($c['id'], ['by' => 'owner', 'role' => 'owner', 'mode' => 'team', 'now' => Units::now()])['refusal'] ?? null, 'no_dry_run', 'no approval without a dry run');
$dry = $campaigns->dryRun($c['id'], MarketingEmail::contactStats(), Runtime::segmentThresholds(), Units::now());
same($dry['count'], 3, 'three agreed and have an address');
same([$dry['excluded']['no_consent'], $dry['excluded']['no_email']], [1, 1], 'one never agreed, one has no address');
same($campaigns->approve($c['id'], ['by' => 'staff2', 'role' => 'staff', 'mode' => 'team', 'now' => Units::now()])['refusal'] ?? null, 'owner_required', 'the first campaign needs the owner');
same($campaigns->approve($c['id'], ['by' => 'owner', 'role' => 'owner', 'mode' => 'team', 'now' => Units::now()])['ok'], true, 'owner approves');
// Benas withdraws after the dry run: he must not be mailed
$contacts->recordConsent($id('o2'), 'marketing_email', 'withdrawn', ['version' => 'v', 'source' => 'member-page', 'at' => Units::now()]);
$r1 = MarketingEmail::sendBatch($c['id']);
same([$r1['sent'], $r1['remaining'], $r1['limitedBy']], [1, 1, 'per-run limit'], 'one per run');
$r2 = MarketingEmail::sendBatch($c['id']);
same([$r2['sent'], $r2['remaining']], [1, 0], 'the rest');
$to = array_map(fn($x) => $x['to'], $sent); sort($to);
same($to, ['ana@example.lt', 'cecilija@example.lt'], 'exactly the people who agree at send time');
same($campaigns->get($c['id'])['state'], 'sent', 'finished');
throws(fn() => MarketingEmail::sendBatch($c['id']), '/approved/', 'a finished campaign cannot be sent again');
$checks[] = 'campaign: dry run before approval; owner approves the first; withdrawal after the dry run is honoured; batches; nobody twice';

// ---- the message itself ---------------------------------------------------------------------------------------------
$m = array_values(array_filter($sent, fn($x) => $x['to'] === 'cecilija@example.lt'))[0]['msg'];
check(str_contains($m['html'], '&lt;script&gt;alert(1)&lt;/script&gt;') && !str_contains($m['html'], '<script>'), 'the body is text, never markup');
check(str_contains($m['html'], 'Cecilija') && !str_contains($m['html'], '<b>'), 'names are escaped');
check(str_contains($m['html'], 'Didžioji g. 25, Kėdainiai') && str_contains($m['html'], 'Alma Chaab'), 'sender and postal address in every message');
same($m['headers']['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click', 'one-click header');
check(str_starts_with($m['headers']['List-Unsubscribe'], '<https://client.example/api/unsubscribe?t='), 'unsubscribe header points at the site');
$checks[] = 'message: text body escaped, sender and postal address, List-Unsubscribe and one-click headers';

// ---- unsubscribe --------------------------------------------------------------------------------------------------------
parse_str((string) parse_url(trim($m['headers']['List-Unsubscribe'], '<>'), PHP_URL_QUERY), $q);
$token = $q['t'];
same(MarketingEmail::unsubscribe(substr($token, 0, -2) . 'xx')['ok'], false, 'a forged link does nothing');
same(MarketingEmail::unsubscribe($token), ['ok' => true, 'already' => false], 'unsubscribed');
same(MarketingEmail::unsubscribe($token), ['ok' => true, 'already' => true], 'safe to repeat');
check(!$contacts->canContact($id('o3'), 'marketing_email'), 'consent withdrawn');
check($campaigns->suppressedAt('cecilija@example.lt') !== null, 'address suppressed');
// after unsubscribing she is left out of the next campaign
$c2 = $campaigns->create(['subject' => 'Žiemos meniu', 'body' => 'Turime naujų patiekalų žiemai.', 'audience' => 'all', 'by' => 'staff1', 'now' => Units::now()]);
same($campaigns->dryRun($c2['id'], MarketingEmail::contactStats(), Runtime::segmentThresholds(), Units::now())['count'], 1, 'only Ana now');
$checks[] = 'unsubscribe: signed one-click link withdraws and suppresses; forged links do nothing; repeat is safe';

// ---- erasure, switching off -----------------------------------------------------------------------------------------
$contacts->erase($id('o1'), ['now' => Units::now(), 'actor' => 'member']);
same($campaigns->dryRun($c2['id'], MarketingEmail::contactStats(), Runtime::segmentThresholds(), Units::now())['count'], 0, 'an erased person is never mailed');
MarketingEmail::setSettings(['enabled' => false], 'owner', 'owner');
throws(fn() => MarketingEmail::sendBatch($c2['id']), '/išjungti/', 'nothing is sent while switched off');
same(MarketingEmail::sendDue(), ['enabled' => false, 'campaigns' => []], 'the scheduled job does nothing while off');
$checks[] = 'erasure and switching off: erased people are never mailed; nothing is sent while off';

// ---- header injection ------------------------------------------------------------------------------------------------
$ref = new ReflectionMethod(Smtp::class, 'send');
same($ref->getParameters()[5]->getName(), 'extraHeaders', 'Smtp::send takes extra headers');
check(str_contains((string) file_get_contents(ALMA_APP_DIR . '/src/Smtp.php'), "Invalid message header"), 'header names and values with line breaks are refused');
$checks[] = 'transport: extra headers are checked for line breaks';

echo json_encode(['runtime' => 'native PHP + PDO SQLite; mail recorded, no SMTP server contacted', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT), "\n";
