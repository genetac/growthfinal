<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Outstanding value for the client's accountant. Read-only; the engine does not book anything. Points have no cash value. */
final class Liability
{
    public static function report(string $programId, string $now, array $accounts, array $lots, ?int $costPerUnitMinor = null): array
    {
        $live = [];
        foreach ($accounts as $a) if ($a['status'] !== 'closed') $live[$a['id']] = $a;
        $t = Units::ms($now);
        $day = 86_400_000;
        $expiry = ['within30Days' => 0, 'within90Days' => 0, 'later' => 0, 'never' => 0];
        $outstanding = 0;
        foreach ($lots as $l) {
            if (!isset($live[$l['accountId']]) || $l['state'] !== 'open' || $l['remaining'] <= 0) continue;
            $outstanding += $l['remaining'];
            if ($l['expiresAt'] === null) $expiry['never'] += $l['remaining'];
            else {
                $left = Units::ms($l['expiresAt']) - $t;
                if ($left <= 30 * $day) $expiry['within30Days'] += $l['remaining'];
                elseif ($left <= 90 * $day) $expiry['within90Days'] += $l['remaining'];
                else $expiry['later'] += $l['remaining'];
            }
        }
        return [
            'programId' => $programId, 'at' => $now, 'accounts' => count($live), 'outstanding' => $outstanding,
            'held' => array_sum(array_column($live, 'held')), 'debt' => array_sum(array_column($live, 'debt')), 'expiry' => $expiry,
            'estimatedCostMinor' => $costPerUnitMinor === null ? null : $outstanding * $costPerUnitMinor,
        ];
    }
}
