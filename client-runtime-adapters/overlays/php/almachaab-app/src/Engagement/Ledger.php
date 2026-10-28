<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * The value ledger: pure decisions. Each function receives the current view of one account and returns what
 * should be written; the Store runs the decision inside one transaction and persists it. Same behaviour as
 * the TypeScript engine, replayed against vectors/ledger-v1.json.
 *
 * view     = ['account' => …, 'lots' => [open lots], 'holds' => [held holds]]
 * ctx      = ['now' => ISO, 'policy' => ['unit','expiry','shortfall','holdMinutes'], 'newId' => fn(string $kind): string]
 * decision = ['outcome' => applied|replayed|refused, 'refusal' => ?string, 'account', 'entries', 'lots', 'holds', 'unrecovered']
 */
final class Ledger
{
    public static function openAccount(string $id, string $programId): array
    {
        return [
            'id' => $id, 'programId' => $programId, 'status' => 'active', 'balance' => 0, 'held' => 0, 'debt' => 0,
            'totals' => ['earned' => 0, 'spent' => 0, 'expired' => 0, 'reversed' => 0, 'adjusted' => 0],
            'lastActivityAt' => null, 'revision' => 0,
        ];
    }

    /** Lots ordered for drawing value: soonest expiry first, never-expiring last, then oldest. */
    public static function drawOrder(array $lots): array
    {
        $open = array_values(array_filter($lots, fn($l) => $l['state'] === 'open' && $l['remaining'] > 0));
        $exp = fn($l) => $l['expiresAt'] !== null ? Units::ms($l['expiresAt']) : PHP_INT_MAX;
        usort($open, function ($a, $b) use ($exp) {
            return $exp($a) <=> $exp($b) ?: Units::ms($a['earnedAt']) <=> Units::ms($b['earnedAt']) ?: strcmp($a['id'], $b['id']);
        });
        return $open;
    }

    public static function spendable(array $a): int { return $a['balance'] - $a['held']; }

    // ---- internals ---------------------------------------------------------------------------

    private static function draft(array $view): array
    {
        $lots = []; foreach ($view['lots'] as $l) $lots[$l['id']] = $l;
        $holds = []; foreach ($view['holds'] as $h) $holds[$h['id']] = $h;
        return ['account' => $view['account'], 'lots' => $lots, 'holds' => $holds, 'entries' => [], 'touchedLots' => [], 'touchedHolds' => []];
    }

    private static function decision(string $outcome, ?string $refusal, array $account, array $entries = [], array $lots = [], array $holds = [], int $unrecovered = 0): array
    {
        return ['outcome' => $outcome, 'refusal' => $refusal, 'account' => $account, 'entries' => $entries, 'lots' => $lots, 'holds' => $holds, 'unrecovered' => $unrecovered];
    }

    private static function refused(array $view, string $refusal): array { return self::decision('refused', $refusal, $view['account']); }
    private static function replayed(array $view, array $prior): array { return self::decision('replayed', null, $view['account'], [$prior]); }
    private static function nothing(array $view): array { return self::decision('replayed', null, $view['account']); }

    private static function finish(array &$d, int $unrecovered = 0): array
    {
        $d['account']['revision'] += 1;
        return self::decision(
            'applied', null, $d['account'], $d['entries'],
            array_map(fn($id) => $d['lots'][$id], array_keys($d['touchedLots'])),
            array_map(fn($id) => $d['holds'][$id], array_keys($d['touchedHolds'])),
            $unrecovered,
        );
    }

    private static function lotState(array $l): string
    {
        if ($l['remaining'] > 0) return 'open';
        return $l['state'] === 'open' ? 'used' : $l['state'];
    }

    private static function post(array &$d, array $ctx, string $kind, int $delta, string $key, array $extra = []): int
    {
        $d['account']['balance'] += $delta;
        $entry = array_merge([
            'id' => ($ctx['newId'])('entry'), 'accountId' => $d['account']['id'], 'kind' => $kind, 'delta' => $delta,
            'balanceAfter' => $d['account']['balance'], 'heldAfter' => $d['account']['held'], 'key' => $key,
            'sourceType' => null, 'sourceId' => null, 'undoes' => null, 'approvalId' => null, 'note' => null, 'actor' => null,
            'at' => $ctx['now'], 'lotEffects' => [],
        ], $extra);
        $d['entries'][] = $entry;
        return array_key_last($d['entries']);
    }

