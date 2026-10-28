<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\Engagement\{Invariants, Runtime, Units};
use Alma\{Auth, Config, Db, Http, HttpError, Json, Loyalty, Settings};

/** Loyalty admin + CRM win-back — ports of admin/loyalty, admin/crm/winback, cron/winback. */
final class LoyaltyApi
{
    private static function reward(array $r): array
    {
        return ['id' => $r['id'], 'name' => $r['name'], 'description' => $r['description'], 'pointsCost' => (int) $r['pointsCost'], 'active' => Db::bool($r['active']), 'sortOrder' => (int) $r['sortOrder'], 'createdAt' => Db::iso($r['createdAt'])];
    }

    public static function get(): void
    {
        Auth::requireOwner();
        $rewards = array_map([self::class, 'reward'], Db::all('SELECT * FROM Reward ORDER BY sortOrder ASC, createdAt ASC'));
        $engine = Runtime::engine();
        $recent = array_map(fn($r) => ['id' => $r['id'], 'type' => $r['kind'] === 'spend' ? 'redeem' : $r['kind'], 'points' => (int) $r['delta'], 'note' => $r['note'] ?? '', 'createdAt' => $r['at'], 'profile' => ['user' => ['name' => $r['name'] ?? '', 'email' => $r['email'] ?? '']]],
            Db::all('SELECT e.id, e.kind, e.delta, e.note, e.at, c.name AS name, c.email_norm AS email FROM eng_entries e JOIN eng_accounts a ON a.id = e.account_id AND a.program_id = ? LEFT JOIN eng_contacts c ON c.id = a.subject_id ORDER BY e.at DESC, e.rowid DESC LIMIT 25', [Runtime::POINTS_PROGRAM]));
        Http::ok([
            'config' => Loyalty::config(), 'rewards' => $rewards,
            'stats' => ['profileCount' => (int) Db::value("SELECT COUNT(*) FROM eng_accounts WHERE program_id = ? AND status <> 'closed'", [Runtime::POINTS_PROGRAM]), 'openVouchers' => count($engine->openRedemptions())],
            'recent' => $recent,
        ]);
    }

    public static function put(): void
    {
        Auth::requireOwner();
        $v = Json::obj(Http::json(true)['value'] ?? null);
        $patch = [];
        if (is_bool($v['enabled'] ?? null)) $patch['enabled'] = $v['enabled'];
        $num = fn($k) => is_numeric($v[$k]) ? (float) $v[$k] : NAN;
        if (array_key_exists('pointsPerEuro', $v)) {
            $n = $num('pointsPerEuro');
            if (!is_finite($n) || $n < 0 || $n > 100) throw new HttpError(400, 'Netinkamas taškų kursas.');
            $patch['pointsPerEuro'] = $n;
        }
        if (array_key_exists('stampGoal', $v)) {
            $n = $num('stampGoal');
            if (!is_finite($n) || $n < 1 || $n > 100) throw new HttpError(400, 'Stampų tikslas turi būti 1–100.');
            $patch['stampGoal'] = (int) floor($n);
        }
        if (array_key_exists('welcomeBonus', $v)) {
            $n = $num('welcomeBonus');
            if (!is_finite($n) || $n < 0 || $n > 10000) throw new HttpError(400, 'Netinkama sveikinimo dovana.');
            $patch['welcomeBonus'] = (int) floor($n);
        }
        Http::ok(['ok' => true, 'config' => Loyalty::setConfig($patch)]);
    }

