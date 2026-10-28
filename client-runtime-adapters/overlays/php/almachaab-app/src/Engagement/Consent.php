<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Consent records (H4). Append-only: a withdrawal is a new row, never an edit. The latest row for a purpose decides. */
final class Consent
{
    public const PURPOSES = ['loyalty', 'push', 'marketing_email'];

    /** The deciding record per purpose. Later `at` wins; at the same instant a withdrawal wins. */
    public static function current(array $records): array
    {
        $out = [];
        foreach ($records as $r) {
            $cur = $out[$r['purpose']] ?? null;
            $a = Units::ms($r['at']);
            if (!$cur || $a > Units::ms($cur['at']) || ($a === Units::ms($cur['at']) && $r['state'] === 'withdrawn' && $cur['state'] === 'granted')) $out[$r['purpose']] = $r;
        }
        return $out;
    }

    public static function isGranted(array $records, string $purpose): bool { return (self::current($records)[$purpose]['state'] ?? null) === 'granted'; }

    /** The most careful reading wins: any withdrawal withdraws; otherwise any grant grants. */
    public static function merge(array $a, array $b): array
    {
        $ca = self::current($a);
        $cb = self::current($b);
        $out = [];
        foreach (self::PURPOSES as $p) {
            $states = array_values(array_filter([$ca[$p]['state'] ?? null, $cb[$p]['state'] ?? null]));
            if (!$states) continue;
            $out[$p] = in_array('withdrawn', $states, true) ? 'withdrawn' : 'granted';
        }
        return $out;
    }
}