    private static function newLot(array &$d, array $ctx, string $entryId, int $amount, ?string $expiresAt): string
    {
        // Earning first repays any carried debt.
        $repay = min($d['account']['debt'], $amount);
        $d['account']['debt'] -= $repay;
        $lot = ['id' => ($ctx['newId'])('lot'), 'accountId' => $d['account']['id'], 'entryId' => $entryId, 'original' => $amount, 'remaining' => $amount - $repay, 'earnedAt' => $ctx['now'], 'expiresAt' => $expiresAt, 'state' => 'open'];
        $lot['state'] = self::lotState($lot);
        $d['lots'][$lot['id']] = $lot;
        $d['touchedLots'][$lot['id']] = true;
        return $lot['id'];
    }

    /** Take $amount out of open lots in draw order. Returns per-lot effects and any shortfall. */
    private static function draw(array &$d, int $amount, string $mark = 'used'): array
    {
        $left = $amount;
        $effects = [];
        foreach (self::drawOrder(array_values($d['lots'])) as $lot) {
            if ($left === 0) break;
            $take = min($lot['remaining'], $left);
            $d['lots'][$lot['id']]['remaining'] -= $take;
            if ($d['lots'][$lot['id']]['remaining'] === 0) $d['lots'][$lot['id']]['state'] = $mark;
            $left -= $take;
            $effects[] = ['lotId' => $lot['id'], 'delta' => -$take];
            $d['touchedLots'][$lot['id']] = true;
        }
        return ['effects' => $effects, 'short' => $left];
    }

    private static function expiryFor(array $ctx): ?string
    {
        $e = $ctx['policy']['expiry'];
        return $e['mode'] === 'after_days' ? Units::addDays($ctx['now'], $e['days']) : null;
    }

    private static function guardActive(array $view): ?string
    {
        if ($view['account']['status'] === 'closed') return 'account_closed';
        if ($view['account']['status'] === 'suspended') return 'account_suspended';
        return null;
    }

    private static function checkPrior(array $view, ?array $prior, string $kind, ?int $delta = null): ?array
    {
        if ($prior === null) return null;
        if ($prior['accountId'] !== $view['account']['id'] || $prior['kind'] !== $kind || ($delta !== null && $prior['delta'] !== $delta)) return self::refused($view, 'key_conflict');
        return self::replayed($view, $prior);
    }

    // ---- commands ----------------------------------------------------------------------------

    public static function earn(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        Units::assertWhole($cmd['amount'], 'amount', 1);
        if ($again = self::checkPrior($view, $prior, 'earn', $cmd['amount'])) return $again;
        if ($blocked = self::guardActive($view)) return self::refused($view, $blocked);
        $d = self::draft($view);
        $i = self::post($d, $ctx, 'earn', $cmd['amount'], $cmd['key'], ['sourceType' => $cmd['sourceType'], 'sourceId' => $cmd['sourceId'], 'note' => $cmd['note'] ?? null, 'actor' => $cmd['actor'] ?? null]);
        $lotId = self::newLot($d, $ctx, $d['entries'][$i]['id'], $cmd['amount'], self::expiryFor($ctx));
        $d['entries'][$i]['lotEffects'] = [['lotId' => $lotId, 'delta' => $cmd['amount']]];
        $d['account']['totals']['earned'] += $cmd['amount'];
        $d['account']['lastActivityAt'] = $ctx['now'];
        return self::finish($d);
    }

    public static function opening(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        Units::assertWhole($cmd['amount'], 'amount', 1);
        if ($again = self::checkPrior($view, $prior, 'opening', $cmd['amount'])) return $again;
        if ($view['account']['status'] === 'closed') return self::refused($view, 'account_closed');
        $d = self::draft($view);
        $i = self::post($d, $ctx, 'opening', $cmd['amount'], $cmd['key'], ['note' => $cmd['note'] ?? null, 'sourceType' => 'migration']);
        $expires = array_key_exists('expiresAt', $cmd) ? $cmd['expiresAt'] : self::expiryFor($ctx);
        $lotId = self::newLot($d, $ctx, $d['entries'][$i]['id'], $cmd['amount'], $expires);
        $d['entries'][$i]['lotEffects'] = [['lotId' => $lotId, 'delta' => $cmd['amount']]];
        $d['account']['totals']['earned'] += $cmd['amount'];
        return self::finish($d);
    }

