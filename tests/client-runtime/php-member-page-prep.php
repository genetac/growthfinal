<?php
/**
 * Helper for php-member-page-browser.mjs: prepares an extracted PHP kit for the browser check of the member page
 * and records completed orders. Local test data only; it never touches a real client's database.
 *
 *   php php-member-page-prep.php <kit> setup            fresh sample database, loyalty on, two tiers with a boost, referrals on
 *   php php-member-page-prep.php <kit> order <email> <euros>   a paid, completed order for that customer, with its points
 *   php php-member-page-prep.php <kit> owner <password>   sets a local owner password for the review page check
 */
declare(strict_types=1);

use Alma\{Config, Db, Json, Loyalty, Settings};
use Alma\Engagement\Runtime;

$kit = realpath($argv[1] ?? '') ?: exit("kit folder?\n");
define('ALMA_APP_DIR', $kit . '/almachaab-app');
spl_autoload_register(function (string $class) {
    if (!str_starts_with($class, 'Alma\\')) return;
    $f = ALMA_APP_DIR . '/src/' . str_replace('\\', '/', substr($class, 5)) . '.php';
    if (is_file($f)) require $f;
});
$db = ALMA_APP_DIR . '/data/custom.db';
if (($argv[2] ?? '') === 'setup') {
    @unlink($db);
    (new PDO('sqlite:' . $db))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
}
Config::load(['db_path' => $db, 'engagement_config_public_key' => '']);
if (($argv[2] ?? '') === 'setup') {
    Settings::put('loyalty', Json::encode(['enabled' => true, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0]));
    Settings::reset();
    Runtime::saveTierSettings(['enabled' => true, 'basis' => 'spend', 'benefits' => ['boost' => true], 'tiers' => [['name' => 'Sidabrinis', 'threshold' => 20, 'boostPct' => 10], ['name' => 'Auksinis', 'threshold' => 100, 'boostPct' => 20]]], 'owner', 'owner');
    Runtime::saveReferralSettings(['enabled' => true, 'referrerAward' => 30, 'refereeAward' => 10, 'minEuro' => 5, 'lapseDays' => 60], 'owner', 'owner');
    echo json_encode(['ok' => true, 'db' => $db]), "\n";
    exit(0);
}
if (($argv[2] ?? '') === 'order') {
    $email = strtolower((string) ($argv[3] ?? ''));
    $total = (float) ($argv[4] ?? 0);
    $user = Db::one('SELECT * FROM "User" WHERE email = ?', [$email]) ?? exit("no such customer\n");
    $id = 'b' . bin2hex(random_bytes(6));
    if (!Db::value('SELECT 1 FROM "MenuItem" WHERE id = ?', ['m-browser-food'])) Db::insert('MenuItem', ['id' => 'm-browser-food', 'categoryId' => Db::value('SELECT id FROM "Category" LIMIT 1'), 'name' => 'Hummus su duona', 'price' => 6.25]);
    $item = ['id' => 'm-browser-food', 'name' => 'Hummus su duona'];
    Db::insert('Order', ['id' => $id, 'number' => 'AC-' . $id, 'trackToken' => 't' . $id, 'type' => 'pickup', 'status' => 'completed', 'customerName' => (string) $user['name'], 'phone' => '', 'email' => $email,
        'itemsJson' => json_encode([['id' => $item['id'], 'name' => $item['name'], 'price' => $total, 'qty' => 1]]), 'total' => $total, 'paymentStatus' => 'paid', 'userId' => $user['id'], 'marketingConsent' => 0,
        'createdAt' => Db::now(), 'updatedAt' => Db::now(), 'paidAt' => Db::now()]);
    $r = Loyalty::awardForOrder(Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]));
    echo json_encode(['ok' => true, 'order' => $id, 'award' => $r]), "\n";
    exit(0);
}
if (($argv[2] ?? '') === 'owner') {
    $pw = (string) ($argv[3] ?? '');
    if (strlen($pw) < 12) exit("owner password: at least 12 characters\n");
    $admin = Settings::get('admin');
    Settings::set('admin', array_merge(is_array($admin) ? $admin : [], ['passwordHash' => \Alma\Password::hash($pw)]));
    echo json_encode(['ok' => true]), "\n";
    exit(0);
}
exit("usage: php php-member-page-prep.php <kit> setup | order <email> <euros> | owner <password>\n");
