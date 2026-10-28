<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Whole-number value handling and time. Points, stamps and credits are integers; money is integer minor
 * units. PHP integers are 64-bit on every supported host; products that could overflow use exact decimal strings.
 * Times are ISO-8601 UTC strings with milliseconds, exactly as the TypeScript engine writes them.
 */
final class Units
{
    public const MAX_SAFE = 9007199254740991;

    public static function assertWhole(mixed $v, string $label, int $min = 0, int $max = self::MAX_SAFE): int
    {
        if (!is_int($v) || $v < $min || $v > $max) throw new EngagementError('invalid_amount', "$label must be a whole number between $min and $max");
        return $v;
    }

    /** floor(amountMinor * points / perMinor) without float drift. */
    public static function rateAward(int $amountMinor, int $points, int $perMinor): int
    {
        self::assertWhole($amountMinor, 'amountMinor');
        self::assertWhole($points, 'points');
        self::assertWhole($perMinor, 'perMinor', 1);
        return self::mulDiv($amountMinor, $points, $perMinor);
    }

    /** floor(a*b/c) for non-negative ints, exact even when a*b does not fit in 64 bits. */
    public static function mulDiv(int $a, int $b, int $c): int
    {
        if ($a === 0 || $b === 0) return 0;
        if ($a <= intdiv(PHP_INT_MAX, $b)) return intdiv($a * $b, $c);
        // Long multiplication and division on decimal strings.
        $digits = array_reverse(str_split((string) $a));
        $mult = $b;
        $carry = 0;
        $prod = [];
        foreach ($digits as $d) {
            $cur = (int) $d * $mult + $carry;
            $prod[] = $cur % 10;
            $carry = intdiv($cur, 10);
        }
        while ($carry > 0) { $prod[] = $carry % 10; $carry = intdiv($carry, 10); }
        $number = array_reverse($prod);
        $rem = 0;
        $quotient = '';
        foreach ($number as $d) {
            $rem = $rem * 10 + $d;
            $q = intdiv($rem, $c);
            $rem -= $q * $c;
            $quotient .= (string) $q;
        }
        $quotient = ltrim($quotient, '0');
        return $quotient === '' ? 0 : (int) $quotient;
    }

    /** points per currency unit as an exact rate (hundredths over minorPerUnit*100). */
    public static function rateFromDecimal(float|int $pointsPerUnit, int $minorPerUnit = 100): array
    {
        if (!is_finite((float) $pointsPerUnit) || $pointsPerUnit < 0) throw new EngagementError('invalid_rate');
        return ['points' => (int) round($pointsPerUnit * 100), 'perMinor' => $minorPerUnit * 100];
    }

    public static function ms(string $iso): int
    {
        $d = new \DateTimeImmutable($iso, new \DateTimeZone('UTC'));
        return $d->getTimestamp() * 1000 + (int) $d->format('v');
    }

    public static function iso(int $ms): string
    {
        $s = intdiv($ms, 1000);
        $milli = $ms - $s * 1000;
        if ($milli < 0) { $s -= 1; $milli += 1000; }
        return gmdate('Y-m-d\TH:i:s', $s) . sprintf('.%03dZ', $milli);
    }

    public static function now(): string
    {
        return self::iso((int) floor(microtime(true) * 1000));
    }

    public static function addDays(string $iso, int $days): string
    {
        return self::iso(self::ms($iso) + $days * 86_400_000);
    }

    public static function before(string $a, string $b): bool { return self::ms($a) < self::ms($b); }
    public static function notAfter(string $a, string $b): bool { return self::ms($a) <= self::ms($b); }

    /** UUID v4. */
    public static function uuid(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        $h = bin2hex($b);
        return substr($h, 0, 8) . '-' . substr($h, 8, 4) . '-' . substr($h, 12, 4) . '-' . substr($h, 16, 4) . '-' . substr($h, 20);
    }

    /** JSON stringify the way vectors and stored configs expect (no escaping of slashes or unicode). */
    public static function json(mixed $v): string
    {
        return json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }
}
