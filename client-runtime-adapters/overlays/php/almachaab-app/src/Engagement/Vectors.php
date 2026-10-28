<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Replays the golden vectors. Kept in the kit so a host can run `php local-test/vectors.php` as a readiness check. */
final class Vectors
{
    /** Order-independent, type-strict comparison of two decoded JSON values. */
    public static function same(mixed $a, mixed $b): bool
    {
        if (is_array($a) && is_array($b)) {
            if (count($a) !== count($b)) return false;
            foreach ($a as $k => $v) {
                if (!array_key_exists($k, $b) || !self::same($v, $b[$k])) return false;
            }
            return true;
        }
        return $a === $b;
    }

    /** Normalise any PHP structure the way JSON would carry it. */
    public static function norm(mixed $v): mixed
    {
        return json_decode(json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
    }

    public static function ledgerScenario(array $sc, int &$checked): array
    {
        $problems = [];
        $s = new MemoryStore($sc['policy']);
        $acct = $s->open('program')['id'];
        $refs = [];
        foreach ($sc['steps'] as $i => $st) {
            $c = $st['command'];
            if ($c['type'] === 'capture' && isset($st['holdRef'])) $c['holdId'] = $refs[$st['holdRef']];
            if ($c['type'] === 'undo' && isset($st['targetRef'])) $c['targetId'] = $refs[$st['targetRef']];
            $d = $s->run($acct, $c, $st['at']);
            if (isset($st['ref'])) $refs[$st['ref']] = $d['entries'][0]['id'] ?? $d['holds'][0]['id'];
            $a = $s->accounts[$acct];
            $got = [
                'outcome' => $d['outcome'], 'refusal' => $d['refusal'], 'unrecovered' => $d['unrecovered'],
                'entries' => array_map(fn($e) => ['kind' => $e['kind'], 'delta' => $e['delta'], 'balanceAfter' => $e['balanceAfter'], 'key' => $e['key']], $d['entries']),
                'account' => ['balance' => $a['balance'], 'held' => $a['held'], 'debt' => $a['debt'], 'totals' => $a['totals']],
            ];
            $want = $sc['results'][$i];
            $checked++;
            if (!self::same(self::norm($got), $want)) $problems[] = "ledger {$sc['name']} step $i: expected " . Units::json($want) . ' got ' . Units::json($got);
        }
        $broken = Invariants::checkAccount($s->history($acct) + ['shortfall' => $sc['policy']['shortfall']]);
        if ($broken) $problems[] = "ledger {$sc['name']}: invariants broken " . Units::json($broken);
        return $problems;
    }

    private static function check(array &$problems, int &$checked, string $label, mixed $got, mixed $want): void
    {
        $checked++;
        if (!self::same(self::norm($got), $want)) $problems[] = "policy $label: expected " . Units::json($want) . ' got ' . Units::json(self::norm($got));
    }

    public static function policy(array $p, int &$checked): array
    {
        $problems = [];
        $team = ['mode' => 'team', 'adjustFreeUpTo' => 20, 'redemptionApprovalAbove' => 100, 'coolOffHours' => 0];
        $solo = ['mode' => 'solo', 'adjustFreeUpTo' => 20, 'redemptionApprovalAbove' => 100, 'coolOffHours' => 24];

        foreach ($p['rules'] as $c) self::check($problems, $checked, "rules {$c['name']}", Rules::evaluate($c['rules'], $c['activity']), $c['matches']);

        foreach ($p['approvals'] as $c) {
            $req = Approvals::request(['id' => 'ap', 'subject' => $c['subject'], 'accountId' => 'a', 'amount' => $c['amount'], 'reason' => 'reason', 'requestedBy' => $c['by'], 'now' => '2026-03-01T12:00:00.000Z', 'settings' => $c['settings']]);
            self::check($problems, $checked, "approvals {$c['name']} request", $req, $c['request']);
            $cur = $req;
            foreach ($c['steps'] as $i => $st) {
                $r = Approvals::decide($cur, ['by' => $st['by'], 'approve' => $st['approve'], 'now' => $st['at']] + (isset($st['role']) ? ['role' => $st['role']] : []));
                if ($r['ok']) $cur = $r['request'];
                $got = $r['ok'] ? ['ok' => true, 'state' => $r['request']['state'], 'grants' => array_map(fn($g) => [$g['by'], $g['role']], $r['request']['grants'])] : ['ok' => false, 'refusal' => $r['refusal']];
                self::check($problems, $checked, "approvals {$c['name']} step $i", $got, $c['results'][$i]);
            }
        }

        foreach ($p['requirements'] as $c) self::check($problems, $checked, "requirement {$c['mode']} {$c['subject']} {$c['amount']}", Approvals::requirementFor($c['mode'] === 'solo' ? $solo : $team, $c['subject'], $c['amount']), $c['requirement']);

        foreach ($p['identifiers'] as $c) {
            self::check($problems, $checked, "email '{$c['input']}'", Contacts::normalizeEmail($c['input']), $c['email']);
            self::check($problems, $checked, "phone '{$c['input']}'", Contacts::normalizePhone($c['input']), $c['phone']);
        }

        foreach ($p['matching']['cases'] as $i => $c) self::check($problems, $checked, "match $i", Contacts::match($p['matching']['pool'], $c['input']), $c['result']);

        self::check($problems, $checked, 'backfill', Contacts::backfill($p['backfill']['input']), $p['backfill']['result']);

        foreach ($p['segments'] as $i => $c) self::check($problems, $checked, "segment $i", Segments::of($c['stats'], $c['t'], $c['now']), $c['segment']);

        foreach ($p['consent']['sets'] as $i => $c) self::check($problems, $checked, "consent current $i", Consent::current($c['records']), $c['current']);
        foreach ($p['consent']['merges'] as $i => $m) self::check($problems, $checked, "consent merge $i", Consent::merge($p['consent']['sets'][2]['records'], $p['consent']['sets'][1]['records']), $m['result']);

        foreach ($p['retention'] as $i => $c) self::check($problems, $checked, "retention $i", Retention::plan($c['candidates'], $c['now']), $c['plan']);

        foreach ($p['blueprints'] as $b) {
            $got = array_map(fn($pr) => ['key' => $pr['key'], 'status' => $pr['status'], 'approvals' => $pr['approvals'], 'rules' => array_map(fn($r) => $r['id'], $pr['rules']), 'errors' => Program::validate($pr)], Program::blueprintFor($b['type'])['programs']);
            self::check($problems, $checked, "blueprint {$b['type']}", $got, $b['programs']);
        }
        if (isset($p['campaigns'])) $problems = [...$problems, ...self::campaigns($p['campaigns'], $checked)];
        if (isset($p['tiersReferrals'])) $problems = [...$problems, ...self::tiersReferrals($p['tiersReferrals'], $checked)];
        if (isset($p['refunds'])) foreach ($p['refunds'] as $i => $r) { self::check($problems, $checked, "refund share $i", Refunds::refundedEligible($r['i']), $r['eligible']); self::check($problems, $checked, "refund take-back $i", Refunds::awardToTakeBack($r['award'], $r['already'], $r['i']), $r['takeBack']); }
        if (isset($p['tierBenefits'])) {
            $tb = $p['tierBenefits'];
            foreach ($tb['ladders'] as $i => $x) self::check($problems, $checked, "benefit ladder $i", Program::validateLadder($x['ladder']), $x['errors']);
            foreach ($tb['effective'] as $i => $x) self::check($problems, $checked, "effective tier $i", Tiers::effectiveTier($tb['ladders'][0]['ladder'], $x['earned'], $x['override'], $x['now']), $x['result']);
            foreach ($tb['boosts'] as $i => $x) self::check($problems, $checked, "tier boost $i", Tiers::boostFor($x['ladder'], $x['tier'], $x['base']), $x['amount']);
            foreach ($tb['thanks'] as $i => $x) self::check($problems, $checked, "tier thank-you $i", Tiers::thankYousFor($x['ladder'], $x['from'], $x['to']), $x['result']);
            foreach ($tb['redeem'] as $i => $x) {
                $in = ['reward' => ['id' => 'rw', 'programId' => 'p', 'name' => 'R', 'cost' => 10, 'stock' => null, 'perMemberLimit' => null, 'availableFrom' => null, 'availableUntil' => null, 'status' => 'active', 'fulfilment' => 'code', 'approvalAbove' => null, 'minTier' => 'g'], 'programId' => 'p', 'now' => '2026-06-01T00:00:00.000Z', 'memberCount' => 0, 'committed' => 0];
                if (($x['tierRanks'] ?? null) !== null) $in['tierRanks'] = $x['tierRanks'];
                $got = Rewards::checkRedeem($in); if (($got['refusal'] ?? null) === null) unset($got['refusal']);
                self::check($problems, $checked, "tier-only reward $i", $got, $x['result']);
            }
        }
        if (isset($p['simulate'])) foreach ($p['simulate'] as $i => $x) self::check($problems, $checked, "simulate $i", Simulate::activity($x['input']), $x['result']);
        if (isset($p['releases'])) foreach ($p['releases'] as $i => $x) self::check($problems, $checked, "referral release $i", Referrals::releaseCheck($x['flags'], $x['releasable'] === null ? [] : ['releasable' => $x['releasable']]), $x['result']);
        if (isset($p['coverage'])) foreach ($p['coverage']['cases'] as $i => $c) self::check($problems, $checked, "coverage case $i ({$c['input']['businessType']})", Coverage::forInput($c['input']), $c['result']);
        return $problems;
    }

    public static function campaigns(array $c, int &$checked): array
    {
        $problems = [];
        foreach ($c['validation'] as $i => $v) self::check($problems, $checked, "campaign validation $i", Campaigns::validate($v['input']), $v['errors']);
        foreach ($c['audience'] as $a) {
            self::check($problems, $checked, "campaign audience {$a['audience']}", Campaigns::audience($a['rows'], $a['audience'], $a['sent']), $a['result']);
            self::check($problems, $checked, "campaign audience {$a['audience']} (none sent)", Campaigns::audience($a['rows'], $a['audience']), $a['withoutSent']);
        }
        foreach ($c['approvals'] as $a) self::check($problems, $checked, "campaign approval {$a['name']}", Campaigns::approve($a['c'], $a['input']), $a['result']);
        foreach ($c['batches'] as $i => $b) self::check($problems, $checked, "campaign batch $i", Campaigns::batchSize($b['waiting'], $b['sentToday'], ['perRun' => $b['perRun'], 'perDay' => $b['perDay']]), $b['size']);
        foreach ($c['suppression'] as $i => $s) self::check($problems, $checked, "suppression $i", Campaigns::isSuppressed($s['suppressedAt'], $s['grantAt']), $s['suppressed']);
        foreach ($c['hashes'] as $h) self::check($problems, $checked, "email hash {$h['email']}", Campaigns::emailHash($h['email']), $h['hash']);
        $key = Campaigns::unsubscribeKey($c['tokens']['secret']);
        self::check($problems, $checked, 'unsubscribe key', Campaigns::b64url($key), $c['tokens']['key']);
        self::check($problems, $checked, 'unsubscribe token', Campaigns::unsubscribeToken($key, 'contact-1', 'camp-1'), $c['tokens']['token']);
        self::check($problems, $checked, 'unsubscribe token verifies', Campaigns::verifyUnsubscribeToken($key, $c['tokens']['token']), ['contactId' => 'contact-1', 'campaignId' => 'camp-1']);
        return $problems;
    }

    public static function tiersReferrals(array $t, int &$checked): array
    {
        $problems = [];
        foreach ($t['periods'] as $i => $p) self::check($problems, $checked, "tier period $i", Tiers::currentPeriodEnd($p['start'], $p['months'], $p['now']), $p['endsAt']);
        foreach ($t['ladders'] as $i => $l) self::check($problems, $checked, "ladder $i", Program::validateLadder($l['ladder']), $l['errors']);
        foreach ($t['evaluations'] as $i => $e) self::check($problems, $checked, "tier evaluation $i", Tiers::evaluate($e['ladder'], $e['snapshot'], $e['current'], $e['periodEndsAt']), $e['result']);
        foreach ($t['identifiers'] as $id) {
            self::check($problems, $checked, "referral email {$id['input']}", Referrals::normEmail($id['input']), $id['email']);
            self::check($problems, $checked, "referral phone {$id['input']}", Referrals::normPhone($id['input']), $id['phone']);
            self::check($problems, $checked, "referral code {$id['input']}", Referrals::normCode($id['input']), $id['code']);
        }
        foreach ($t['fraud'] as $i => $f) self::check($problems, $checked, "fraud signals $i", Referrals::fraudSignals($f['referrer'], $f['referee'], $f['already']), $f['flags']);
        foreach ($t['qualify'] as $q) self::check($problems, $checked, "qualify {$q['activity']['id']}", Referrals::qualify($q['referral'], $q['activity'], $q['policy']), $q['result']);
        self::check($problems, $checked, 'payout keys', Referrals::payoutKeys(['id' => 'r1']), $t['payoutKeys']);
        return $problems;
    }
}