    public static function hold(array $view, array $cmd, array $ctx, ?array $priorHold = null): array
    {
        Units::assertWhole($cmd['amount'], 'amount', 1);
        if ($priorHold !== null) {
            if ($priorHold['accountId'] !== $view['account']['id'] || $priorHold['amount'] !== $cmd['amount']) return self::refused($view, 'key_conflict');
            return self::decision('replayed', null, $view['account'], [], [], [$priorHold]);
        }
        if ($blocked = self::guardActive($view)) return self::refused($view, $blocked);
        if (self::spendable($view['account']) < $cmd['amount']) return self::refused($view, 'insufficient_value');
        $d = self::draft($view);
        $minutes = $cmd['minutes'] ?? $ctx['policy']['holdMinutes'];
        $h = ['id' => ($ctx['newId'])('hold'), 'accountId' => $d['account']['id'], 'amount' => $cmd['amount'], 'state' => 'held', 'key' => $cmd['key'], 'createdAt' => $ctx['now'],
            'expiresAt' => Units::iso(Units::ms($ctx['now']) + $minutes * 60_000), 'settledAt' => null];
        $d['account']['held'] += $cmd['amount'];
        $d['holds'][$h['id']] = $h;
        $d['touchedHolds'][$h['id']] = true;
        return self::finish($d);
    }

    public static function capture(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        $h = null; foreach ($view['holds'] as $x) if ($x['id'] === $cmd['holdId']) $h = $x;
        if ($again = self::checkPrior($view, $prior, 'spend', $h ? -$h['amount'] : null)) return $again;
        if (!$h) return self::refused($view, 'hold_not_found');
        if ($h['state'] !== 'held') return self::refused($view, 'hold_not_open');
        if (!Units::before($ctx['now'], $h['expiresAt'])) return self::refused($view, 'hold_expired');
        if ($blocked = self::guardActive($view)) return self::refused($view, $blocked);
        $inLots = 0; foreach ($view['lots'] as $l) $inLots += $l['state'] === 'open' ? $l['remaining'] : 0;
        if ($inLots < $h['amount']) return self::refused($view, 'insufficient_value');
        $d = self::draft($view);
        $d['holds'][$h['id']]['state'] = 'captured';
        $d['holds'][$h['id']]['settledAt'] = $ctx['now'];
        $d['touchedHolds'][$h['id']] = true;
        $d['account']['held'] -= $h['amount'];
        $drawn = self::draw($d, $h['amount']);
        self::post($d, $ctx, 'spend', -$h['amount'], $cmd['key'], ['lotEffects' => $drawn['effects'], 'sourceType' => $cmd['sourceType'] ?? 'redemption', 'sourceId' => $cmd['sourceId'] ?? $h['id'], 'actor' => $cmd['actor'] ?? null]);
        $d['account']['totals']['spent'] += $h['amount'];
        $d['account']['lastActivityAt'] = $ctx['now'];
        return self::finish($d);
    }

    public static function release(array $view, array $cmd, array $ctx): array
    {
        $h = null; foreach ($view['holds'] as $x) if ($x['id'] === $cmd['holdId']) $h = $x;
        if (!$h) return self::refused($view, 'hold_not_found');
        if ($h['state'] !== 'held') return self::decision('replayed', null, $view['account'], [], [], [$h]);
        $d = self::draft($view);
        $d['holds'][$h['id']]['state'] = 'released';
        $d['holds'][$h['id']]['settledAt'] = $ctx['now'];
        $d['touchedHolds'][$h['id']] = true;
        $d['account']['held'] -= $h['amount'];
        return self::finish($d);
    }

    public static function lapseHolds(array $view, array $ctx): array
    {
        $due = array_values(array_filter($view['holds'], fn($h) => $h['state'] === 'held' && Units::notAfter($h['expiresAt'], $ctx['now'])));
        if (!$due) return self::nothing($view);
        $d = self::draft($view);
        foreach ($due as $h) {
            $d['holds'][$h['id']]['state'] = 'lapsed';
            $d['holds'][$h['id']]['settledAt'] = $ctx['now'];
            $d['touchedHolds'][$h['id']] = true;
            $d['account']['held'] -= $h['amount'];
        }
        return self::finish($d);
    }

