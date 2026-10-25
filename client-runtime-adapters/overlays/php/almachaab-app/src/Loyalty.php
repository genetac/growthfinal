<?php
declare(strict_types=1);

namespace Alma;

/** Ports of src/lib/loyalty.ts, fulfill.ts and crm.ts. */
final class Loyalty
{
    public const DEFAULTS = ['enabled' => false, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0];

    public static function config(): array
    {
        return array_merge(self::DEFAULTS, Json::obj(Settings::get('loyalty')));
    }

    public static function setConfig(array $patch): array
    {
        $m = array_merge(self::config(), $patch);
        $m['pointsPerEuro'] = max(0, min(100, round((float) $m['pointsPerEuro'] * 100) / 100));
        $m['stampGoal'] = max(1, min(100, (int) floor((float) $m['stampGoal']) ?: 8));
        $m['welcomeBonus'] = max(0, min(10000, (int) floor((float) $m['welcomeBonus'])));
        if (floor($m['pointsPerEuro']) == $m['pointsPerEuro']) $m['pointsPerEuro'] = (int) $m['pointsPerEuro'];
        Settings::set('loyalty', $m);
        return $m;
    }

    public static function profile(string $userId): array
    {
        $p = Db::one('SELECT * FROM LoyaltyProfile WHERE userId = ?', [$userId]);
        if ($p) return $p;
        $now = Db::now();
        Db::exec('INSERT OR IGNORE INTO LoyaltyProfile (id, userId, points, lifetimePoints, stamps, totalStamps, createdAt, updatedAt) VALUES (?, ?, 0, 0, 0, 0, ?, ?)', [Db::cuid(), $userId, $now, $now]);
        return Db::one('SELECT * FROM LoyaltyProfile WHERE userId = ?', [$userId]) ?? throw new HttpError(500, 'Lojalumo profilis nerastas.');
    }

    private static function ledger(string $profileId, string $type, int $points, ?string $orderId, string $note): void
    {
        Db::insert('LoyaltyTransaction', ['id' => Db::cuid(), 'profileId' => $profileId, 'type' => $type, 'points' => $points, 'orderId' => $orderId, 'note' => $note, 'createdAt' => Db::now()]);
    }

    public static function welcomeBonus(string $userId): ?int
    {
        $cfg = self::config();
        if (!$cfg['enabled'] || (int) $cfg['welcomeBonus'] <= 0) return null;
        $p = self::profile($userId);
        if (Db::value("SELECT 1 FROM LoyaltyTransaction WHERE profileId = ? AND type = 'welcome'", [$p['id']])) return null;
        $bonus = (int) $cfg['welcomeBonus'];
        Db::tx(function () use ($p, $bonus) {
            self::ledger($p['id'], 'welcome', $bonus, null, 'Sveiki atvykę į Alma Chaab lojalumą!');
            Db::exec('UPDATE LoyaltyProfile SET points = points + ?, lifetimePoints = lifetimePoints + ?, updatedAt = ? WHERE id = ?', [$bonus, $bonus, Db::now(), $p['id']]);
        });
        return $bonus;
    }

    /** Idempotent per order (unique profileId+orderId+type in the ledger). */
    public static function awardForOrder(array $order): ?array
    {
        if (empty($order['userId'])) return null;
        $cfg = self::config();
        if (!$cfg['enabled']) return null;
        $p = self::profile($order['userId']);
        $points = max(0, (int) floor((float) $order['total'] * (float) $cfg['pointsPerEuro']));
        try {
            return Db::tx(function () use ($p, $points, $order, $cfg) {
                self::ledger($p['id'], 'earn', $points, $order['id'], 'Užsakymas #' . $order['number']);
                self::ledger($p['id'], 'stamp', 0, $order['id'], 'Stampas už #' . $order['number']);
                $fresh = Db::one('SELECT stamps FROM LoyaltyProfile WHERE id = ?', [$p['id']]);
                $after = (int) $fresh['stamps'] + 1;
                $goal = (int) $cfg['stampGoal'];
                $carry = $goal > 0 ? intdiv($after, $goal) * $goal : 0;
                Db::exec('UPDATE LoyaltyProfile SET points = points + ?, lifetimePoints = lifetimePoints + ?, stamps = ?, totalStamps = totalStamps + 1, updatedAt = ? WHERE id = ?', [$points, $points, $after - $carry, Db::now(), $p['id']]);
                return ['points' => $points, 'stamps' => 1];
            });
        } catch (\PDOException $error) {
            if (!str_contains($error->getMessage(), 'UNIQUE constraint failed: LoyaltyTransaction.')) throw $error;
            return null; // already awarded for this order
        }
    }