    public static function post(): void
    {
        Auth::requireOwner();
        $b = Http::json(true);
        $action = (string) ($b['action'] ?? '');
        $id = is_scalar($b['id'] ?? null) ? (string) $b['id'] : '';
        if ($action === 'saveReward') {
            $name = mb_substr(trim(is_scalar($b['name'] ?? null) ? (string) $b['name'] : ''), 0, 120);
            if (mb_strlen($name) < 2) throw new HttpError(400, 'Įveskite prizo pavadinimą.');
            $desc = mb_substr(is_scalar($b['description'] ?? null) ? (string) $b['description'] : '', 0, 300);
            $problem = Runtime::rewardNameProblem($name) ?? (mb_strlen(trim($desc)) >= 2 ? Runtime::rewardNameProblem(mb_substr($desc, 0, 80)) : null);
            if ($problem) throw new HttpError(400, $problem);
            $data = [
                'name' => $name, 'pointsCost' => max(0, min(1000000, (int) floor(is_numeric($b['pointsCost'] ?? null) ? (float) $b['pointsCost'] : 0))),
                'description' => mb_substr(is_scalar($b['description'] ?? null) ? (string) $b['description'] : '', 0, 300),
                'active' => array_key_exists('active', $b) ? (bool) $b['active'] : true,
            ];
            if ($id !== '') {
                if (!Db::value('SELECT 1 FROM Reward WHERE id = ?', [$id])) throw new HttpError(404, 'Prizas nerastas.');
                Db::update('Reward', $id, $data);
            } else {
                $id = Db::cuid();
                Db::insert('Reward', $data + ['id' => $id, 'sortOrder' => (int) Db::value('SELECT COUNT(*) FROM Reward'), 'createdAt' => Db::now()]);
            }
            Http::ok(['ok' => true, 'reward' => self::reward(Db::one('SELECT * FROM Reward WHERE id = ?', [$id]))]);
        }
        if ($action === 'deleteReward') {
            $key = substr(preg_replace('/[^a-z0-9_-]/', '-', strtolower('r-' . $id)), 0, 48);
            $used = (int) Db::value('SELECT COUNT(*) FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE w.program_id = ? AND w.key = ?', [Runtime::POINTS_PROGRAM, $key]);
            if ($used + (int) Db::value('SELECT COUNT(*) FROM RewardRedemption WHERE rewardId = ?', [$id]) > 0) {
                Db::exec('UPDATE Reward SET active = 0 WHERE id = ?', [$id]);
                Http::ok(['ok' => true, 'deactivated' => true]);
            }
            Db::exec('DELETE FROM Reward WHERE id = ?', [$id]);
            Http::ok(['ok' => true]);
        }
        if ($action === 'useVoucher') {
            $code = strtoupper(trim(is_scalar($b['code'] ?? null) ? (string) $b['code'] : ''));
            Http::ok(['ok' => true, 'redemption' => Loyalty::useVoucher($code, Auth::actor())]);
        }
        throw new HttpError(400, 'unknown-action');
    }

    public static function winbackGet(): void
    {
        Auth::requireOwner();
        $days = max(1, min(365, (int) floor(is_numeric(Http::query('days')) ? (float) Http::query('days') : 14) ?: 14));
        $c = Loyalty::dormant($days);
        Http::ok(['days' => $days, 'count' => count($c), 'pushCount' => count(array_filter($c, fn($x) => $x['hasPush'])), 'customers' => array_slice($c, 0, 50), 'lastRun' => Settings::get('crmLastRun')]);
    }

    public static function winbackPost(): void
    {
        Auth::requireOwner();
        $b = Http::json(true);
        Http::ok(['ok' => true] + Loyalty::winBack([
            'days' => max(1, min(365, (int) floor(is_numeric($b['days'] ?? null) ? (float) $b['days'] : 14) ?: 14)),
            'message' => is_string($b['message'] ?? null) ? $b['message'] : null,
            'sendPush' => ($b['sendPush'] ?? true) !== false,
            'sendEmail' => ($b['sendEmail'] ?? true) !== false,
        ]));
    }

    /**
     * cPanel cron: `curl -fsS -H "x-cron-secret: <cron_token>" https://almachaab.lt/api/cron/winback`
     * or the CLI script almachaab-app/cron.php (no HTTP needed).
     */
    public static function cron(): void
    {
        $expected = trim((string) Config::get('cron_token', ''));
        $given = Http::header('X-Cron-Secret');
        if (strlen($expected) < 24 || !hash_equals($expected, $given)) throw new HttpError(401, 'unauthorized');
        $days = max(1, min(365, (int) floor(is_numeric(Http::query('days')) ? (float) Http::query('days') : 14) ?: 14));
        Http::ok(['ok' => true, 'at' => Db::isoNow()] + Loyalty::winBack(['days' => $days, 'sendEmail' => false]));
    }

