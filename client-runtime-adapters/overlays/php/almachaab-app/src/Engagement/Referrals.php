<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Referrals (VALUE-REFER-4). Port of packages/engagement-core/src/referrals.ts. */
final class Referrals
{
    public static function normEmail(?string $e): ?string
    {
        if ($e === null || $e === '') return null;
        $parts = explode('@', strtolower(trim($e)));
        $local = $parts[0]; $domain = $parts[1] ?? '';
        if ($domain === '') return null;
        $base = explode('+', $local)[0];
        return ($domain === 'gmail.com' || $domain === 'googlemail.com' ? str_replace('.', '', $base) : $base) . '@' . $domain;
    }

    public static function normPhone(?string $p): ?string
    {
        if ($p === null || $p === '') return null;
        $d = preg_replace('/^00/', '', preg_replace('/\D/', '', $p));
        return $d === '' ? null : $d;
    }

    public static function normCode(string $c): string { return substr(preg_replace('/[^A-Z0-9]/', '', strtoupper($c)), 0, 16); }

    /** Reasons to stop a referral before it can pay. Persons: contactId, email?, phone?, householdKey?. */
    public static function fraudSignals(array $referrer, array $referee, bool $alreadyReferred): array
    {
        $flags = [];
        if ($referrer['contactId'] === $referee['contactId']) $flags[] = 'self_referral';
        $e1 = self::normEmail($referrer['email'] ?? null); $e2 = self::normEmail($referee['email'] ?? null);
        if ($e1 && $e2 && $e1 === $e2) $flags[] = 'same_email';
        $p1 = self::normPhone($referrer['phone'] ?? null); $p2 = self::normPhone($referee['phone'] ?? null);
        if ($p1 && $p2 && $p1 === $p2) $flags[] = 'same_phone';
        if (!empty($referrer['householdKey']) && $referrer['householdKey'] === ($referee['householdKey'] ?? null)) $flags[] = 'same_household';
        if ($alreadyReferred) $flags[] = 'already_referred';
        return $flags;
    }

    public static function qualify(array $r, array $activity, array $p): array
    {
        if ($r['state'] !== 'joined') return $r;
        if ($activity['contactId'] !== $r['refereeContactId'] || $activity['kind'] !== $p['qualifyingKind']) return $r;
        if ((int) ($activity['amountMinor'] ?? 0) < $p['minAmountMinor']) return $r;
        return [...$r, 'state' => 'qualified', 'qualifiedBy' => ['kind' => $activity['kind'], 'activityId' => $activity['id']]];
    }

    public static function payoutKeys(array $r): array { return ['referrer' => "referral:{$r['id']}:referrer", 'referee' => "referral:{$r['id']}:referee"]; }

    public static function referralCode(string $seed, ?callable $random = null): string
    {
        $alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
        $head = str_pad(substr(preg_replace('/[^A-Z]/', '', strtoupper($seed)), 0, 3), 3, 'X');
        $tail = '';
        for ($i = 0; $i < 5; $i++) $tail .= $alphabet[$random ? (int) floor($random() * 31) : random_int(0, 30)];
        return $head . $tail;
    }

    public const RELEASABLE_FLAGS = ['same_email', 'same_phone', 'same_household', 'existing_customer'];

    /** 'ok' | 'never_releasable' | 'not_allowed_by_policy' */
    public static function releaseCheck(array $flags, array $policy): string
    {
        if (in_array('self_referral', $flags, true) || in_array('already_referred', $flags, true)) return 'never_releasable';
        $allowed = array_values(array_intersect($policy['releasable'] ?? [], self::RELEASABLE_FLAGS));
        foreach ($flags as $f) if (!in_array($f, $allowed, true)) return 'not_allowed_by_policy';
        return 'ok';
    }
}
