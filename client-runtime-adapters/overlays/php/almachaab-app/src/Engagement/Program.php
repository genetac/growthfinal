<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Program configuration: what a business switches on, as validated data, and the pre-filled blueprint for each business type. */
final class Program
{
    public const BUSINESS_TYPES = ['restaurant', 'beauty', 'fitness', 'retail', 'services', 'trades', 'health', 'accommodation', 'education', 'events', 'nonprofit', 'general'];
    public const NO_BLUEPRINT_SECTORS = ['financial', 'gambling', 'weapons'];
    public const FIXED_TERMS = ['cashValue' => false, 'transferable' => false, 'redeemableAt' => 'issuer', 'forfeitOnErasure' => true];
    private const CHILD_FACING = ['education'];
    private const KEY = '/^[a-z][a-z0-9_-]{1,47}$/';
    private const LIMITS = ['rules' => 20, 'conditions' => 8, 'rewards' => 50, 'holdMin' => 5, 'holdMax' => 10080, 'expiryMin' => 1, 'expiryMax' => 1825];

    /** per = points per currency unit, flat = fixed points, stamps = stamps. */
    private const TYPES = [
        'restaurant' => ['earn' => ['purchase' => [1, 0, 1]], 'stampGoal' => 8, 'segments' => ['regularCount' => 5, 'atRiskDays' => 30, 'lapsedDays' => 60]],
        'beauty' => ['earn' => ['purchase' => [1, 0, 0], 'booking' => [0, 10, 1], 'referral' => [0, 50, 0]], 'stampGoal' => 6, 'segments' => ['regularCount' => 4, 'atRiskDays' => 45, 'lapsedDays' => 90]],
        'fitness' => ['earn' => ['visit' => [0, 2, 1], 'membership' => [0, 50, 0], 'referral' => [0, 100, 0]], 'stampGoal' => 10, 'segments' => ['regularCount' => 12, 'atRiskDays' => 10, 'lapsedDays' => 30]],
        'retail' => ['earn' => ['purchase' => [1, 0, 1], 'referral' => [0, 50, 0]], 'stampGoal' => 10, 'segments' => ['regularCount' => 4, 'atRiskDays' => 45, 'lapsedDays' => 120]],
        'services' => ['earn' => ['booking' => [0, 5, 0], 'job' => [1, 0, 1], 'referral' => [0, 100, 0]], 'stampGoal' => 5, 'segments' => ['regularCount' => 3, 'atRiskDays' => 120, 'lapsedDays' => 365]],
        'trades' => ['earn' => ['job' => [1, 0, 0], 'referral' => [0, 200, 0]], 'stampGoal' => 5, 'segments' => ['regularCount' => 2, 'atRiskDays' => 180, 'lapsedDays' => 540]],
        'health' => ['earn' => [], 'stampGoal' => 5, 'segments' => ['regularCount' => 3, 'atRiskDays' => 180, 'lapsedDays' => 365], 'switchedOff' => true],
        'accommodation' => ['earn' => ['booking' => [1, 0, 1], 'referral' => [0, 100, 0]], 'stampGoal' => 5, 'segments' => ['regularCount' => 3, 'atRiskDays' => 180, 'lapsedDays' => 365]],
        'education' => ['earn' => ['booking' => [0, 5, 1], 'membership' => [0, 50, 0], 'referral' => [0, 100, 0]], 'stampGoal' => 10, 'segments' => ['regularCount' => 8, 'atRiskDays' => 21, 'lapsedDays' => 60]],
        'events' => ['earn' => ['purchase' => [1, 0, 0], 'booking' => [0, 10, 1], 'referral' => [0, 50, 0]], 'stampGoal' => 5, 'segments' => ['regularCount' => 3, 'atRiskDays' => 90, 'lapsedDays' => 365]],
        'nonprofit' => ['earn' => ['visit' => [0, 0, 1], 'membership' => [0, 0, 1]], 'stampGoal' => 10, 'segments' => ['regularCount' => 4, 'atRiskDays' => 90, 'lapsedDays' => 365]],
        'general' => ['earn' => ['purchase' => [1, 0, 1], 'referral' => [0, 50, 0]], 'stampGoal' => 8, 'segments' => ['regularCount' => 4, 'atRiskDays' => 60, 'lapsedDays' => 180]],
    ];