    /** cmd = key, target (entry), targetLots, alreadyUndone, amount?, note?, actor? */
    public static function undo(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        $t = $cmd['target'];
        if ($t['accountId'] !== $view['account']['id']) return self::refused($view, 'key_conflict');
        if (!in_array($t['kind'], ['earn', 'spend', 'opening', 'adjust'], true)) return self::refused($view, 'not_undoable');
        $left = abs($t['delta']) - $cmd['alreadyUndone'];
        $want = $cmd['amount'] ?? $left;
        if ($left <= 0 || $want <= 0) return $prior !== null ? self::checkPrior($view, $prior, 'reverse') : self::refused($view, 'nothing_to_undo');
        Units::assertWhole($want, 'amount', 1, $left);
        if ($prior !== null) return self::checkPrior($view, $prior, 'reverse');

        $d = self::draft($view);
        $meta = ['undoes' => $t['id'], 'sourceType' => $t['sourceType'], 'sourceId' => $t['sourceId'], 'note' => $cmd['note'] ?? null, 'actor' => $cmd['actor'] ?? null];

        if ($t['delta'] > 0) {
            $taken = 0;
            $effects = [];
            foreach ($cmd['targetLots'] as $tl) {
                $lot = $d['lots'][$tl['id']] ?? null;
                if (!$lot || $lot['state'] !== 'open') continue;
                $take = min($lot['remaining'], $want - $taken);
                if ($take === 0) continue;
                $d['lots'][$lot['id']]['remaining'] -= $take;
                if ($d['lots'][$lot['id']]['remaining'] === 0) $d['lots'][$lot['id']]['state'] = 'withdrawn';
                $taken += $take;
                $effects[] = ['lotId' => $lot['id'], 'delta' => -$take];
                $d['touchedLots'][$lot['id']] = true;
            }
            $gap = $want - $taken;
            $delta = -$taken;
            $unrecovered = 0;
            if ($gap > 0 && $ctx['policy']['shortfall'] === 'carry_debt') {
                $d['account']['debt'] += $gap;
                $delta = -$want;
            } else {
                $unrecovered = $gap;
            }
            if ($delta === 0) return self::decision('applied', null, $view['account'], [], [], [], $unrecovered);
            self::post($d, $ctx, 'reverse', $delta, $cmd['key'], $meta + ['lotEffects' => $effects]);
            $d['account']['totals']['reversed'] += -$delta;
            return self::finish($d, $unrecovered);
        }

        // Undoing a spend or a negative adjustment gives value back as a fresh lot.
        $i = self::post($d, $ctx, 'reverse', $want, $cmd['key'], $meta);
        $lotId = self::newLot($d, $ctx, $d['entries'][$i]['id'], $want, self::expiryFor($ctx));
        $d['entries'][$i]['lotEffects'] = [['lotId' => $lotId, 'delta' => $want]];
        $d['account']['totals']['reversed'] += $want;
        return self::finish($d);
    }

    public static function expire(array $view, array $ctx): array
    {
        $policy = $ctx['policy']['expiry'];
        if ($policy['mode'] === 'never') return self::nothing($view);
        $now = Units::ms($ctx['now']);
        $inactive = $policy['mode'] === 'inactivity_days' && $view['account']['lastActivityAt'] !== null && $now - Units::ms($view['account']['lastActivityAt']) >= $policy['days'] * 86_400_000;
        $d = self::draft($view);
        // Value promised to still-valid holds is shielded from expiry, allocated in draw order.
        $shield = 0;
        foreach ($view['holds'] as $h) if ($h['state'] === 'held' && Units::ms($h['expiresAt']) > $now) $shield += $h['amount'];
        foreach (self::drawOrder(array_values($d['lots'])) as $lot) {
            $covered = min($lot['remaining'], $shield);
            $shield -= $covered;
            $due = $inactive || ($lot['expiresAt'] !== null && Units::ms($lot['expiresAt']) <= $now);
            $amount = $lot['remaining'] - $covered;
            if (!$due || $amount <= 0) continue;
            $d['lots'][$lot['id']]['remaining'] -= $amount;
            if ($d['lots'][$lot['id']]['remaining'] === 0) $d['lots'][$lot['id']]['state'] = 'expired';
            $d['touchedLots'][$lot['id']] = true;
            $original = $d['lots'][$lot['id']]['original'];
            self::post($d, $ctx, 'expire', -$amount, 'expire:' . $lot['id'] . ':' . ($original - $d['lots'][$lot['id']]['remaining']), ['lotEffects' => [['lotId' => $lot['id'], 'delta' => -$amount]], 'sourceType' => 'lot', 'sourceId' => $lot['id']]);
            $d['account']['totals']['expired'] += $amount;
        }
        if (!$d['entries']) return self::nothing($view);
        return self::finish($d);
    }

