<?php
declare(strict_types=1);
use Alma\{Config, Db};
use Alma\Engagement\{ContactStore, PrivacyStore, Program, Store};
define('ALMA_APP_DIR', __DIR__ . '/almachaab-app');
spl_autoload_register(function (string $class) {
    if (!str_starts_with($class, 'Alma\\')) return;
    $file = ALMA_APP_DIR . '/src/' . str_replace('\\', '/', substr($class, 5)) . '.php';
    if (is_file($file)) require $file;
});
set_exception_handler(function (Throwable $e) { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . ' at ' . basename($e->getFile()) . ':' . $e->getLine() . "\n"); exit(1); });
function check(bool $ok, string $label): void { if (!$ok) throw new RuntimeException('FAIL: ' . $label); }
function same(mixed $actual, mixed $expected, string $label): void { if ($actual !== $expected) throw new RuntimeException('FAIL: ' . $label . ' ' . json_encode([$actual, $expected])); }
$dir = sys_get_temp_dir() . '/php-merge-privacy-' . bin2hex(random_bytes(6)); mkdir($dir);
$path = $dir . '/test.db'; (new PDO('sqlite:' . $path))->exec((string) file_get_contents(ALMA_APP_DIR . '/data/seed.sql'));
Config::load(['db_path' => $path, 'engagement_config_public_key' => '']);
$engine = new Store('one'); $engine->migrate(); $contacts = new ContactStore($engine); $privacy = new PrivacyStore($engine);
$now = '2026-11-02T12:00:00.000Z';
$add = function(string $name, string $email) use ($contacts, $now): string { $r = $contacts->ensure(['name' => $name, 'email' => $email, 'createdFrom' => 'staff', 'now' => $now]); return $r['contact']['id']; };
if (($argv[1] ?? '') === 'behavior') {
    $engine->addProgram('points', Program::blueprintFor('restaurant', ['mode' => 'team'])['programs'][0], $now);
    $first=$add('First', 'first@example.test'); $middle=$add('Middle', 'middle@example.test'); $root=$add('Root', 'root@example.test');
    $contacts->recordConsent($first, 'marketing_email', 'granted', ['version' => 'original-grant', 'source' => 'fixture', 'at' => '2026-11-01T00:00:00.000Z']);
    $contacts->recordConsent($first, 'marketing_email', 'withdrawn', ['version' => 'original-withdrawal', 'source' => 'fixture', 'at' => $now]);
    $a=$contacts->enrol('points', $first, ['consentVersion' => 'terms', 'adultConfirmedAt' => $now, 'now' => $now]);
    $b=$contacts->enrol('points', $middle, ['consentVersion' => 'terms', 'adultConfirmedAt' => $now, 'now' => $now]);
    foreach ([[$a,30],[$b,50]] as [$account,$amount]) $engine->run($account['id'], ['type' => 'earn', 'key' => 'earn-' . $account['id'], 'amount' => $amount, 'sourceType' => 'test', 'sourceId' => $account['id']], $now);
    $approval=$contacts->requestMergeApproval($middle, $first, ['by' => 'staff', 'now' => $now, 'reason' => 'same person']);
    check($engine->decideRequest($approval['id'], ['by' => 'manager', 'approve' => true, 'now' => $now, 'role' => 'staff'])['ok'], 'approve funded merge');
    check($contacts->merge($middle, $first, ['by' => 'staff', 'now' => $now, 'approvalId' => $approval['id']])['ok'], 'first merge');
    check($contacts->merge($root, $middle, ['by' => 'staff', 'now' => $now])['ok'], 'second merge');
    $out=$privacy->exportContact($first, false);
    same($out['contact']['id'], $root, 'survivor'); same(count($out['contact']['mergedFrom']), 2, 'all merged aliases');
    check(in_array('first@example.test', array_column($out['mergedContacts'], 'email'), true), 'old contact identifiers included');
    check(in_array('original-grant', array_column($out['consents'], 'version'), true), 'oldest consent');
    same(count($out['accounts']), 2, 'both account histories');
    same($contacts->erase($first, ['actor' => 'owner', 'now' => $now]), ['forfeited' => 80, 'accounts' => 2], 'family erasure');
    foreach ([$first,$middle,$root] as $id) { $c=$contacts->get($id); same([$c['name'],$c['emailNorm'],$c['phoneNorm'],$c['userId'],$c['pseudonymized']], ['',null,null,null,true], 'alias stripped'); }
    foreach ([$a,$b] as $account) check(str_starts_with((string) Db::value('SELECT subject_id FROM eng_accounts WHERE id = ?', [$account['id']]), 'erased:'), 'account unlinked');
    same($contacts->erase($root, ['actor' => 'owner', 'now' => $now]), ['forfeited' => 0, 'accounts' => 0], 'erasure replay');
} elseif (($argv[1] ?? '') === 'boundaries') {
    $first=$add('Original', 'original@example.test'); $root=$first;
    $contacts->recordConsent($first, 'marketing_email', 'granted', ['version' => 'first-version', 'source' => 'fixture', 'at' => $now]);
    for ($i=0; $i<24; $i++) { $next=$add('Alias ' . $i, 'alias' . $i . '@example.test'); check($contacts->merge($next,$root,['by'=>'owner','now'=>$now])['ok'], 'chain merge'); $root=$next; }
    $out=$privacy->exportContact($first, false); same(count($out['contact']['mergedFrom']),24,'all ancestors'); check(in_array('first-version',array_column($out['consents'],'version'),true),'old history');
    $otherEngine=new Store('two');$other=new ContactStore($otherEngine);$foreign=$other->ensure(['name'=>'Foreign','email'=>'foreign@example.test','createdFrom'=>'staff','now'=>$now])['contact']['id'];
    same((new PrivacyStore($otherEngine))->exportContact($first,false), null, 'cross-business export');
    try { $other->erase($first,['actor'=>'owner','now'=>$now]); throw new RuntimeException('FAIL: cross-business erase succeeded'); } catch (Alma\Engagement\EngagementError $e) { check($e->errorCode === 'unknown_contact','foreign contact refused'); }
    Db::exec('UPDATE eng_contacts SET merged_into = ? WHERE id = ?', [$first,$root]);
    same($contacts->resolve($first), null, 'cycle refused');
    try { $contacts->erase($first,['actor'=>'owner','now'=>$now]); throw new RuntimeException('FAIL: cyclic erase succeeded'); } catch (Alma\Engagement\EngagementError $e) { check($e->errorCode === 'unknown_contact','cycle rejected'); }
    same($contacts->get($first)['name'],'Original','cycle left data intact');
    Db::exec('UPDATE eng_contacts SET merged_into = NULL WHERE id = ?', [$root]);
    Db::pdo()->exec("CREATE TRIGGER fixture_fail BEFORE UPDATE OF pseudonymized_at ON eng_contacts WHEN NEW.pseudonymized_at IS NOT NULL BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
    try { $contacts->erase($first,['actor'=>'owner','now'=>$now]); throw new RuntimeException('FAIL: write failure ignored'); } catch (PDOException $e) { check(str_contains($e->getMessage(),'fixture failure'),'write failure observed'); }
    same($contacts->get($first)['name'],'Original','transaction rolled back');same($other->get($foreign)['name'],'Foreign','other business untouched');
} else throw new InvalidArgumentException('Use behavior or boundaries');
echo json_encode(['status'=>'PASS','case'=>$argv[1],'php'=>PHP_VERSION]), "\n";