    public static function awardFor(string $orderId): ?array
    {
            $o = Db::one('SELECT id, userId, total, number FROM "Order" WHERE id = ?', [$orderId]);
            if (!$o || empty($o['userId'])) return null;
            $award = self::awardForOrder($o);
            if ($award && $award['points'] > 0) {
                Push::toUser($o['userId'], ['title' => '＋ ' . $award['points'] . ' lojalumo taškų ✓', 'body' => 'Užsakymas #' . $o['number'] . ' — jau turite taškų prizams /mano puslapyje.', 'tag' => 'alma-loyalty', 'url' => '/mano']);
            }
            return $award;
    }

    public static function redeem(string $userId, string $rewardId): array
    {
        if (!self::config()['enabled']) throw new HttpError(400, 'Lojalumo programa šiuo metu neaktyvi.');
        $reward = Db::one('SELECT * FROM Reward WHERE id = ?', [$rewardId]);
        if (!$reward || !Db::bool($reward['active'])) throw new HttpError(400, 'Šis prizas nebegalioja.');
        $p = self::profile($userId);
        $cost = (int) $reward['pointsCost'];
        return Db::tx(function () use ($p, $rewardId) {
            $reward=Db::one('SELECT * FROM Reward WHERE id=?',[$rewardId]);if (!$reward || !Db::bool($reward['active']) || (int)$reward['pointsCost']<1) throw new HttpError(400,'Reward unavailable.');$cost=(int)$reward['pointsCost'];
            $points = (int) Db::value('SELECT points FROM LoyaltyProfile WHERE id = ?', [$p['id']]);
            if ($points < $cost) throw new HttpError(400, "Trūksta taškų — reikia {$cost}, turite {$points}.");
            $raw = strtoupper(bin2hex(random_bytes(4)));
            $code = 'ALMA-' . substr($raw, 0, 4) . '-' . substr($raw, 4, 4);
            $now = Db::now();
            if(Db::exec('UPDATE LoyaltyProfile SET points = points - ?, updatedAt = ? WHERE id = ? AND points >= ?', [$cost, $now, $p['id'],$cost])!==1)throw new HttpError(409,'Points changed. Refresh.');
            $row = ['id' => Db::cuid(), 'profileId' => $p['id'], 'rewardId' => $reward['id'], 'pointsSpent' => $cost, 'code' => $code, 'status' => 'issued', 'usedAt' => null, 'createdAt' => $now];
            Db::insert('RewardRedemption', $row);
            self::ledger($p['id'], 'redeem', -$cost, null, 'Prizas: ' . $reward['name']);
            $row['createdAt'] = Db::iso($now);
            return $row;
        });
    }

    public static function useVoucher(string $code): array
    {
        $r = Db::one('SELECT * FROM RewardRedemption WHERE code = ?', [$code]);
        if (!$r) throw new HttpError(400, 'Kuponas nerastas.');
        if ($r['status'] !== 'issued') throw new HttpError(400, 'Kuponas jau panaudotas.');
        $now = Db::now();
        if(Db::exec("UPDATE RewardRedemption SET status = 'used', usedAt = ? WHERE code = ? AND status='issued'", [$now, $code])!==1)throw new HttpError(409,'Voucher already used.');
        return array_merge($r, ['status' => 'used', 'usedAt' => Db::iso($now), 'createdAt' => Db::iso($r['createdAt']), 'pointsSpent' => (int) $r['pointsSpent']]);
    }

    // ---------- fulfill.ts ----------

