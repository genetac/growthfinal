<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Rewards and redemptions. The price always comes from the reward record on the server; a client price is ignored and flagged. */
final class Rewards
{
    private const MOVES = [
        'requested' => ['awaiting_approval', 'held', 'cancelled'],
        'awaiting_approval' => ['held', 'cancelled'],
        'held' => ['fulfilled', 'cancelled', 'lapsed'],
        'fulfilled' => ['reversed'],
        'cancelled' => [], 'lapsed' => [], 'reversed' => [],
    ];

    /** input = reward, programId, now, memberCount, committed, clientPrice?, programApprovalAbove? */
    public static function checkRedeem(array $in): array
    {
        $r = $in['reward'];
        $above = $r['approvalAbove'] ?? $in['programApprovalAbove'] ?? null;
        $base = ['cost' => $r['cost'], 'needsApproval' => $above !== null && $r['cost'] > $above, 'clientPriceIgnored' => isset($in['clientPrice']) && $in['clientPrice'] !== $r['cost']];
        $no = fn(string $refusal) => ['ok' => false, 'refusal' => $refusal] + $base;
        if ($r['programId'] !== $in['programId']) return $no('program_mismatch');
        if (!empty($r['restricted']) || !empty($r['cashValue']) || !empty($r['luckBased']) || $r['fulfilment'] === 'donation') return $no('reward_not_allowed');
        if ($r['status'] !== 'active') return $no('reward_inactive');
        if (!empty($r['availableFrom']) && Units::ms($in['now']) < Units::ms($r['availableFrom'])) return $no('reward_not_started');
        if (!empty($r['availableUntil']) && Units::ms($in['now']) >= Units::ms($r['availableUntil'])) return $no('reward_ended');
        if ($r['stock'] !== null && $in['committed'] >= $r['stock']) return $no('out_of_stock');
        if ($r['perMemberLimit'] !== null && $in['memberCount'] >= $r['perMemberLimit']) return $no('member_limit_reached');
        if (!empty($r['minTier']) && (!isset($in['tierRanks']) || $in['tierRanks']['member'] < $in['tierRanks']['required'])) return $no('tier_required');
        return ['ok' => true, 'refusal' => null] + $base;
    }

    public static function canMove(string $from, string $to): bool { return in_array($to, self::MOVES[$from] ?? [], true); }

    public static function move(array $r, string $to, string $at, array $patch = []): array
    {
        if (!self::canMove($r['state'], $to)) throw new EngagementError('invalid_move', "redemption {$r['id']} cannot go from {$r['state']} to $to");
        $settled = in_array($to, ['fulfilled', 'cancelled', 'lapsed', 'reversed'], true);
        return array_merge($r, $patch, ['state' => $to, 'settledAt' => $settled ? $at : $r['settledAt']]);
    }

    /** Readable, unambiguous voucher code: no 0/O or 1/I. */
    public static function voucherCode(string $prefix, ?callable $random = null): string
    {
        $alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
        $s = '';
        for ($i = 0; $i < 8; $i++) $s .= $alphabet[$random ? (int) floor($random() * 32) : random_int(0, 31)];
        $p = substr(preg_replace('/[^A-Z0-9]/', '', strtoupper($prefix)) ?? '', 0, 4);
        if ($p === '') $p = 'RWD';
        return $p . '-' . substr($s, 0, 4) . '-' . substr($s, 4);
    }
}
