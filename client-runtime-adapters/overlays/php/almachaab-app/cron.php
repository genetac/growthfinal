<?php
/**
 * cPanel → Cron Jobs (no HTTP, no secret in URLs):
 *   php ~/almachaab-app/cron.php cleanup          (daily)  — expired rate-limit rows
 *   php ~/almachaab-app/cron.php winback [days]   (optional, when the loyalty pilot is on)
 *   php ~/almachaab-app/cron.php engagement-reconcile  (every 15 minutes, when loyalty is on)
 *   php ~/almachaab-app/cron.php retention             (monthly)
 *   php ~/almachaab-app/cron.php campaigns             (hourly; does nothing while marketing e-mail is off)
 *   php ~/almachaab-app/cron.php backup [dir]     (daily) — consistent copy of the database into data/backups (or dir)
 *   php ~/almachaab-app/cron.php restore-check FILE — checks a backup can be restored (opens only that file)
 *   php ~/almachaab-app/cron.php integrity        — read-only ledger check (after a restore, an update, or when in doubt)
 *   php ~/almachaab-app/cron.php check            — server readiness report
 *   ALMA_OWNER_PASSWORD=… php cron.php owner-password — set the /admin owner password (demo/containers)
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';

$cmd = $argv[1] ?? 'check';
try {
    switch ($cmd) {
        case 'outbox':
            echo json_encode(['effects'=>Alma\Outbox::drain(25),'expired'=>Alma\Orders::expireUnpaidInventory()],JSON_UNESCAPED_UNICODE),"\n";break;
        case 'outbox-resolve':
            Alma\Outbox::resolve((string)($argv[2]??''),(string)($argv[3]??''),(string)($argv[4]??''),(string)($argv[5]??''),'cli-operator');echo "resolution recorded\n";break;
        case 'cleanup':
            $n = Alma\Db::exec('DELETE FROM RateLimit WHERE resetAt < ?', [Alma\Db::now()]);
            echo "removed {$n} expired rate-limit rows\n";
            break;
        case 'winback':
            $r = Alma\Loyalty::winBack(['days' => (int) ($argv[2] ?? 14), 'sendEmail' => false]);
            echo json_encode($r, JSON_UNESCAPED_UNICODE), "\n";
            break;
        case 'engagement-reconcile':
            echo json_encode(Alma\Api\LoyaltyApi::reconcile(), JSON_UNESCAPED_UNICODE), "\n";
            break;
        case 'campaigns':
            echo json_encode(Alma\MarketingEmail::sendDue(), JSON_UNESCAPED_UNICODE), "\n";
            break;
        case 'retention':
            echo json_encode(Alma\Api\LoyaltyApi::retention(), JSON_UNESCAPED_UNICODE), "\n";
            break;
        case 'owner-password':
            $pw = (string) getenv('ALMA_OWNER_PASSWORD');
            if (mb_strlen($pw) < 12) throw new RuntimeException('ALMA_OWNER_PASSWORD must be at least 12 characters');
            $admin = Alma\Settings::all()['admin'];
            Alma\Settings::set('admin', array_merge($admin, ['passwordHash' => Alma\Password::hash($pw), 'sessionVersion' => (int) ($admin['sessionVersion'] ?? 0) + 1]));
            echo "owner password set\n";
            break;
        case 'backup':
            echo json_encode(Alma\Engagement\Operations::backup(isset($argv[2]) ? (string) $argv[2] : null), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), "\n";
            break;
        case 'restore-check':
            $r = Alma\Engagement\Operations::restoreCheck((string) ($argv[2] ?? ''));
            echo json_encode($r, JSON_UNESCAPED_UNICODE), "\n";
            if (!$r['ok']) exit(1);
            break;
        case 'integrity':
            $r = Alma\Engagement\Operations::integrity();
            echo json_encode($r, JSON_UNESCAPED_UNICODE), "\n";
            if (!$r['ok']) exit(1);
            break;
        case 'check':
            foreach (Alma\Health::checks() as $name => [$ok, $note]) printf("%-4s %-28s %s\n", $ok ? 'OK' : 'FAIL', $name, $note);
            break;
        default:
            fwrite(STDERR, "unknown command: {$cmd}\n");
            exit(2);
    }
} catch (Throwable $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}