    public static function policyOf(array $c): array
    {
        return ['unit' => $c['unit'], 'expiry' => $c['expiry'], 'shortfall' => $c['shortfall'], 'holdMinutes' => $c['holdMinutes']];
    }

    private static function validDate(mixed $v): bool
    {
        if (!is_string($v) || $v === '') return false;
        try { new \DateTimeImmutable($v); return true; } catch (\Throwable) { return false; }
    }

    public static function validateRewardSeed(array $r): array
    {
        $e = [];
        if (!is_string($r['key'] ?? null) || !preg_match(self::KEY, $r['key'])) $e[] = ['path' => 'key', 'message' => 'invalid'];
        if (!is_int($r['cost'] ?? null) || $r['cost'] < 1) $e[] = ['path' => 'cost', 'message' => 'whole number ≥ 1'];
        if (($r['fulfilment'] ?? null) === 'donation') $e[] = ['path' => 'fulfilment', 'message' => 'donation is not allowed: points have no cash value'];
        if (!empty($r['cashValue'])) $e[] = ['path' => 'cashValue', 'message' => 'rewards cannot be redeemed for cash'];
        if (!empty($r['restricted'])) $e[] = ['path' => 'restricted', 'message' => 'alcohol, tobacco and other restricted products can never be rewards'];
        if (!empty($r['luckBased'])) $e[] = ['path' => 'luckBased', 'message' => 'random prizes and draws are not allowed'];
        return $e;
    }

    public static function validateApprovals(?array $a): array
    {
        if ($a === null) return ['missing'];
        $e = [];
        if (!in_array($a['mode'] ?? null, ['team', 'solo'], true)) $e[] = 'mode must be team or solo';
        if (!is_int($a['adjustFreeUpTo'] ?? null) || $a['adjustFreeUpTo'] < 0) $e[] = 'adjustFreeUpTo must be a whole number ≥ 0';
        $red = $a['redemptionApprovalAbove'] ?? null;
        if ($red !== null && (!is_int($red) || $red < 1)) $e[] = 'redemptionApprovalAbove must be null or a whole number ≥ 1';
        $cool = $a['coolOffHours'] ?? null;
        if (!is_int($cool) || $cool < 0 || $cool > 168) $e[] = 'coolOffHours must be 0-168';
        if (($a['mode'] ?? null) === 'solo' && (!is_int($cool) || $cool < 1)) $e[] = 'solo mode needs a cool-off of at least 1 hour';
        return $e;
    }

    public static function validateLadder(array $l): array
    {
        $errs = [];
        $tiers = $l['tiers'] ?? [];
        usort($tiers, fn($a, $b) => $a['rank'] <=> $b['rank']);
        $ranks = []; $keys = [];
        foreach ($tiers as $i => $t) {
            if (isset($ranks[$t['rank']])) $errs[] = "duplicate rank {$t['rank']}";
            if (isset($keys[$t['key']])) $errs[] = "duplicate key {$t['key']}";
            $ranks[$t['rank']] = true; $keys[$t['key']] = true;
            if (!is_int($t['threshold']) || $t['threshold'] < 0) $errs[] = "tier {$t['key']} threshold must be a whole number";
            if ($i > 0 && $t['threshold'] <= $tiers[$i - 1]['threshold']) $errs[] = "tier {$t['key']} must need more than {$tiers[$i - 1]['key']}";
            if (array_key_exists('boostPct', $t) && (!is_int($t['boostPct']) || $t['boostPct'] < 0 || $t['boostPct'] > 100)) $errs[] = "tier {$t['key']} boostPct must be 0-100";
            if (array_key_exists('thankYou', $t) && (!is_int($t['thankYou']) || $t['thankYou'] < 0 || $t['thankYou'] > 100000)) $errs[] = "tier {$t['key']} thankYou must be 0-100000";
        }
        if (count($l['tiers'] ?? []) > 8) $errs[] = 'at most 8 tiers';
        if (($l['periodMonths'] ?? 0) < 1 || ($l['periodMonths'] ?? 0) > 24) $errs[] = 'periodMonths must be 1-24';
        return $errs;
    }

