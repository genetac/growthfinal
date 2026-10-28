<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Retention (H4). Ledger amounts are kept for the life of the program; the link between an account and a person is not.
 * Decides who is due; the Store does the writing.
 */
final class Retention
{
    public const REMINDER_MONTHS = 18;
    public const CLOSE_MONTHS = 24;

    public static function addMonths(string $iso, int $months): string
    {
        $ms = Units::ms($iso);
        $d = (new \DateTimeImmutable('@' . intdiv($ms, 1000)))->setTimezone(new \DateTimeZone('UTC'));
        $milli = $ms - intdiv($ms, 1000) * 1000;
        $day = (int) $d->format('j');
        $total = (int) $d->format('Y') * 12 + ((int) $d->format('n') - 1) + $months;
        $year = intdiv($total, 12);
        $month = $total % 12 + 1;
        $last = (int) (new \DateTimeImmutable(sprintf('%04d-%02d-01', $year, $month), new \DateTimeZone('UTC')))->format('t');
        $date = new \DateTimeImmutable(sprintf('%04d-%02d-%02d %s', $year, $month, min($day, $last), $d->format('H:i:s')), new \DateTimeZone('UTC'));
        return Units::iso($date->getTimestamp() * 1000 + $milli);
    }

    /** candidates: accountId, status, referenceAt, consented, pseudonymized, remindedAt → list of ['accountId', 'action'] */
    public static function plan(array $candidates, string $now): array
    {
        $out = [];
        foreach ($candidates as $c) {
            if ($c['pseudonymized'] || $c['referenceAt'] === null) continue;
            if (Units::ms($now) >= Units::ms(self::addMonths($c['referenceAt'], self::CLOSE_MONTHS))) { $out[] = ['accountId' => $c['accountId'], 'action' => 'close_and_pseudonymize']; continue; }
            if ($c['status'] !== 'active' || !$c['consented'] || $c['remindedAt']) continue;
            if (Units::ms($now) >= Units::ms(self::addMonths($c['referenceAt'], self::REMINDER_MONTHS))) $out[] = ['accountId' => $c['accountId'], 'action' => 'remind'];
        }
        return $out;
    }

    public static function pseudonymToken(): string { return 'erased:' . Units::uuid(); }
}
