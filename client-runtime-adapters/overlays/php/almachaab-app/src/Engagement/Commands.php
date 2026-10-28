<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * One entry point for every ledger change, so every adapter runs the same three steps inside one transaction:
 * lookupsFor(command) → decide(loaded, command, ctx) → persist (append entries, upsert lots and holds, compare-and-set revision).
 */
final class Commands
{
    public static function lookupsFor(array $c): array
    {
        switch ($c['type']) {
            case 'earn': case 'opening': case 'capture': case 'adjust': case 'forfeit': return ['entryKey' => $c['key']];
            case 'hold': return ['holdKey' => $c['key']];
            case 'undo': return ['entryKey' => $c['key'], 'targetEntryId' => $c['targetId']];
            default: return [];
        }
    }

    /** loaded = view + prior? + priorHold? + target? + targetLots? + alreadyUndone? */
    public static function decide(array $l, array $c, array $ctx): array
    {
        $view = ['account' => $l['view']['account'], 'lots' => $l['view']['lots'], 'holds' => $l['view']['holds']];
        switch ($c['type']) {
            case 'earn': return Ledger::earn($view, $c, $ctx, $l['prior'] ?? null);
            case 'opening': return Ledger::opening($view, $c, $ctx, $l['prior'] ?? null);
            case 'hold': return Ledger::hold($view, $c, $ctx, $l['priorHold'] ?? null);
            case 'capture': return Ledger::capture($view, $c, $ctx, $l['prior'] ?? null);
            case 'release': return Ledger::release($view, $c, $ctx);
            case 'lapse': return Ledger::lapseHolds($view, $ctx);
            case 'expire': return Ledger::expire($view, $ctx);
            case 'adjust': return Ledger::adjust($view, $c, $ctx, $l['prior'] ?? null);
            case 'status': return Ledger::setStatus($view, $c['status']);
            case 'forfeit': return Ledger::forfeit($view, $c, $ctx, $l['prior'] ?? null);
            case 'undo':
                if (empty($l['target'])) return ['outcome' => 'refused', 'refusal' => 'nothing_to_undo', 'account' => $view['account'], 'entries' => [], 'lots' => [], 'holds' => [], 'unrecovered' => 0];
                return Ledger::undo($view, ['key' => $c['key'], 'target' => $l['target'], 'targetLots' => $l['targetLots'] ?? [], 'alreadyUndone' => $l['alreadyUndone'] ?? 0, 'amount' => $c['amount'] ?? null, 'note' => $c['note'] ?? null, 'actor' => $c['actor'] ?? null], $ctx, $l['prior'] ?? null);
        }
        throw new EngagementError('unknown_command', 'unknown command ' . ($c['type'] ?? '?'));
    }
}
