<?php
/**
 * Replays the engine's golden vectors (vectors/ledger-v1.json, vectors/policy-v1.json) against the PHP port.
 * Outcomes, refusals, deltas, balances, keys, totals and every policy decision must match the TypeScript engine exactly.
 *
 *   php local-test/vectors.php [vectors-dir]
 *
 * The default directory is local-test/vectors, copied into the kit by the kit builder from vendor/growth-engagement/vectors.
 * Exit status 0 = every vector matches. Writes nothing.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
spl_autoload_register(static function (string $class): void {
    if (strncmp($class, 'Alma\\', 5) !== 0) return;
    $file = dirname(__DIR__) . '/almachaab-app/src/' . str_replace('\\', '/', substr($class, 5)) . '.php';
    if (is_file($file)) require $file;
});

use Alma\Engagement\{MemoryStore, Vectors};

$dir = $argv[1] ?? __DIR__ . '/vectors';
$ledger = json_decode((string) file_get_contents("$dir/ledger-v1.json"), true, 512, JSON_THROW_ON_ERROR);
$policy = json_decode((string) file_get_contents("$dir/policy-v1.json"), true, 512, JSON_THROW_ON_ERROR);

$problems = [];
$checked = 0;
foreach ($ledger['scenarios'] as $sc) {
    $problems = [...$problems, ...Vectors::ledgerScenario($sc, $checked)];
}
$problems = [...$problems, ...Vectors::policy($policy, $checked)];

if ($problems) {
    fwrite(STDERR, count($problems) . " mismatch(es) against the golden vectors:\n- " . implode("\n- ", array_slice($problems, 0, 40)) . "\n");
    exit(1);
}
echo json_encode(['status' => 'PASS', 'php' => PHP_VERSION, 'vectorsChecked' => $checked, 'ledgerScenarios' => count($ledger['scenarios'])]), "\n";