    /** What a euro amount of spend is worth in this program's unit, from its first rate rule (or an assumed €10 ticket for fixed awards). */
    public static function spendEquivalent(array $c, int $euroMinor, int $averageTicketMinor = 1000): int
    {
        $active = array_values(array_filter($c['rules'], fn($r) => $r['status'] === 'active'));
        foreach ($active as $r) if ($r['award']['type'] === 'rate') return Units::rateAward($euroMinor, $r['award']['amount'], $r['award']['perMinor']);
        foreach ($active as $r) if ($r['award']['type'] === 'fixed') return intdiv($euroMinor * $r['award']['amount'], $averageTicketMinor);
        return 0;
    }

    public static function approvalsFromEuro(array $c, array $o = []): array
    {
        $mode = $o['mode'] ?? 'solo';
        $adj = self::spendEquivalent($c, (int) round(($o['adjustEuro'] ?? 20) * 100), $o['averageTicketMinor'] ?? 1000);
        $red = self::spendEquivalent($c, (int) round(($o['redemptionEuro'] ?? 100) * 100), $o['averageTicketMinor'] ?? 1000);
        return ['mode' => $mode, 'adjustFreeUpTo' => $adj, 'redemptionApprovalAbove' => $red > 0 ? $red : null,
            'coolOffHours' => $mode === 'solo' ? ($o['coolOffHours'] ?? Approvals::DEFAULTS['coolOffHours']) : ($o['coolOffHours'] ?? 0)];
    }

    public static function rewardApprovalAbove(array $c, array $r): ?int { return $r['approvalAbove'] ?? $c['approvals']['redemptionApprovalAbove']; }

