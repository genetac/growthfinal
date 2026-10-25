<?php
declare(strict_types=1);

namespace Alma;

/** Ports of src/lib/orders.ts, locations.ts (pricing) and track-auth.ts. */
final class Orders
{
    public const TRACK_RATE_MESSAGE = 'Per daug bandymų. Bandykite po 15 min. arba naudokite nuorodą iš laiško.';
    public const ACCESS_DENIED = 'Neteisingas patvirtinimas — naudokite laiške gautą nuorodą arba įveskite paskutinius 4 telefono skaitmenis.';

    public static function statusLt(string $status): string
    {
        return Config::shared('statusLt')[$status] ?? $status;
    }

    public static function statuses(): array
    {
        return Config::shared('orderStatuses');
    }

    public static function items(?string $json): array
    {
        $a = Json::decode($json ?? '[]', []);
        return is_array($a) && array_is_list($a) ? $a : [];
    }

    /** Next "AC-1042" style number — atomic (runs inside the caller's write transaction). */
    public static function nextNumber(): string
    {
        return Db::tx(function () {
            $orders = Json::obj(Settings::get('orders')) + Json::obj(Settings::defaults()['orders']);
            $num = (int) $orders['nextNumber'];
            $orders['nextNumber'] = $num + 1;
            Settings::put('orders', Json::encode($orders));
            return $orders['prefix'] . '-' . $num;
        });
    }

    public static function pushHistory(string $historyJson, string $status, array $extra = []): string
    {
        $h = self::items($historyJson);
        $h[] = ['status' => $status, 'at' => Db::isoNow()] + $extra;
        return Json::encode($h);
    }

    /** Server-side cart pricing; sold-out (86'd) items are reported by name. */
    public static function priceCart(array $items): array
    {
        $aggregate = [];
        foreach ($items as $it) if (is_array($it) && is_string($it['id'] ?? null)) $aggregate[$it['id']] = ($aggregate[$it['id']] ?? 0) + max(0, (int) floor(is_numeric($it['qty'] ?? null) ? (float) $it['qty'] : 0));
        $items = []; foreach ($aggregate as $id => $qty) $items[] = ['id' => $id, 'qty' => $qty];
        $ids = [];
        foreach ($items as $it) if (is_array($it) && is_string($it['id'] ?? null)) $ids[] = $it['id'];
        $byId = [];
        if ($ids) {
            $ph = implode(',', array_fill(0, count($ids), '?'));
            foreach (Db::all("SELECT id, name, price, inStock, stockCount FROM MenuItem WHERE active = 1 AND id IN ($ph)", $ids) as $r) $byId[$r['id']] = $r;
        }
        $clean = [];
        $soldOut = [];
        $total = 0.0;
        foreach ($items as $it) {
            $d = is_array($it) ? ($byId[$it['id'] ?? ''] ?? null) : null;
            if (!$d) continue;
            if (!Db::bool($d['inStock']) || $it['qty'] > 50 || ($d['stockCount'] !== null && (int) $it['qty'] > (int) $d['stockCount'])) {
                $soldOut[] = $d['name'];
                continue;
            }
            $qty = max(0, min(50, (int) floor(is_numeric($it['qty'] ?? null) ? (float) $it['qty'] : 0)));
            if ($qty === 0) continue;
            $price = $d['price'] + 0;
            $clean[] = ['id' => $d['id'], 'name' => $d['name'], 'price' => $price, 'qty' => $qty];
            $total += $price * $qty;
        }
        return ['clean' => $clean, 'total' => self::round2($total), 'soldOut' => $soldOut];
    }

    /** Must run in the same write transaction as order creation. */
    public static function reserveStock(array $items): array
    {
        $reserved = [];
        foreach ($items as $item) {
            $row = Db::one('SELECT * FROM MenuItem WHERE id = ? AND active = 1 AND inStock = 1', [$item['id']]);
            if (!$row || (float) $row['price'] !== (float) $item['price']) throw new HttpError(409, 'Krepšelis pasikeitė. Atnaujinkite.');
            if ($row['stockCount'] !== null) {
                if (Db::exec('UPDATE MenuItem SET stockCount = stockCount - ? WHERE id = ? AND stockCount >= ?', [$item['qty'], $item['id'], $item['qty']]) !== 1) throw new HttpError(409, 'Nepakanka likučio.');
                $reserved[] = ['id'=>$item['id'], 'qty'=>$item['qty']];
            }
        }
        return $reserved;
    }
    public static function releaseStock(string $orderId): bool
    {
        return Db::tx(function () use ($orderId) {
            $key = 'inventory:'.$orderId;
            $reservation = Settings::get($key);
            $order = Db::one('SELECT * FROM "Order" WHERE id = ?', [$orderId]);
            if (!$order || $order['paymentStatus']==='paid' || $order['status']==='cancelled') return false;
            if (!$reservation) { Db::exec('UPDATE "Order" SET status=? WHERE id=?',['cancelled',$orderId]); return true; }
            if ($reservation['state']!=='reserved') return false;
            foreach ($reservation['items'] as $item) Db::exec('UPDATE MenuItem SET stockCount=stockCount+? WHERE id=? AND stockCount IS NOT NULL', [$item['qty'],$item['id']]);
            $reservation['state']='released'; Settings::put($key, Json::encode($reservation));
            Db::exec("UPDATE \"Order\" SET status='cancelled' WHERE id=?", [$orderId]); return true;
        });
    }

