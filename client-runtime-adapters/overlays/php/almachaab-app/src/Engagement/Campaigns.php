<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Marketing e-mail campaign decisions (KIT-CRM-2). Port of campaigns.ts; replayed against the golden vectors. */
final class Campaigns
{
    public const AUDIENCES = ['all', 'active', 'at_risk', 'lapsed'];
    public const LIMITS = ['subject' => [3, 120], 'body' => [10, 5000]];
    private const EXCLUSIONS = ['no_email', 'no_consent', 'withdrawn', 'suppressed', 'erased', 'merged', 'outside_audience', 'already_sent'];

    public static function validate(array $c): array
    {
        $out = [];
        $rawS = is_string($c['subject'] ?? null) ? $c['subject'] : '';
        $s = is_string($c['subject'] ?? null) ? trim($c['subject']) : '';
        $b = is_string($c['body'] ?? null) ? trim($c['body']) : '';
        [$s0, $s1] = self::LIMITS['subject']; [$b0, $b1] = self::LIMITS['body'];
        if (mb_strlen($s) < $s0 || mb_strlen($s) > $s1) $out[] = "subject: {$s0}–{$s1} characters";
        if (preg_match('/[\r\n]/', $rawS)) $out[] = 'subject: one line only';
        if (mb_strlen($b) < $b0 || mb_strlen($b) > $b1) $out[] = "body: {$b0}–{$b1} characters";
        if (!in_array($c['audience'] ?? null, self::AUDIENCES, true)) $out[] = 'audience: one of ' . implode(', ', self::AUDIENCES);
        return $out;
    }

    public static function emailHash(string $emailNorm): string { return hash('sha256', 'marketing_email:' . strtolower(trim($emailNorm))); }

    public static function isSuppressed(?string $suppressedAt, ?string $grantAt): bool
    {
        if (!$suppressedAt) return false;
        return !$grantAt || Units::ms($grantAt) <= Units::ms($suppressedAt);
    }

    public static function exclusionOf(array $r, string $audience, array $sent = []): ?string
    {
        if ($r['merged']) return 'merged';
        if ($r['pseudonymized']) return 'erased';
        if (!$r['emailNorm']) return 'no_email';
        if (isset($sent[$r['contactId']])) return 'already_sent';
        $c = Consent::current($r['consents'])['marketing_email'] ?? null;
        if (!$c) return 'no_consent';
        if ($c['state'] !== 'granted') return 'withdrawn';
        if (self::isSuppressed($r['suppressedAt'], $c['at'])) return 'suppressed';
        if ($audience !== 'all' && $r['recency'] !== $audience) return 'outside_audience';
        return null;
    }

    /** sent: list of contact ids. → ['eligible' => sorted ids, 'excluded' => counts] */
    public static function audience(array $rows, string $audience, array $sent = []): array
    {
        $sentSet = array_flip($sent);
        $excluded = array_fill_keys(self::EXCLUSIONS, 0);
        $eligible = [];
        foreach ($rows as $r) {
            $why = self::exclusionOf($r, $audience, $sentSet);
            if ($why) $excluded[$why]++; else $eligible[] = $r['contactId'];
        }
        sort($eligible, SORT_STRING);
        return ['eligible' => $eligible, 'excluded' => $excluded];
    }

    /** in = by, role, mode, firstEver, now */
    public static function approve(array $c, array $in): array
    {
        if ($c['state'] !== 'draft') return ['ok' => false, 'refusal' => 'not_draft'];
        if (!$c['dryRunAt']) return ['ok' => false, 'refusal' => 'no_dry_run'];
        if (!$c['dryRunCount']) return ['ok' => false, 'refusal' => 'empty_audience'];
        if (($in['firstEver'] || $in['mode'] === 'solo') && $in['role'] !== 'owner') return ['ok' => false, 'refusal' => 'owner_required'];
        if ($in['mode'] === 'team' && $in['by'] === $c['createdBy']) return ['ok' => false, 'refusal' => 'self_approval'];
        return ['ok' => true, 'campaign' => array_merge($c, ['state' => 'approved', 'approvedBy' => $in['by'], 'approvedAt' => $in['now']])];
    }

    public static function batchSize(int $waiting, int $sentToday, array $limits): int
    {
        return max(0, min($waiting, $limits['perRun'], $limits['perDay'] - $sentToday));
    }

    // ---- one-click unsubscribe ----

    public static function b64url(string $raw): string { return rtrim(strtr(base64_encode($raw), '+/', '-_'), '='); }

    /** HMAC-SHA256(SHA-256(secret), label): the same bytes the Node kit derives from the same secret. */
    public static function unsubscribeKey(string $secret): string
    {
        return hash_hmac('sha256', 'growth-engagement/unsubscribe/v1', hash('sha256', $secret, true), true);
    }

    public static function unsubscribeToken(string $key, string $contactId, string $campaignId): string
    {
        $body = self::b64url(json_encode(['c' => $contactId, 'k' => $campaignId, 'p' => 'marketing_email'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        return $body . '.' . self::b64url(hash_hmac('sha256', $body, $key, true));
    }

    /** → ['contactId' => …, 'campaignId' => …] or null */
    public static function verifyUnsubscribeToken(string $key, mixed $token): ?array
    {
        if (!is_string($token) || strlen($token) > 600 || !preg_match('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/', $token)) return null;
        [$body, $mac] = explode('.', $token, 2);
        if (!hash_equals(self::b64url(hash_hmac('sha256', $body, $key, true)), $mac)) return null;
        try { $v = json_decode((string) ConfigEnvelope::b64urlDecode($body), true, 8, JSON_THROW_ON_ERROR); } catch (\Throwable) { return null; }
        if (!is_array($v) || !is_string($v['c'] ?? null) || !is_string($v['k'] ?? null) || ($v['p'] ?? null) !== 'marketing_email') return null;
        return ['contactId' => $v['c'], 'campaignId' => $v['k']];
    }
}
