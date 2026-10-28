<?php
/**
 * Copy into a fresh extracted PHP kit root (engine files in almachaab-app/src/Engagement, local-test/vectors), then:
 *   php -f php-engagement.php
 *
 * Runs the kit's real engagement classes (Runtime, Loyalty, ContactStore, Store, LegacyMigration) on native PHP/PDO SQLite, on a
 * database it creates from the sanitized seed. It never touches custom.db. HTTP routing, sessions and push delivery are not part of it.
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\{ConfigEnvelope, ContactStore, Invariants, Runtime, Units};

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

$dir = sys_get_temp_dir() . '/php-engagement-' . bin2hex(random_bytes(5));
mkdir($dir);
$path = $dir . '/contract.db';
(new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
$checks = [];
$ok = function (string $name) use (&$checks) { $checks[] = $name; };
$ms = fn(string $iso) => Units::ms($iso);

// ---- a small restaurant: users, menu, legacy loyalty, orders ------------------------------------------------------
$cat = Db::value('SELECT id FROM "Category" LIMIT 1');
foreach ([['m-food', 'Hummus su duona', 6.25], ['m-wine', 'Raudonasis vynas', 8.7], ['m-beer', 'Alus Švyturys', 3.5], ['m-juice', 'Obuolių sultys', 2.5]] as [$id, $n, $p]) Db::insert('MenuItem', ['id' => $id, 'categoryId' => $cat, 'name' => $n, 'price' => $p]);
$user = fn(string $id, string $email, string $name, string $phone = '') => Db::insert('User', ['id' => $id, 'email' => $email, 'name' => $name, 'phone' => $phone, 'createdAt' => $ms('2026-01-01T10:00:00Z'), 'updatedAt' => $ms('2026-01-01T10:00:00Z')]);
$user('u1', 'Ana@Example.lt', 'Ana'); $user('u2', 'beata@example.lt', 'Beata', '861111111'); $user('u3', 'child-free@example.lt', 'Carl');
$order = function (string $id, array $o) use ($ms) {
    Db::insert('Order', $o + ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => 'x', 'phone' => '', 'email' => '', 'itemsJson' => '[]', 'total' => 0,
        'paymentStatus' => 'paid', 'userId' => null, 'marketingConsent' => 0, 'createdAt' => $ms('2026-02-01T12:00:00Z'), 'updatedAt' => Db::now(), 'paidAt' => $ms('2026-02-01T12:05:00Z')]);
};
$lines = fn(array ...$l) => json_encode(array_map(fn($x) => ['id' => $x[0], 'name' => $x[1], 'price' => $x[2], 'qty' => $x[3]], $l));
$order('o1', ['userId' => 'u1', 'customerName' => 'Ana', 'email' => 'ana@example.lt', 'total' => 12.5, 'itemsJson' => $lines(['m-food', 'Hummus su duona', 6.25, 2])]);
$order('o2', ['userId' => 'u1', 'customerName' => 'Ana', 'email' => 'ana@example.lt', 'total' => 30, 'itemsJson' => $lines(['m-food', 'Hummus su duona', 6.25, 2], ['m-wine', 'Raudonasis vynas', 8.7, 2])]);
$order('o3', ['userId' => 'u1', 'customerName' => 'Ana', 'email' => 'ana@example.lt', 'total' => 3.5, 'itemsJson' => $lines(['m-beer', 'Alus Švyturys', 3.5, 1])]);
$order('o4', ['customerName' => 'Jonas', 'phone' => '+370 688 88888', 'total' => 8.75, 'itemsJson' => $lines(['m-food', 'Hummus su duona', 6.25, 1], ['m-juice', 'Obuolių sultys', 2.5, 1]), 'createdAt' => $ms('2026-03-01T12:00:00Z'), 'paidAt' => $ms('2026-03-01T12:05:00Z')]);
$order('o5', ['customerName' => 'Jonas', 'phone' => '868888888', 'email' => 'jonas@example.lt', 'total' => 6.25, 'itemsJson' => $lines(['m-food', 'Hummus su duona', 6.25, 1]), 'marketingConsent' => 1, 'createdAt' => $ms('2026-03-02T12:00:00Z'), 'paidAt' => $ms('2026-03-02T12:05:00Z')]);
$order('o6', ['customerName' => 'Ruta', 'phone' => '868888888', 'email' => 'ruta@example.lt', 'total' => 5, 'itemsJson' => $lines(['m-food', 'x', 5, 1]), 'createdAt' => $ms('2026-03-03T12:00:00Z')]);
Db::insert('LoyaltyProfile', ['id' => 'lp2', 'userId' => 'u2', 'points' => 40, 'lifetimePoints' => 90, 'stamps' => 2, 'totalStamps' => 5, 'createdAt' => Db::now(), 'updatedAt' => Db::now()]);
Db::insert('LoyaltyTransaction', ['id' => 'lt1', 'profileId' => 'lp2', 'type' => 'earn', 'points' => 90, 'orderId' => 'old1', 'note' => 'x', 'createdAt' => $ms('2026-01-05T10:00:00Z')]);
Db::insert('LoyaltyTransaction', ['id' => 'lt2', 'profileId' => 'lp2', 'type' => 'redeem', 'points' => -50, 'orderId' => null, 'note' => 'x', 'createdAt' => $ms('2026-01-06T10:00:00Z')]);
$drink = Db::one('SELECT id, pointsCost FROM "Reward" WHERE name = ?', ['Nemokamas gėrimas']);
Db::insert('RewardRedemption', ['id' => 'rr1', 'profileId' => 'lp2', 'rewardId' => $drink['id'], 'pointsSpent' => 50, 'code' => 'ALMA-OLD1-OLD2', 'status' => 'issued', 'createdAt' => $ms('2026-01-06T10:00:00Z')]);
Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 6]));

// ---- boot: contacts, then the old tables onto the ledger -----------------------------------------------------------
$engine = Runtime::engine(); $contacts = Runtime::contacts();
$boot = Runtime::bootReport();
check($boot['migration'] !== null, 'the legacy tables were found and carried over');
same($boot['migration']['pointsCarried'], 40, 'points carried');
same($boot['migration']['stampsCarried'], 2, 'stamps carried');
same($boot['migration']['vouchersOutstanding'], 1, 'outstanding vouchers');
same($boot['migration']['mismatches'], [], 'the log adds up');
same($boot['contacts']['review'], 1, 'the order sharing Jonas\'s phone with another e-mail is left for a person');
same(count($contacts->reviewList()), 1, 'one review item');
same($contacts->forLink('order', 'o6'), null, 'the ambiguous order is not linked');
same($contacts->forLink('order', 'o4')['id'], $contacts->forLink('order', 'o5')['id'], 'phone-only and e-mail orders of one person share a contact');
same(count($contacts->list()), 4, 'Ana, Beata, Carl, Jonas');
$ok('boot: contacts built, ambiguous order held back, legacy balance carried');

$view2 = Loyalty::memberView('u2');
same([$view2['profile']['points'], $view2['profile']['stamps'], $view2['needsReconfirm'], $view2['enrolled']], [40, 2, true, true], 'u2 view');
$old = array_values(array_filter($view2['redemptions'], fn($r) => $r['code'] === 'ALMA-OLD1-OLD2'));
same($old[0]['status'], 'issued', 'old voucher issued');
same(Loyalty::useVoucher('alma-old1-old2', 'staff')['status'], 'used', 'old voucher used');
same(Loyalty::memberView('u2')['profile']['points'], 40, 'an old voucher is marked used without taking points twice');
throws(fn() => Loyalty::useVoucher('ALMA-OLD1-OLD2'), '/nerastas arba jau panaudotas/', 'second use refused');
$ok('legacy: balance, stamps and the unused voucher survive; using it deducts nothing');

$again = Runtime::backfillContactsFromKit();
same($again['created'], 0, 'rerun creates nothing');
same((int) Db::value("SELECT COUNT(*) FROM eng_entries WHERE kind = 'opening'"), 2, 'two opening entries only');
$ok('rerun changes nothing');

// ---- enrolment: consent and an adult --------------------------------------------------------------------------------
same(Loyalty::memberView('u1')['needsEnrolment'], true, 'u1 needs enrolment');
throws(fn() => Loyalty::enrolMember('u1', ['consent' => false, 'adultConfirmed' => true]), '/sutikimo/', 'no consent');
throws(fn() => Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => false]), '/18/', 'no adult confirmation');
same(Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', ['o1'])), null, 'no account, no points');
$enrolled = Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
check(!empty($enrolled['pointsAccountId']), 'enrolled');
same(Loyalty::memberView('u1')['profile']['points'], 6, 'welcome bonus');
Loyalty::enrolMember('u1', ['consent' => true, 'adultConfirmed' => true]);
same(Loyalty::memberView('u1')['profile']['points'], 6, 'enrolling twice grants nothing twice');
$ok('enrolment: refused without consent or the adult confirmation; welcome bonus once');

// ---- earning: only the eligible part of an order -------------------------------------------------------------------
$o = fn(string $id) => Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]);
$e2 = Runtime::eligibleFor($o('o2'));
same([$e2['eligibleMinor'], $e2['totalMinor'], $e2['restrictedSeen']], [1250, 3000, true], 'wine excluded');
same(Loyalty::awardForOrder($o('o1')), ['points' => 12, 'stamps' => 1], 'o1 earns');
same(Loyalty::awardForOrder($o('o1')), null, 'the same order never awards twice');
same(Loyalty::awardForOrder($o('o2')), ['points' => 12, 'stamps' => 1], 'wine is left out: 12.50 of 30.00 earns');
same(Loyalty::awardForOrder($o('o3')), null, 'an order of only beer earns nothing');
same(Loyalty::memberView('u1')['profile']['points'], 6 + 12 + 12, 'u1 total');
same(Runtime::eligibleFor(['itemsJson' => '{not json', 'total' => 12.5] + $o('o1'))['eligibleMinor'], 0, 'unreadable items earn nothing');
$ok('earning: alcohol never earns; an all-alcohol order earns nothing; replays are no-ops');

// ---- refunds ----------------------------------------------------------------------------------------------------------
$spent = Loyalty::redeem('u1', $drink['id'], 'k-first');
same($spent['status'], 'issued', 'voucher issued');
check(preg_match('/^ALMA-[2-9A-Z]{4}-[2-9A-Z]{4}$/', $spent['code']) === 1, 'code shape');
same(Loyalty::redeem('u1', $drink['id'], 'k-first')['id'], $spent['id'], 'the same key returns the same voucher');
same(Loyalty::useVoucher($spent['code'], 'staff1')['status'], 'used', 'voucher used');
$refund = Loyalty::reverseForOrder('o1', 'admin');
same([$refund['reversed'], $refund['unrecovered']], [1, 12], 'the stamp comes back; 12 spent points are left for the owner');
same(Loyalty::reverseForOrder('o1', 'admin')['reversed'], 0, 'repeating a refund takes nothing twice');
same(count(array_filter($engine->openAttention(), fn($a) => $a['kind'] === 'unrecovered_refund')), 1, 'the owner is asked once');
foreach (Db::all('SELECT id, program_id FROM eng_accounts') as $a) same(Invariants::checkAccount($engine->history($a['id']) + ['shortfall' => 'block']), [], 'books balance for ' . $a['id']);
$ok('redeem → voucher → used; refund after spend is applied once and the books balance');

// ---- repeated taps: one set of points, five tries ---------------------------------------------------------------------
$user('u4', 'dora@example.lt', 'Dora');
Loyalty::enrolMember('u4', ['consent' => true, 'adultConfirmed' => true]);
$c4 = Loyalty::contactForUser('u4');
$a4 = array_values(array_filter($engine->accountsOfSubject($c4['id']), fn($a) => $a['programKey'] === 'points'))[0];
$engine->run($a4['id'], ['type' => 'earn', 'key' => 'seed', 'amount' => 30, 'sourceType' => 'test', 'sourceId' => 'seed']);
$accepted = 0;
for ($i = 0; $i < 5; $i++) { try { Loyalty::redeem('u4', $drink['id'], 'tap-' . $i); $accepted++; } catch (Alma\HttpError) {} }
same($accepted, 1, 'exactly one voucher for five tries');
same($engine->history($a4['id'])['account']['held'], 30, 'held');
$ok('five tries at the same points: exactly one voucher');

same($engine->lapseRedemptions(Units::iso(Db::now() + 31 * 86_400_000)), 1, 'one voucher lapsed');
same($engine->history($a4['id'])['account']['held'], 0, 'nothing held');
same(Loyalty::memberView('u4')['profile']['points'], 36, 'the 30 points come back, plus the 6 welcome points');
$ok('an unused voucher returns its points by itself');

Db::insert('Reward', ['id' => 'rw-wine', 'name' => 'Taurė vyno', 'description' => '', 'pointsCost' => 10, 'active' => 1, 'createdAt' => Db::now()]);
throws(fn() => Loyalty::redeem('u4', 'rw-wine'), '/Alkoholio ir tabako/', 'alcohol reward');
$ok('an alcohol reward cannot be redeemed');

// ---- a phone customer enrolled by staff earns; consent -------------------------------------------------------------
$jonas = $contacts->forLink('order', 'o5');
same(Loyalty::awardForOrder($o('o4')), null, 'not enrolled: nothing');
Loyalty::enrolMember(null, ['contactId' => $jonas['id'], 'consent' => true, 'adultConfirmed' => true, 'by' => 'staff1']);
same(Loyalty::awardForOrder($o('o4')), ['points' => 8, 'stamps' => 1], 'phone order earns');
same(Loyalty::awardForOrder($o('o5')), ['points' => 6, 'stamps' => 1], 'e-mail order earns on the same account');
same($contacts->canContact($jonas['id'], 'marketing_email'), true, 'his order-form tick became a consent record');
$ok('guest: staff enrol a phone customer, then phone and e-mail orders earn on one account');

$user('u5', 'push@example.lt', 'Pushy');
Db::insert('PushSubscription', ['id' => 'ps1', 'endpoint' => 'https://push.example/1', 'p256dh' => 'p', 'auth' => 'a', 'audience' => 'customer', 'userId' => 'u5', 'createdAt' => Db::now()]);
$order('o9', ['number' => 'AC-9', 'customerName' => 'Pushy', 'email' => 'push@example.lt', 'total' => 5, 'userId' => 'u5', 'createdAt' => $ms('2025-01-01T00:00:00Z'), 'paidAt' => $ms('2025-01-01T00:05:00Z')]);
Runtime::backfillContactsFromKit();
$c5 = $contacts->forUser('u5');
same($contacts->canContact($c5['id'], 'push'), true, 'an existing subscription is recorded as consent');
$d = fn() => array_values(array_filter(Loyalty::dormant(30), fn($x) => $x['userId'] === 'u5'))[0];
same($d()['hasPush'], true, 'consenting subscriber is a target');
$contacts->recordConsent($c5['id'], 'push', 'withdrawn', ['version' => 'v', 'source' => 'member-page', 'at' => Units::now()]);
same($d()['hasPush'], false, 'withdrawal is honoured at send time even though the subscription remains');
$ok('win-back: push consent is checked when the campaign runs');

// ---- a signed configuration from Growth OS ------------------------------------------------------------------------------
$sign = function (array $payload, string $seed): string {
    $kp = sodium_crypto_sign_seed_keypair($seed);
    $obj = json_decode(json_encode($payload), false);
    $canonical = ConfigEnvelope::canonical($obj);
    return json_encode(['alg' => 'Ed25519', 'keyId' => ConfigEnvelope::keyId(sodium_crypto_sign_publickey($kp)), 'payload' => $obj, 'payloadSha256' => hash('sha256', $canonical),
        'signature' => rtrim(strtr(base64_encode(sodium_crypto_sign_detached($canonical, sodium_crypto_sign_secretkey($kp))), '+/', '-_'), '=')]);
};
$seed = implode('', array_map(fn($i) => chr(40 + $i), range(0, 31)));
$pub = sodium_crypto_sign_publickey(sodium_crypto_sign_seed_keypair($seed));
$b64 = fn(string $raw) => rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
$payload = function (int $version, string $bp = 'bp-1', int $perEuro = 2): array {
    [$points, $stamps] = \Alma\Engagement\Program::blueprintFor('restaurant', ['mode' => 'team'])['programs'];
    $points['rules'][0]['award'] = ['type' => 'rate', 'amount' => $perEuro, 'perMinor' => 100];
    $points['expiry'] = ['mode' => 'after_days', 'days' => 365];
    $stamps['rewards'][0]['cost'] = 4;
    $stamps['rewards'][0]['name'] = 'Patiekalas dovanų už pilną kortelę';
    $points['rewards'] = [['key' => 'hot-drink', 'name' => $version >= 2 ? 'Kava arba arbata dovanų' : 'Kava dovanų', 'cost' => 30, 'stock' => null, 'perMemberLimit' => null, 'fulfilment' => 'counter', 'approvalAbove' => null]];
    return ['schema' => 1, 'kind' => 'engagement-config', 'issuedAt' => '2026-10-28T09:00:00.000Z', 'source' => ['intakeId' => 'intake-1', 'blueprintId' => $bp, 'version' => $version], 'businessType' => 'restaurant',
        'programs' => [$points, $stamps], 'segments' => ['regularCount' => 3, 'atRiskDays' => 20, 'lapsedDays' => 40], 'restrictedKeywords' => ['arakas'], 'regulatedConfirmation' => null];
};
throws(fn() => Runtime::importConfig($sign($payload(1), $seed), 'owner'), '/no verification key/', 'no key configured');
Config::load(['db_path' => $path, 'engagement_config_public_key' => $b64($pub)]);
$env1 = $sign($payload(1), $seed);
$tampered = json_decode($env1, true); $tampered['payload']['programs'][0]['approvals']['adjustFreeUpTo'] = 99999;
throws(fn() => Runtime::importConfig(json_encode($tampered), 'owner'), '/could not be verified/', 'tampered file');
throws(fn() => Runtime::importConfig($sign($payload(1), strrev($seed)), 'owner'), '/could not be verified/', 'signed by a stranger');
$rate = fn() => ($r = $engine->config('prog-points')['rules'][0]['award']) ? $r['amount'] * 100 / $r['perMinor'] : 0;
same((float) $rate(), 1.0, 'nothing changed by the refused files');
$imp = Runtime::importConfig($env1, 'owner');
same($imp['replay'], false, 'first import');
same($engine->config('prog-points')['expiry'], ['mode' => 'after_days', 'days' => 365], 'imported expiry');
same(Runtime::importConfig($env1, 'owner')['replay'], true, 'the same file again changes nothing');
throws(fn() => Runtime::importConfig($sign($payload(1, 'bp-1', 3), $seed), 'owner'), '/not newer/', 'reused version');
throws(fn() => Runtime::importConfig($sign($payload(2, 'someone-elses'), $seed), 'owner'), '/different business/', 'another business');
Runtime::importConfig($sign($payload(2, 'bp-1', 2), $seed), 'owner');
same(Runtime::displayRates(), ['pointsPerEuro' => 2, 'stampGoal' => 4, 'stampRewardName' => 'Patiekalas dovanų už pilną kortelę'], 'display rates follow the imported programs');
// reward wording: program-file rewards reach the kit catalogue; a later file renames only what nobody renamed here
same(Db::value('SELECT name FROM Reward WHERE id = ?', ['cfg-hot-drink']), 'Kava arba arbata dovanų', 'version 2 renamed the reward the kit had not touched');
Db::exec('UPDATE Reward SET name = ? WHERE id = ?', ['Mūsų kava', 'cfg-hot-drink']);
Runtime::refreshPrograms();
same(Db::value('SELECT name FROM Reward WHERE id = ?', ['cfg-hot-drink']), 'Mūsų kava', 'a name the staff chose is kept');
Runtime::setStampRewardName('Nemokamas falafelis', 'staff1');
same(Runtime::displayRates()['stampRewardName'], 'Nemokamas falafelis', 'own stamp reward name');
same(Loyalty::memberView('u1')['stampRewardName'], 'Nemokamas falafelis', 'member page shows the own name');
throws(fn() => Runtime::setStampRewardName('Taurė vyno', 'staff1'), '/Alkoholis/', 'alcohol name refused');
throws(fn() => Runtime::setStampRewardName('10 € grynaisiais', 'staff1'), '/pinigai/', 'cash name refused');
check(Runtime::rewardNameProblem('Loterijos bilietas') !== null, 'a draw is refused');
Runtime::setStampRewardName(null, 'staff1');
same(Runtime::displayRates()['stampRewardName'], 'Patiekalas dovanų už pilną kortelę', 'clearing the own name returns to the program file');
$ok('reward wording: program-file rewards reach the catalogue; staff renames survive later files; no alcohol, cash or draws');
$user('u6', 'carl2@example.lt', 'Carl2');
Loyalty::enrolMember('u6', ['consent' => true, 'adultConfirmed' => true]);
$order('o7', ['userId' => 'u6', 'customerName' => 'Carl2', 'email' => 'carl2@example.lt', 'total' => 5, 'itemsJson' => $lines(['m-food', 'x', 5, 1]), 'createdAt' => $ms('2026-04-01T12:00:00Z'), 'paidAt' => $ms('2026-04-01T12:05:00Z')]);
same(Loyalty::awardForOrder($o('o7')), ['points' => 10, 'stamps' => 1], 'the imported rate (2 points per euro) applies');
$ok('signed configuration: refused when unsigned, tampered, for another business or older; accepted once; rules match the file');

// ---- the full stamp card ------------------------------------------------------------------------------------------------------
$c6 = Loyalty::contactForUser('u6');
$stamps6 = array_values(array_filter($engine->accountsOfSubject($c6['id']), fn($a) => $a['programKey'] === 'stamps'))[0];
throws(fn() => Loyalty::redeemStampCard('u6'), '/neužpildyta/', 'card not full');
$engine->run($stamps6['id'], ['type' => 'earn', 'key' => 'more-stamps', 'amount' => 3, 'sourceType' => 'test', 'sourceId' => 's']);
same(Loyalty::memberView('u6')['profile']['stampCardReady'], true, 'card ready');
$card = Loyalty::redeemStampCard('u6', 'card-1');
check(str_starts_with($card['code'], 'ALMA-'), 'card voucher');
same(Loyalty::useVoucher($card['code'])['status'], 'used', 'card voucher used');
same($engine->history($stamps6['id'])['account']['balance'], 0, 'card spent');
$ok('a full stamp card redeems once into a voucher');

// ---- merging two customers ----------------------------------------------------------------------------------------------------
$user('u7', 'merge-a@example.lt', 'MergeA'); $user('u8', 'merge-b@example.lt', 'MergeB');
Loyalty::enrolMember('u7', ['consent' => true, 'adultConfirmed' => true]); Loyalty::enrolMember('u8', ['consent' => true, 'adultConfirmed' => true]);
$m7 = Loyalty::contactForUser('u7'); $m8 = Loyalty::contactForUser('u8');
$pts = fn(array $c) => array_values(array_filter($engine->accountsOfSubject($c['id']), fn($a) => $a['programKey'] === 'points'))[0];
$engine->run($pts($m8)['id'], ['type' => 'earn', 'key' => 'seed-8', 'amount' => 50, 'sourceType' => 'test', 'sourceId' => 'x']);
$r = $contacts->merge($m7['id'], $m8['id'], ['by' => 'owner', 'now' => Units::now()]);
same($r['refusal'], 'needs_approval', 'two funded accounts need an approval');
$req = $contacts->requestMergeApproval($m7['id'], $m8['id'], ['by' => 'staff1', 'now' => Units::now(), 'reason' => 'Same person']);
$self = $engine->decideRequest($req['id'], ['by' => 'staff1', 'approve' => true, 'now' => Units::now(), 'role' => 'staff']);
check(!$self['ok'], 'nobody approves their own request');
$done = $engine->decideRequest($req['id'], ['by' => 'owner', 'approve' => true, 'now' => Units::now(), 'role' => 'owner']);
check($done['ok'] && $done['approval']['state'] === 'approved', 'the owner approves');
$merged = $contacts->merge($m7['id'], $m8['id'], ['by' => 'owner', 'now' => Units::now(), 'approvalId' => $req['id']]);
check($merged['ok'], 'merge applied');
same($pts($m7)['balance'], 62, 'the survivor holds both balances (6 + 6 welcome + 50)');
same($contacts->resolve($m8['id'])['id'], $m7['id'], 'the merged contact resolves to the survivor');
same($contacts->merge($m7['id'], $m8['id'], ['by' => 'owner', 'now' => Units::now(), 'approvalId' => $req['id']])['refusal'], 'already_merged', 'merging twice is refused');
$ok('merge: two funded balances need a second person; the approval is bound to the pair; value moves once');

// ---- erasure and retention -------------------------------------------------------------------------------------------------
$erased = Loyalty::eraseMember('u4', 'member:u4');
same($erased['forfeited'], 36, 'forfeited');
$row = Db::one('SELECT subject_id, status FROM eng_accounts WHERE id = ?', [$a4['id']]);
check(str_starts_with($row['subject_id'], 'erased:'), 'unlinked');
same($row['status'], 'closed', 'closed');
same(Invariants::checkAccount($engine->history($a4['id']) + ['shortfall' => 'block']), [], 'books balance after erasure');
$sweep = $engine->retentionSweep('2029-01-01T00:00:00.000Z');
check(count($sweep['closed']) >= 3, 'every account inactive for 24 months is closed');
same($engine->retentionSweep('2029-02-01T00:00:00.000Z')['closed'], [], 'repeating the sweep changes nothing');
foreach (Db::all('SELECT id FROM eng_accounts') as $a) same(Invariants::checkAccount($engine->history($a['id']) + ['shortfall' => 'block']), [], 'books balance for ' . $a['id']);
$ok('erasure and 24-month retention: value written off, people unlinked, books still balance');

echo json_encode(['runtime' => 'native PHP + PDO SQLite on the kit seed schema', 'php' => PHP_VERSION, 'checks' => $checks, 'status' => 'PASS'], JSON_PRETTY_PRINT), "\n";