    /** Every problem with a configuration, as "path: message". Empty = valid. */
    public static function validate(array $c): array
    {
        $e = [];
        $at = function (string $p, string $m) use (&$e) { $e[] = "$p: $m"; };
        if (($c['schema'] ?? null) !== 1) $at('schema', 'must be 1');
        if (!is_string($c['key'] ?? null) || !preg_match(self::KEY, $c['key'])) $at('key', 'lowercase letters, digits, - or _');
        if (!is_string($c['name'] ?? null) || trim($c['name']) === '' || mb_strlen($c['name']) > 80) $at('name', '1-80 characters');
        if (!in_array($c['unit'] ?? null, ['points', 'stamps', 'credits'], true)) $at('unit', 'points, stamps or credits');
        if (!in_array($c['shortfall'] ?? null, ['block', 'carry_debt'], true)) $at('shortfall', 'block or carry_debt');
        $hm = $c['holdMinutes'] ?? null;
        if (!is_int($hm) || $hm < self::LIMITS['holdMin'] || $hm > self::LIMITS['holdMax']) $at('holdMinutes', self::LIMITS['holdMin'] . '-' . self::LIMITS['holdMax']);
        if (($c['expiry']['mode'] ?? 'never') !== 'never') {
            $d = $c['expiry']['days'] ?? null;
            if (!is_int($d) || $d < self::LIMITS['expiryMin'] || $d > self::LIMITS['expiryMax']) $at('expiry.days', self::LIMITS['expiryMin'] . '-' . self::LIMITS['expiryMax']);
        }
        if (!in_array($c['businessType'] ?? null, self::BUSINESS_TYPES, true)) $at('businessType', 'unknown business type');
        $en = $c['enrolment'] ?? null;
        if (!$en || ($en['adultConfirmationRequired'] ?? null) !== true) $at('enrolment.adultConfirmationRequired', 'must be true: members are adults');
        if ($en && (!is_int($en['minimumAge'] ?? null) || $en['minimumAge'] < 18)) $at('enrolment.minimumAge', 'at least 18');
        $t = $c['terms'] ?? null;
        if (!$t || ($t['cashValue'] ?? null) !== false || ($t['transferable'] ?? null) !== false || ($t['redeemableAt'] ?? null) !== 'issuer' || ($t['forfeitOnErasure'] ?? null) !== true) $at('terms', 'points have no cash value, cannot be transferred and are redeemed only with the issuing business');
        foreach (self::validateApprovals($c['approvals'] ?? null) as $m) $at('approvals', $m);
        if (($c['businessType'] ?? null) === 'health' && ($c['status'] ?? null) === 'active') {
            $r = $c['regulatedConfirmation'] ?? null;
            if (!$r || trim((string) ($r['confirmedBy'] ?? '')) === '' || trim((string) ($r['role'] ?? '')) === '' || trim((string) ($r['scope'] ?? '')) === '' || !self::validDate($r['at'] ?? null)) $at('regulatedConfirmation', "a health program needs a recorded confirmation from the client's adviser (who, role, when, scope) before it can be active");
        }
        $rules = $c['rules'] ?? [];
        if (count($rules) > self::LIMITS['rules']) $at('rules', 'at most ' . self::LIMITS['rules']);
        $ids = [];
        foreach ($rules as $i => $r) {
            $p = "rules[$i]";
            if (!is_string($r['id'] ?? null) || !preg_match(self::KEY, $r['id'])) $at("$p.id", 'invalid');
            if (isset($ids[$r['id'] ?? ''])) $at("$p.id", 'duplicate');
            $ids[$r['id'] ?? ''] = true;
            if (!in_array($r['kind'] ?? null, Rules::ACTIVITY_KINDS, true)) $at("$p.kind", 'unknown activity kind');
            if (count($r['when'] ?? []) > self::LIMITS['conditions']) $at("$p.when", 'at most ' . self::LIMITS['conditions'] . ' conditions');
            $aw = $r['award'] ?? [];
            if (($aw['type'] ?? null) === 'fixed' && (!is_int($aw['amount'] ?? null) || $aw['amount'] < 1 || $aw['amount'] > 1_000_000)) $at("$p.award.amount", '1-1000000');
            if (($aw['type'] ?? null) === 'rate' && (!is_int($aw['amount'] ?? null) || $aw['amount'] < 1 || !is_int($aw['perMinor'] ?? null) || $aw['perMinor'] < 1)) $at("$p.award", 'rate needs whole amount and perMinor ≥ 1');
            if (($r['kind'] ?? null) === 'purchase' && ($aw['type'] ?? null) === 'fixed') {
                $guard = false;
                foreach ($r['when'] ?? [] as $w) if ((($w['field'] ?? '') === 'eligibleAmountMinor' && ($w['is'] ?? '') === 'at_least' && ($w['value'] ?? 0) >= 1) || (($w['field'] ?? '') === 'tags' && ($w['is'] ?? '') === 'lacks' && ($w['value'] ?? '') === 'restricted')) $guard = true;
                if (!$guard) $at("$p.when", 'a fixed purchase award needs an eligibleAmountMinor ≥ 1 (or tags lacks restricted) condition so alcohol-only orders earn nothing');
            }
            if (array_key_exists('maxPerActivity', $r) && $r['maxPerActivity'] !== null && (!is_int($r['maxPerActivity']) || $r['maxPerActivity'] < 1)) $at("$p.maxPerActivity", 'whole number ≥ 1');
        }
        if (!empty($c['ladder'])) foreach (self::validateLadder($c['ladder']) as $m) $at('ladder', $m);
        $rewards = $c['rewards'] ?? [];
        if (count($rewards) > self::LIMITS['rewards']) $at('rewards', 'at most ' . self::LIMITS['rewards']);
        $rk = [];
        foreach ($rewards as $i => $r) {
            if (isset($rk[$r['key'] ?? ''])) $at("rewards[$i].key", 'duplicate');
            $rk[$r['key'] ?? ''] = true;
            foreach (self::validateRewardSeed($r) as $m) $at("rewards[$i]." . $m['path'], $m['message']);
        }
        if (!empty($c['referral'])) {
            $ref = $c['referral'];
            if ($ref['referrerAward'] < 0 || $ref['refereeAward'] < 0) $at('referral', 'awards cannot be negative');
            if ($ref['referrerAward'] + $ref['refereeAward'] === 0) $at('referral', 'at least one side must receive something');
        }
        return $e;
    }