    /** Single "paid" funnel (here: cash/card at the venue, marked by staff). Idempotent. */
    public static function markPaid(string $orderId, string $method, string $ref): array
    {
        $result = Db::tx(function () use ($orderId,$method,$ref) {
            $o=Db::one('SELECT * FROM "Order" WHERE id=?',[$orderId]);
            if (!$o) return ['ok'=>false];
            if ($o['paymentStatus']==='paid') return ['ok'=>true,'alreadyPaid'=>true];
            if ($o['status']==='cancelled') throw new HttpError(409,'Payment arrived after cancellation. Reconcile stock and payment.');
            $next=in_array($o['status'],['new','awaiting'],true)?'confirmed':$o['status'];
            Db::update('Order',$orderId,['paymentStatus'=>'paid','paymentMethod'=>$method,'paymentRef'=>mb_substr($ref,0,200),'paidAt'=>Db::now(),'status'=>$next,'updatedAt'=>Db::now()]);
            Outbox::enqueue('paid',$orderId);
            Outbox::enqueue('outcome-paid',$orderId);
            return ['ok'=>true,'number'=>$o['number'],'trackToken'=>$o['trackToken'],'status'=>$next];
        });
        Http::defer(fn()=>Outbox::drain(5)); return $result;
    }

    // ---------- crm.ts ----------

    public static function dormant(int $days): array
    {
        $now = Db::now();
        $cutoff = $now - max(1, $days) * 86400000;
        $last = [];
        foreach (Db::all('SELECT userId, MAX(createdAt) m FROM "Order" WHERE userId IS NOT NULL GROUP BY userId') as $r) $last[$r['userId']] = Db::ms($r['m']);
        $push = array_flip(array_column(Db::all("SELECT DISTINCT userId FROM PushSubscription WHERE audience = 'customer' AND userId IS NOT NULL"), 'userId'));
        $points = array_column(Db::all('SELECT userId, points FROM LoyaltyProfile'), 'points', 'userId');
        $out = [];
        foreach (Db::all('SELECT id, name, email, createdAt FROM "User"') as $u) {
            $l = $last[$u['id']] ?? null;
            if ($l !== null && $l >= $cutoff) continue;
            $anchor = $l ?? Db::ms($u['createdAt']);
            if ($anchor !== null && $anchor > $cutoff) continue;
            $out[] = [
                'userId' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'lastOrderAt' => $l !== null ? Db::iso($l) : null,
                'daysSilent' => (int) floor(($now - (int) $anchor) / 86400000), 'hasPush' => isset($push[$u['id']]), 'points' => (int) ($points[$u['id']] ?? 0),
            ];
        }
        usort($out, fn($a, $b) => $b['daysSilent'] <=> $a['daysSilent']);
        return $out;
    }

    public const WINBACK_MESSAGE = 'Jau kurį laiką nesimatėm — jūsų mėgstami Libano skoniai vis dar kvepia Alma Chaab virtuvėje. Užsisakykite atsiėmimui internetu ir grįžkite paragauti!';

    public static function winBack(array $opts): array
    {
        if (empty(Json::obj(Settings::get('loyalty'))['enabled'])) throw new HttpError(500, 'Lojalumo / CRM pilotas dar neįjungtas. Pirmiausia suderinkite taisykles ir sutikimus.');
        if (($opts['sendEmail'] ?? true) !== false) throw new HttpError(500, 'Reklaminiai laiškai išjungti, kol neįgyvendintas ir nepatikrintas atskiras el. pašto sutikimų bei atsisakymo procesas.');
        $days = max(1, min(365, (int) ($opts['days'] ?? 14)));
        $message = mb_substr((string) (($opts['message'] ?? '') ?: self::WINBACK_MESSAGE), 0, 600);
        $pushSent = 0;
        $recipients = [];
        $dormant = self::dormant($days);
        foreach ($dormant as $c) {
            $did = false;
            if (($opts['sendPush'] ?? true) !== false && $c['hasPush']) {
                $r = Push::toUser($c['userId'], ['title' => 'Seniai matėmės Alma Chaab? ✦', 'body' => mb_substr($message, 0, 140), 'tag' => 'alma-winback', 'url' => '/mano']);
                if ($r['sent'] > 0) {
                    $pushSent++;
                    $did = true;
                }
            }
            if ($did) $recipients[] = ['name' => $c['name'], 'email' => $c['email'], 'push' => true, 'emailed' => false];
        }
        $result = ['targeted' => count($dormant), 'pushSent' => $pushSent, 'emailsSent' => 0, 'recipients' => $recipients];
        Settings::set('crmLastRun', ['at' => Db::isoNow(), 'days' => $days, 'targeted' => $result['targeted'], 'pushSent' => $pushSent, 'emailsSent' => 0]);
        return $result;
    }
}