    public static function expireUnpaidInventory(): int {
        $released=0;
        foreach(Db::all("SELECT key,value FROM Setting WHERE key LIKE 'inventory:%' AND json_extract(value,'$.state')='reserved' LIMIT 500") as $row){
            $value=Json::obj($row['value']);$id=substr($row['key'],10);$order=Db::one('SELECT status,paymentStatus FROM "Order" WHERE id=?',[$id]);
            if($order && $order['status']==='awaiting' && $order['paymentStatus']!=='paid' && strtotime($value['expiresAt']??'')*1000<=Db::now() && self::releaseStock($id))$released++;
        }
        return $released;
    }

    public static function round2(float $v): float
    {
        // Math.round(v * 100) / 100 (half up, like JavaScript)
        return floor($v * 100 + 0.5) / 100;
    }

    public static function totals(float $subtotal, float $taxRate, float $deliveryFee): array
    {
        $sub = self::round2($subtotal);
        $tax = self::round2($sub * ($taxRate / 100));
        $fee = $deliveryFee > 0 ? self::round2($deliveryFee) : 0;
        return ['subtotal' => $sub, 'tax' => $tax, 'deliveryFee' => $fee, 'total' => self::round2($sub + $tax + $fee)];
    }

    /** Global store settings merged with the default branch's overrides. */
    public static function pricing(): array
    {
        $store = Settings::all()['store'];
        $loc = Db::one('SELECT * FROM Location WHERE isActive = 1 AND isDefault = 1 ORDER BY sortOrder ASC LIMIT 1')
            ?? Db::one('SELECT * FROM Location WHERE isActive = 1 ORDER BY sortOrder ASC LIMIT 1');
        return [
            'store' => $store,
            'locationId' => $loc['id'] ?? null,
            'locationName' => $loc['name'] ?? null,
            'taxRate' => (float) ($loc['taxRate'] ?? $store['taxRate']),
            'deliveryFee' => (float) ($loc['deliveryFee'] ?? $store['deliveryFee']),
        ];
    }

    // ---------- public tracking authorization ----------

    public static function newTrackToken(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '=');
    }

    /**
     * "ok" | "forbidden" | "limited". Token never limited; the 4-digit phone
     * check is: 5 failures per order+IP / 15 min, 20 per order / hour (SEC-006).
     */
    public static function authorizeTrack(array $order, ?string $t, ?string $p4, string $ip): string
    {
        $num = strtoupper((string) $order['number']);
        if ($t !== null && $t !== '' && !empty($order['trackToken']) && hash_equals((string) $order['trackToken'], trim($t))) {
            RateLimit::clear("p4|{$num}|{$ip}");
            return 'ok';
        }
        $given = preg_replace('/\D/', '', (string) $p4);
        $digits = preg_replace('/\D/', '', (string) ($order['phone'] ?? ''));
        if (strlen($given) === 4) {
            if (RateLimit::blocked("p4|{$num}|*", 20) || RateLimit::blocked("p4|{$num}|{$ip}", 5)) return 'limited';
            if (strlen($digits) >= 4 && hash_equals(substr($digits, -4), $given)) {
                RateLimit::clear("p4|{$num}|{$ip}");
                return 'ok';
            }
            RateLimit::fail("p4|{$num}|{$ip}", 900000);
            RateLimit::fail("p4|{$num}|*", 3600000);
        }
        return 'forbidden';
    }

    /** SEC-010: owner session, tracking token or phone last 4 — else 403/429. */
    public static function requireAccess(array $order, ?string $t, ?string $p4): void
    {
        $user = UserAuth::current();
        if ($user && !empty($order['userId']) && $order['userId'] === $user['id']) return;
        $verdict = self::authorizeTrack($order, $t, $p4, Http::clientIp());
        if ($verdict === 'limited') throw new HttpError(429, self::TRACK_RATE_MESSAGE);
        if ($verdict === 'forbidden') throw new HttpError(403, self::ACCESS_DENIED);
    }

    /** Europe/Vilnius [day index 0=Sun, minutes since midnight]. */
    public static function vilniusNow(): array
    {
        $d = new \DateTimeImmutable('now', new \DateTimeZone('Europe/Vilnius'));
        return ['dayIdx' => (int) $d->format('w'), 'minutes' => (int) $d->format('G') * 60 + (int) $d->format('i')];
    }

    /** Order row → the JSON shape Prisma returns (booleans, ISO dates). */
    public static function present(array $o): array
    {
        foreach (['isRead', 'marketingConsent'] as $b) if (array_key_exists($b, $o)) $o[$b] = Db::bool($o[$b]);
        foreach (['createdAt', 'updatedAt', 'paidAt', 'prepSetAt'] as $d) if (array_key_exists($d, $o)) $o[$d] = Db::iso($o[$d]);
        foreach (['total', 'taxAmount'] as $n) if (array_key_exists($n, $o) && $o[$n] !== null) $o[$n] = $o[$n] + 0;
        foreach (['guests', 'prepMinutes'] as $n) if (array_key_exists($n, $o) && $o[$n] !== null) $o[$n] = (int) $o[$n];
        return $o;
    }
}
