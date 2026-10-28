<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/**
 * Move a kit's current loyalty tables (LoyaltyProfile, LoyaltyTransaction, Reward, RewardRedemption) onto the ledger without losing or
 * inventing value. The stored balance wins; legacy transactions are archived unchanged; mismatches are reported, never "fixed".
 * Rerunning is a no-op (opening entries are keyed by the legacy profile id).
 */
final class LegacyMigration
{
    private static function iso(mixed $v, string $fallback): string
    {
        if ($v === null || $v === '') return $fallback;
        if (is_int($v) || preg_match('/^\d+$/', (string) $v)) return Units::iso((int) $v);
        $s = (string) $v;
        $t = strtotime(str_replace(' ', 'T', $s) . (preg_match('/[zZ]|[+-]\d\d:?\d\d$/', $s) ? '' : 'Z'));
        return $t === false ? $fallback : Units::iso($t * 1000);
    }

    private static function slug(string $s): string
    {
        $t = strtolower(preg_replace('/[^a-z0-9]+/i', '-', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s) ?: $s));
        $t = substr(trim($t, '-'), 0, 40);
        return $t === '' ? 'reward' : $t;
    }

    /** opts = pointsProgramId, stampsProgramId?, now, subjectOf? (callable userId => subject id) */
    public static function run(Store $engine, array $opts): array
    {
        return $engine->tx(function () use ($engine, $opts) {
            Db::exec('CREATE TABLE IF NOT EXISTS eng_legacy_history (legacy_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, legacy_table TEXT NOT NULL, account_id TEXT, row_json TEXT NOT NULL, copied_at TEXT NOT NULL)');
            $now = $opts['now'];
            $r = ['members' => 0, 'openedPoints' => 0, 'openedStamps' => 0, 'pointsCarried' => 0, 'stampsCarried' => 0, 'rewardsCopied' => 0, 'rewardsSkipped' => [], 'redemptionsCopied' => 0, 'vouchersOutstanding' => 0, 'mismatches' => [], 'archivedTransactions' => 0];
            $txBy = [];
            foreach (Db::all('SELECT * FROM "LoyaltyTransaction" ORDER BY "createdAt"') as $t) $txBy[(string) $t['profileId']][] = $t;
            $accountOfProfile = [];
            foreach (Db::all('SELECT * FROM "LoyaltyProfile"') as $p) {
                $r['members']++;
                $pid = (string) $p['id']; $userId = (string) $p['userId'];
                $points = (int) $p['points']; $stamps = (int) $p['stamps'];
                $subject = isset($opts['subjectOf']) ? ($opts['subjectOf'])($userId) : $userId;
                $acct = $engine->enrol($opts['pointsProgramId'], ['type' => 'contact', 'id' => $subject], null, ['migrated' => true, 'now' => $now]);
                $accountOfProfile[$pid] = $acct['id'];
                if ($points > 0) {
                    $d = $engine->run($acct['id'], ['type' => 'opening', 'key' => "legacy:points:$pid", 'amount' => $points, 'expiresAt' => null, 'note' => 'Balance carried over from the previous loyalty table'], $now);
                    if ($d['outcome'] === 'applied') { $r['openedPoints']++; $r['pointsCarried'] += $points; }
                }
                if (!empty($opts['stampsProgramId']) && $stamps > 0) {
                    $s = $engine->enrol($opts['stampsProgramId'], ['type' => 'contact', 'id' => $subject], null, ['migrated' => true, 'now' => $now]);
                    $d = $engine->run($s['id'], ['type' => 'opening', 'key' => "legacy:stamps:$pid", 'amount' => $stamps, 'expiresAt' => null, 'note' => 'Stamp card carried over'], $now);
                    if ($d['outcome'] === 'applied') { $r['openedStamps']++; $r['stampsCarried'] += $stamps; }
                }
                $txs = $txBy[$pid] ?? [];
                $logSum = array_sum(array_map(fn($t) => (int) $t['points'], array_filter($txs, fn($t) => $t['type'] !== 'stamp')));
                if ($logSum !== $points) $r['mismatches'][] = ['profileId' => $pid, 'storedPoints' => $points, 'logSum' => $logSum];
                foreach ($txs as $t) {
                    $r['archivedTransactions'] += Db::exec('INSERT INTO eng_legacy_history (legacy_id, tenant_id, legacy_table, account_id, row_json, copied_at) VALUES (?,?,?,?,?,?) ON CONFLICT(legacy_id) DO NOTHING',
                        ["LoyaltyTransaction:{$t['id']}", $engine->tenant, 'LoyaltyTransaction', $acct['id'], Units::json($t), $now]);
                }
            }
            $used = [];
            foreach (Db::all('SELECT * FROM "Reward" ORDER BY "sortOrder"') as $w) {
                $cost = (int) $w['pointsCost'];
                if (!($cost > 0)) { $r['rewardsSkipped'][] = ['id' => (string) $w['id'], 'reason' => 'cost is zero; set a price before it can be redeemed']; continue; }
                $key = self::slug((string) $w['name']);
                while (isset($used[$key])) $key .= '-x';
                $used[$key] = true;
                $r['rewardsCopied'] += Db::exec("INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, stock, per_member_limit, available_from, available_until, status, fulfilment, approval_above) VALUES (?,?,?,?,?,?,NULL,NULL,NULL,NULL,?, 'code', NULL) ON CONFLICT(id) DO NOTHING",
                    ["legacy-{$w['id']}", $engine->tenant, $opts['pointsProgramId'], $key, (string) $w['name'], $cost, (int) $w['active'] ? 'active' : 'paused']);
            }
            foreach (Db::all('SELECT * FROM "RewardRedemption"') as $x) {
                $acct = $accountOfProfile[(string) $x['profileId']] ?? null;
                if (!$acct || !Db::one('SELECT id FROM eng_rewards WHERE id = ?', ["legacy-{$x['rewardId']}"])) continue;
                $created = self::iso($x['createdAt'], $now);
                // Points were spent when the voucher was issued: an unused voucher is `held` without a hold, so nothing is deducted twice.
                $state = $x['status'] === 'used' ? 'fulfilled' : ($x['status'] === 'issued' ? 'held' : 'lapsed');
                $settled = $state === 'held' ? null : ($x['status'] === 'used' ? self::iso($x['usedAt'], $created) : $created);
                $r['redemptionsCopied'] += Db::exec("INSERT INTO eng_redemptions (id, tenant_id, account_id, reward_id, cost, state, key, hold_id, reference, requested_by, approved_by, at, settled_at) VALUES (?,?,?,?,?,?,?,NULL,?,'legacy-import',NULL,?,?) ON CONFLICT(id) DO NOTHING",
                    ["legacy-{$x['id']}", $engine->tenant, $acct, "legacy-{$x['rewardId']}", (int) $x['pointsSpent'], $state, "legacy:redemption:{$x['id']}", (string) $x['code'], $created, $settled]);
                if ($x['status'] === 'issued') $r['vouchersOutstanding']++;
            }
            return $r;
        });
    }
}