    private static function guardCron(): void
    {
        $expected = trim((string) Config::get('cron_token', ''));
        if (strlen($expected) < 24 || !hash_equals($expected, Http::header('X-Cron-Secret'))) throw new HttpError(401, 'unauthorized');
    }

    /** Every 15 minutes: link new users and orders to contacts, re-award paid orders of the last 30 days (no-ops when already awarded), take back what cancelled orders earned, return unused vouchers, re-check every account's books. */
    public static function cronReconcile(): void
    {
        self::guardCron();
        Http::ok(['ok' => true] + self::reconcile());
    }

    public static function reconcile(): array
    {
        $engine = Runtime::engine();
        $now = Units::now();
        $since = Db::now() - 30 * 86400000;
        $contacts = Runtime::backfillContactsFromKit($since);
        $awarded = 0; $checked = 0;
        foreach (Db::all("SELECT * FROM \"Order\" WHERE createdAt >= ? AND ((paymentStatus = 'paid' AND status <> 'cancelled') OR (status = 'completed' AND paymentStatus <> 'paid'))", [$since]) as $o) {
            $checked++;
            if (Loyalty::awardForOrder($o)) $awarded++;
        }
        $reversed = 0;
        foreach (Db::all("SELECT id FROM \"Order\" WHERE createdAt >= ? AND status = 'cancelled'", [$since]) as $o) $reversed += Loyalty::reverseForOrder($o['id'], 'reconcile')['reversed'];
        $lapsed = $engine->lapseRedemptions($now);
        $tierRun = Runtime::tiers()->evaluateAll($now);
        $referralsLapsed = Runtime::referrals()->lapseDue($now);
        $violations = [];
        foreach (Db::all('SELECT id, program_id FROM eng_accounts') as $a) {
            $h = $engine->history($a['id']);
            foreach (Invariants::checkAccount($h + ['shortfall' => $engine->config($a['program_id'])['shortfall']]) as $v) $violations[] = ['account' => $a['id']] + $v;
        }
        foreach (array_slice($violations, 0, 20) as $v) $engine->attention('ledger_violation', $v['account'] . ':' . $v['rule'], ['account' => $v['account'], 'rule' => $v['rule']], $now);
        return ['at' => $now, 'contacts' => $contacts, 'ordersChecked' => $checked, 'awarded' => $awarded, 'reversed' => $reversed, 'vouchersLapsed' => $lapsed, 'tiers' => $tierRun, 'referralsLapsed' => $referralsLapsed, 'violations' => count($violations)];
    }

    /** Hourly: continue approved marketing campaigns in limited batches. Does nothing while marketing e-mail is off. */
    public static function cronCampaigns(): void
    {
        self::guardCron();
        Http::ok(['ok' => true, 'at' => Units::now()] + \Alma\MarketingEmail::sendDue());
    }

    /** Monthly: remind inactive consented members at 18 months, close and unlink at 24. */
    public static function cronRetention(): void
    {
        self::guardCron();
        Http::ok(['ok' => true] + self::retention());
    }

    public static function retention(): array
    {
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $r = $engine->retentionSweep(Units::now());
        $pushed = 0;
        foreach ($r['reminded'] as $accountId) {
            $row = Db::one('SELECT subject_id FROM eng_accounts WHERE id = ?', [$accountId]);
            $c = $row ? $contacts->get((string) $row['subject_id']) : null;
            // The reminder goes only to someone who still agrees to push at this moment.
            if ($c && $c['userId'] && $contacts->canContact($c['id'], 'push')) {
                $s = \Alma\Push::toUser($c['userId'], ['title' => 'Jūsų lojalumo taškai', 'body' => 'Seniai nesimatėme. Prisijunkite ir pasitikrinkite savo taškus.', 'tag' => 'alma-retention', 'url' => '/mano']);
                if (($s['sent'] ?? 0) > 0) $pushed++;
            }
        }
        return ['at' => Units::now(), 'reminded' => count($r['reminded']), 'remindersPushed' => $pushed, 'closed' => count($r['closed'])];
    }
}
