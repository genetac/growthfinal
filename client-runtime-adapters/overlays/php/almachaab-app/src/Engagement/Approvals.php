<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Control over manual changes to value.
 * Team mode: the person who asks can never be the person who approves.
 * Solo mode: the owner may approve their own request after a cool-off, for in-house changes only.
 * Balance transfers and bulk imports always need the Growth OS operator.
 */
final class Approvals
{
    public const DEFAULTS = ['mode' => 'solo', 'adjustFreeUpTo' => 20, 'redemptionApprovalAbove' => 100, 'coolOffHours' => 24];

    /** → ['required' => false] or ['required' => true, 'mode', 'coolOffHours', 'needs', 'selfApprovalAllowed'] */
    public static function requirementFor(array $s, string $subject, int $amount): array
    {
        $abs = abs($amount);
        $solo = $s['mode'] === 'solo';
        $base = ['required' => true, 'mode' => $s['mode'], 'coolOffHours' => $solo ? $s['coolOffHours'] : 0];
        switch ($subject) {
            case 'adjustment':
            case 'manual_activity':
                return $abs <= $s['adjustFreeUpTo'] ? ['required' => false] : $base + ['needs' => [], 'selfApprovalAllowed' => $solo];
            case 'redemption':
                return $s['redemptionApprovalAbove'] !== null && $abs > $s['redemptionApprovalAbove'] ? ['coolOffHours' => 0, 'needs' => [], 'selfApprovalAllowed' => $solo] + $base : ['required' => false];
            case 'tier_override':
            case 'referral_release':
                return $base + ['needs' => [], 'selfApprovalAllowed' => $solo];
            case 'balance_transfer':
                return ['coolOffHours' => 0, 'needs' => $solo ? ['operator'] : [], 'selfApprovalAllowed' => false] + $base;
            case 'bulk_import':
                return ['coolOffHours' => 0, 'needs' => ['owner', 'operator'], 'selfApprovalAllowed' => false] + $base;
        }
        throw new EngagementError('unknown_subject');
    }

    public static function request(array $in): array
    {
        if (mb_strlen(trim($in['reason'])) < 3) throw new EngagementError('reason_required');
        if (!is_int($in['amount']) || $in['amount'] === 0) throw new EngagementError('invalid_amount');
        $settings = $in['settings'] ?? (['mode' => 'team'] + self::DEFAULTS);
        $need = self::requirementFor($settings, $in['subject'], $in['amount']);
        $strict = $need['required'] ? $need : ['mode' => $settings['mode'], 'coolOffHours' => 0, 'needs' => [], 'selfApprovalAllowed' => false];
        $coolOff = $strict['mode'] === 'solo' && $strict['coolOffHours'] > 0 ? Units::iso(Units::ms($in['now']) + $strict['coolOffHours'] * 3_600_000) : null;
        return [
            'id' => $in['id'], 'subject' => $in['subject'], 'accountId' => $in['accountId'], 'amount' => $in['amount'], 'reason' => trim($in['reason']),
            'requestedBy' => $in['requestedBy'], 'requestedAt' => $in['now'], 'state' => 'pending', 'decidedBy' => null, 'decidedAt' => null,
            'lapsesAt' => Units::iso(Units::ms($in['now']) + ($in['lapseDays'] ?? 14) * 86_400_000),
            'mode' => $strict['mode'], 'coolOffUntil' => $coolOff, 'needs' => array_values($strict['needs']), 'grants' => [],
        ];
    }

    /** → ['ok' => true, 'request' => …] or ['ok' => false, 'refusal' => …] */
    public static function decide(array $req, array $in): array
    {
        if ($req['state'] !== 'pending') return ['ok' => false, 'refusal' => 'not_pending'];
        if (Units::ms($in['now']) >= Units::ms($req['lapsesAt'])) return ['ok' => false, 'refusal' => 'lapsed'];
        if (!$in['approve']) return ['ok' => true, 'request' => array_merge($req, ['state' => 'declined', 'decidedBy' => $in['by'], 'decidedAt' => $in['now']])];

        $role = $in['role'] ?? 'staff';
        $self = $in['by'] === $req['requestedBy'];
        $soloSelf = $self && $req['mode'] === 'solo' && count($req['needs']) === 0 && $req['subject'] !== 'balance_transfer' && $req['subject'] !== 'bulk_import';
        $twoParty = $self && count($req['needs']) >= 2;
        if ($self && !$soloSelf && !$twoParty) return ['ok' => false, 'refusal' => 'self_approval'];
        if ($soloSelf && $req['coolOffUntil'] !== null && Units::ms($in['now']) < Units::ms($req['coolOffUntil'])) return ['ok' => false, 'refusal' => 'cool_off'];
        if (count($req['needs']) > 0 && !in_array($role, $req['needs'], true)) return ['ok' => false, 'refusal' => 'role_not_allowed'];
        if (count($req['needs']) > 0) foreach ($req['grants'] as $g) if ($g['by'] === $in['by'] || $g['role'] === $role) return ['ok' => false, 'refusal' => 'already_granted'];

        $grants = [...$req['grants'], ['by' => $in['by'], 'role' => $role, 'at' => $in['now']]];
        $done = count($req['needs']) === 0;
        if (!$done) {
            $done = true;
            foreach ($req['needs'] as $n) { $has = false; foreach ($grants as $g) if ($g['role'] === $n) $has = true; if (!$has) $done = false; }
        }
        if (!$done) return ['ok' => true, 'request' => array_merge($req, ['grants' => $grants])];
        return ['ok' => true, 'request' => array_merge($req, ['grants' => $grants, 'state' => 'approved', 'decidedBy' => $in['by'], 'decidedAt' => $in['now']])];
    }

    public static function adjustmentKey(array $req): string { return 'adjust:' . $req['id']; }
}
