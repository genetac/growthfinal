<?php
declare(strict_types=1);

namespace Alma\Engagement;

/** Events the engine announces after a change. Payloads carry ids and numbers only; names, e-mails and phone numbers never travel in events. */
final class Events
{
    private const BY_KIND = [
        'earn' => 'engagement.value.earned.v1', 'spend' => 'engagement.value.spent.v1', 'reverse' => 'engagement.value.reversed.v1',
        'expire' => 'engagement.value.expired.v1', 'adjust' => 'engagement.value.adjusted.v1', 'opening' => 'engagement.value.opened.v1',
    ];

    public static function forDecision(array $d, array $ctx): array
    {
        if ($d['outcome'] !== 'applied') return [];
        $out = [];
        foreach ($d['entries'] as $e) {
            $out[] = [
                'id' => $d['account']['id'] . ':' . $e['key'], 'type' => self::BY_KIND[$e['kind']], 'tenant' => $ctx['tenant'], 'program' => $ctx['program'], 'account' => $d['account']['id'], 'at' => $e['at'],
                'data' => ['entry' => $e['id'], 'delta' => $e['delta'], 'balance_after' => $e['balanceAfter'], 'source_type' => $e['sourceType'], 'source_id' => $e['sourceId'], 'undoes' => $e['undoes'], 'approval' => $e['approvalId']],
            ];
        }
        foreach ($d['holds'] as $h) {
            $out[] = ['id' => $d['account']['id'] . ':hold:' . $h['id'] . ':' . $h['state'], 'type' => 'engagement.hold.changed.v1', 'tenant' => $ctx['tenant'], 'program' => $ctx['program'], 'account' => $d['account']['id'], 'at' => $h['settledAt'] ?? $h['createdAt'], 'data' => ['hold' => $h['id'], 'amount' => $h['amount'], 'state' => $h['state']]];
        }
        if (!empty($ctx['previousStatus']) && $ctx['previousStatus'] !== $d['account']['status']) {
            $out[] = ['id' => $d['account']['id'] . ':status:' . $d['account']['revision'], 'type' => 'engagement.account.status_changed.v1', 'tenant' => $ctx['tenant'], 'program' => $ctx['program'], 'account' => $d['account']['id'], 'at' => $ctx['now'], 'data' => ['from' => $ctx['previousStatus'], 'to' => $d['account']['status']]];
        }
        return $out;
    }

    /** An event about an account that is not a ledger change (retention reminder, pseudonymization). */
    public static function account(string $type, array $ctx, array $data = []): array
    {
        return ['id' => $ctx['account'] . ':' . $type, 'type' => $type, 'tenant' => $ctx['tenant'], 'program' => $ctx['program'], 'account' => $ctx['account'], 'at' => $ctx['at'], 'data' => $data];
    }
}