    public static function adjust(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        if (!is_int($cmd['amount']) || $cmd['amount'] === 0) throw new EngagementError('invalid_amount', 'adjustment must be a non-zero whole number');
        if ($again = self::checkPrior($view, $prior, 'adjust', $cmd['amount'])) return $again;
        if ($view['account']['status'] === 'closed') return self::refused($view, 'account_closed');
        $d = self::draft($view);
        $meta = ['approvalId' => $cmd['approvalId'], 'note' => $cmd['note'], 'actor' => $cmd['actor'], 'sourceType' => 'adjustment', 'sourceId' => $cmd['approvalId']];
        if ($cmd['amount'] > 0) {
            $i = self::post($d, $ctx, 'adjust', $cmd['amount'], $cmd['key'], $meta);
            $lotId = self::newLot($d, $ctx, $d['entries'][$i]['id'], $cmd['amount'], self::expiryFor($ctx));
            $d['entries'][$i]['lotEffects'] = [['lotId' => $lotId, 'delta' => $cmd['amount']]];
        } else {
            $need = -$cmd['amount'];
            if (self::spendable($view['account']) < $need && $ctx['policy']['shortfall'] === 'block') return self::refused($view, 'insufficient_value');
            $drawn = self::draw($d, $need, 'withdrawn');
            $d['account']['debt'] += $drawn['short'];
            self::post($d, $ctx, 'adjust', $cmd['amount'], $cmd['key'], $meta + ['lotEffects' => $drawn['effects']]);
        }
        $d['account']['totals']['adjusted'] += $cmd['amount'];
        return self::finish($d);
    }

    public static function setStatus(array $view, string $status): array
    {
        if ($view['account']['status'] === 'closed' && $status !== 'closed') return self::refused($view, 'account_closed');
        if ($view['account']['status'] === $status) return self::nothing($view);
        $d = self::draft($view);
        $d['account']['status'] = $status;
        return self::finish($d);
    }

    /** Close an account and write off what is left (erasure, inactivity). Open holds are released first. */
    public static function forfeit(array $view, array $cmd, array $ctx, ?array $prior = null): array
    {
        if ($again = self::checkPrior($view, $prior, 'expire')) return $again;
        $openHolds = array_values(array_filter($view['holds'], fn($h) => $h['state'] === 'held'));
        $remaining = 0; foreach ($view['lots'] as $l) if ($l['state'] === 'open') $remaining += $l['remaining'];
        if ($view['account']['status'] === 'closed' && !$openHolds && $remaining === 0) return self::nothing($view);
        $d = self::draft($view);
        foreach ($openHolds as $h) {
            $d['holds'][$h['id']]['state'] = 'released';
            $d['holds'][$h['id']]['settledAt'] = $ctx['now'];
            $d['touchedHolds'][$h['id']] = true;
            $d['account']['held'] -= $h['amount'];
        }
        if ($remaining > 0) {
            $effects = [];
            foreach (self::drawOrder(array_values($d['lots'])) as $lot) {
                $effects[] = ['lotId' => $lot['id'], 'delta' => -$lot['remaining']];
                $d['lots'][$lot['id']]['remaining'] = 0;
                $d['lots'][$lot['id']]['state'] = 'expired';
                $d['touchedLots'][$lot['id']] = true;
            }
            self::post($d, $ctx, 'expire', -$remaining, $cmd['key'], ['lotEffects' => $effects, 'sourceType' => 'forfeit', 'sourceId' => $cmd['reason'], 'note' => 'forfeited on ' . $cmd['reason'], 'actor' => $cmd['actor'] ?? null]);
            $d['account']['totals']['expired'] += $remaining;
        }
        $d['account']['status'] = 'closed';
        return self::finish($d);
    }
}