    private static function base(string $type, string $key, string $name, string $unit, string $status): array
    {
        return [
            'schema' => 1, 'key' => $key, 'name' => $name, 'unit' => $unit, 'status' => $status, 'businessType' => $type, 'expiry' => ['mode' => 'never'], 'shortfall' => 'block', 'holdMinutes' => 30,
            'enrolment' => ['consentRequired' => true, 'termsVersion' => null, 'adultConfirmationRequired' => true, 'minimumAge' => 18, 'guardianIsMember' => in_array($type, self::CHILD_FACING, true)],
            'approvals' => Approvals::DEFAULTS, 'terms' => self::FIXED_TERMS, 'regulatedConfirmation' => null,
            'rules' => [], 'ladder' => null, 'rewards' => [], 'referral' => null,
        ];
    }

    public static function blueprintForSector(string $sector): array
    {
        if (!in_array($sector, self::NO_BLUEPRINT_SECTORS, true)) throw new EngagementError('unknown_sector', "unknown sector $sector");
        return ['schema' => 1, 'businessType' => 'general', 'programs' => [], 'segments' => self::TYPES['general']['segments'], 'notes' => ["Sector \"$sector\" has no blueprint: programs stay off until a Growth OS operator reviews the business."]];
    }

    public static function blueprintFor(string $type, array $opts = []): array
    {
        $t = self::TYPES[$type] ?? throw new EngagementError('unknown_type');
        $off = !empty($t['switchedOff']);
        $points = self::base($type, 'points', 'Points', 'points', $off ? 'draft' : 'active');
        $stamps = self::base($type, 'stamps', 'Stamp card', 'stamps', $off ? 'draft' : 'active');
        $primary = null;
        foreach (Rules::ACTIVITY_KINDS as $kind) {
            if (!isset($t['earn'][$kind])) continue;
            [$per, $flat, $st] = $t['earn'][$kind];
            if ($kind === 'referral') {
                $points['referral'] = ['qualifyingKind' => $primary ?? 'purchase', 'minAmountMinor' => 0, 'referrerAward' => $flat, 'refereeAward' => 0, 'lapseDays' => 90];
                continue;
            }
            $primary ??= $kind;
            if ($per) {
                $r = Units::rateFromDecimal($per);
                $points['rules'][] = ['id' => "$kind-spend", 'version' => 1, 'status' => 'active', 'kind' => $kind, 'when' => [], 'award' => ['type' => 'rate', 'amount' => $r['points'], 'perMinor' => $r['perMinor']], 'maxPerActivity' => 100_000];
            }
            $when = $kind === 'purchase' ? [['field' => 'eligibleAmountMinor', 'is' => 'at_least', 'value' => 1]] : [];
            if ($flat) $points['rules'][] = ['id' => "$kind-flat", 'version' => 1, 'status' => 'active', 'kind' => $kind, 'when' => $when, 'award' => ['type' => 'fixed', 'amount' => $flat]];
            if ($st) $stamps['rules'][] = ['id' => "$kind-stamp", 'version' => 1, 'status' => 'active', 'kind' => $kind, 'when' => $when, 'award' => ['type' => 'fixed', 'amount' => $st]];
        }
        if ($stamps['rules']) $stamps['rewards'][] = ['key' => 'full-card', 'name' => 'Full stamp card', 'cost' => $t['stampGoal'], 'stock' => null, 'perMemberLimit' => null, 'fulfilment' => 'counter', 'approvalAbove' => null];
        $programs = array_values(array_filter([$points, $stamps], fn($p) => $p['rules'] || $p['referral'] !== null));
        foreach ($programs as &$p) $p['approvals'] = self::approvalsFromEuro($p, ['mode' => $opts['mode'] ?? 'solo']);
        unset($p);
        $notes = $off ? ['Incentives can be regulated in this sector; programs start as drafts and need a recorded adviser confirmation before they can be switched on.'] : [];
        if ($type === 'restaurant' || $type === 'events') $notes[] = 'Alcohol and tobacco never earn and are never rewards: the kit must send eligibleAmountMinor.';
        return ['schema' => 1, 'businessType' => $type, 'programs' => $programs, 'segments' => $t['segments'], 'notes' => $notes];
    }
}
