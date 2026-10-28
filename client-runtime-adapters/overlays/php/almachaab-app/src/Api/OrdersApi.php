<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\{Auth, Config, Db, Http, HttpError, Json, Loyalty, Mail, Orders, Push, Settings};

/** Staff order handling — ports of admin/{orders,orders/[id],overview,kitchen,push,locations}. */
final class OrdersApi
{
    public static function list(): void
    {
        Auth::require('orders');
        $type = Http::query('type') ?: 'all';
        $status = Http::query('status') ?: 'all';
        $q = mb_strtolower(trim(Http::query('q') ?? ''));
        $where = [];
        $params = [];
        if ($type !== 'all') {
            $where[] = 'o.type = ?';
            $params[] = $type;
        }
        if ($status !== 'all') {
            $where[] = 'o.status = ?';
            $params[] = $status;
        }
        // Staff without "history" only see orders that are still open.
        $contacts = Auth::can('contacts');
        if (!Auth::can('history')) $where[] = "o.status NOT IN ('completed','cancelled')";
        $sql = 'SELECT o.*, l.name AS _loc FROM "Order" o LEFT JOIN Location l ON l.id = o.locationId' . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY o.createdAt DESC';
        $out = [];
        foreach (Db::all($sql, $params) as $o) {
            if ($q !== '' && !str_contains(mb_strtolower($o['number']), $q) && !str_contains(mb_strtolower($o['customerName']), $q) && !str_contains(mb_strtolower($o['phone']), $q)) continue;
            $loc = $o['_loc'];
            unset($o['_loc']);
            $row = Orders::present($o);
            if (!$contacts) [$row['phone'], $row['email']] = ['', ''];
            $row['location'] = $loc !== null ? ['name' => $loc] : null;
            $row['statusLabel'] = Orders::statusLt($o['status']);
            $row['locationName'] = $loc ?? '';
            $row['items'] = Orders::items($o['itemsJson']);
            $row['history'] = Orders::items($o['historyJson']);
            $out[] = $row;
        }
        Http::ok(['orders' => $out]);
    }

    public static function patch(string $id): void
    {
        Auth::require('orders');
        $body = Http::json(true);
        $order = Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]);
        if (!$order) throw new HttpError(404, 'not-found');
        $current = $order;
        if (($body['paid'] ?? null) === true && $order['paymentStatus'] !== 'paid') {
            $paid = Loyalty::markPaid($id, 'venue', 'admin-' . Db::now());
            if ($paid['ok']) $current = Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]) ?? $order;
        }
        $data = [];
        $emailEvent = null;
        if (!empty($body['status'])) {
            $status = (string) $body['status'];
            if (!in_array($status, Orders::statuses(), true)) throw new HttpError(400, 'bad-status');
            if ($current['status']==='cancelled' && $status!=='cancelled') throw new HttpError(409,'Create a new order after inventory release.');
            if ($status==='cancelled' && $current['status']!=='cancelled') { Orders::releaseStock($id);$current=Db::one('SELECT * FROM "Order" WHERE id=?',[$id]);if ($current['paymentStatus']==='paid') throw new HttpError(409,'Reconcile payment before cancellation.'); try { Loyalty::reverseForOrder($id, 'admin'); } catch (\Throwable) {} }
            $data['status'] = $status;
            $data['isRead'] = 1;
            if ($status !== $current['status']) $emailEvent = $status;
        }
        if (is_bool($body['isRead'] ?? null)) $data['isRead'] = $body['isRead'] ? 1 : 0;
        if (is_string($body['pickupTime'] ?? null)) $data['pickupTime'] = mb_substr($body['pickupTime'], 0, 40);
        if (is_string($body['note'] ?? null)) $data['note'] = mb_substr($body['note'], 0, 1000);
        if (array_key_exists('prepMinutes', $body)) {
            $mins = max(0, min(480, (int) floor(is_numeric($body['prepMinutes']) ? (float) $body['prepMinutes'] : 0)));
            $data['prepMinutes'] = $mins > 0 ? $mins : null;
            $data['prepSetAt'] = $mins > 0 ? Db::now() : null;
        }
        $updated = $current;
        if ($data) {
            $extra = ['by' => 'admin'];
            if (!empty($data['prepMinutes'])) $extra['prepMinutes'] = $data['prepMinutes'];
            $data['historyJson'] = Orders::pushHistory($current['historyJson'], (string) ($data['status'] ?? $current['status']), $extra);
            $data['updatedAt'] = Db::now();
            Db::update('Order', $id, $data);
            $updated = Db::one('SELECT * FROM "Order" WHERE id = ?', [$id]);
            if (($data['status'] ?? null) === 'completed' && $updated['paymentStatus'] !== 'paid') {
                Http::defer(fn() => Loyalty::awardFor($id));
            }
        }
        $email = null;
        if ($emailEvent) {
            $events = $updated['type'] === 'pickup' ? ['confirmed', 'ready', 'cancelled'] : ['confirmed', 'cancelled'];
            if (in_array($emailEvent, $events, true)) {
                $email = Mail::orderEvent($updated, $emailEvent);
                Db::exec('UPDATE "Order" SET historyJson = ? WHERE id = ?', [Orders::pushHistory($updated['historyJson'], $updated['status'], ['emailSent' => $email]), $id]);
            }
        }
        Http::ok(['ok' => true, 'order' => Orders::present($updated) + ['statusLabel' => Orders::statusLt($updated['status'])], 'email' => $email]);
    }

    public static function delete(string $id): void
    {
        Auth::require('orders');
        throw new HttpError(409,'Orders are retained for audit. Cancel an unpaid order instead.');
        Http::ok(['ok' => true]);
    }

    private static function dayStart(): int
    {
        return (new \DateTimeImmutable('today', new \DateTimeZone('Europe/Vilnius')))->getTimestamp() * 1000;
    }

    public static function overview(): void
    {
        Auth::require('orders');
        $start = self::dayStart();
        $orders = Db::all('SELECT * FROM "Order" ORDER BY createdAt DESC');
        $unread = $active = $today = $upcoming = $open = 0;
        $revenue = 0.0;
        foreach ($orders as $o) {
            if (!Db::bool($o['isRead'])) $unread++;
            if (!in_array($o['status'], ['completed', 'cancelled'], true)) $active++;
            $isToday = Db::ms($o['createdAt']) >= $start;
            if ($isToday) $today++;
            if ($o['type'] === 'reservation' && in_array($o['status'], ['new', 'confirmed'], true)) $upcoming++;
            if ($o['type'] === 'pickup' && in_array($o['status'], ['new', 'awaiting', 'confirmed', 'preparing', 'ready'], true)) $open++;
            if ($isToday && $o['type'] === 'pickup' && $o['status'] !== 'cancelled') $revenue += (float) $o['total'];
        }
        $latest = array_map(fn($o) => [
            'id' => $o['id'], 'number' => $o['number'], 'type' => $o['type'], 'status' => $o['status'], 'statusLabel' => Orders::statusLt($o['status']),
            'customerName' => $o['customerName'], 'phone' => $o['phone'], 'total' => $o['total'] + 0,
            'when' => $o['type'] === 'pickup' ? $o['pickupTime'] : $o['resDate'] . ' ' . $o['resTime'], 'guests' => (int) $o['guests'],
            'isRead' => Db::bool($o['isRead']), 'createdAt' => Db::iso($o['createdAt']),
        ], array_slice($orders, 0, 12));
        Http::ok(['stats' => ['unread' => $unread, 'activeCount' => $active, 'todayCount' => $today, 'upcomingReservations' => $upcoming, 'openPickups' => $open, 'revenueToday' => $revenue], 'latest' => $latest]);
    }

    private static function kitchenShape(array $o, array $opt): array
    {
        $readyAt = (!empty($o['prepMinutes']) && $o['prepSetAt'] !== null) ? Db::iso(Db::ms($o['prepSetAt']) + (int) $o['prepMinutes'] * 60000) : null;
        return [
            'id' => $o['id'], 'number' => $o['number'], 'type' => $o['type'], 'status' => $o['status'], 'statusLabel' => Orders::statusLt($o['status']),
            'customerName' => $o['customerName'], 'phone' => $opt['contacts'] ? $o['phone'] : '', 'email' => $opt['contacts'] ? ($o['email'] ?? '') : '',
            'items' => array_map(fn($i) => ['name' => $i['name'] ?? '', 'qty' => $i['qty'] ?? 0] + ($opt['prices'] ? ['price' => ($i['price'] ?? 0) + 0] : []), Orders::items($o['itemsJson'])),
            'total' => $opt['prices'] ? $o['total'] + 0 : null, 'payable' => (float) $o['total'] > 0,
            'pickupTime' => $o['pickupTime'], 'resDate' => $o['resDate'], 'resTime' => $o['resTime'], 'guests' => (int) $o['guests'],
            'experiences' => (string) ($o['experiences'] ?? ''), 'note' => $o['note'],
            'prepMinutes' => $o['prepMinutes'] === null ? null : (int) $o['prepMinutes'], 'prepSetAt' => Db::iso($o['prepSetAt']),
            'readyAt' => $readyAt, 'createdAt' => Db::iso($o['createdAt']), 'updatedAt' => Db::iso($o['updatedAt']), 'isRead' => Db::bool($o['isRead']),
            'paymentStatus' => $o['paymentStatus'], 'paymentMethod' => $o['paymentMethod'],
        ];
    }

    private static function kitchenView(): array
    {
        $d = Config::shared('kitchenViewDefaults') ?? [];
        $raw = Json::obj(Settings::get('kitchenView') ?? []);
        $out = $d;
        if (in_array($raw['theme'] ?? null, ['dark', 'light'], true)) $out['theme'] = $raw['theme'];
        foreach (['showTomorrow', 'showPrices', 'bigText'] as $k) if (is_bool($raw[$k] ?? null)) $out[$k] = $raw[$k];
        return $out;
    }

    public static function kitchen(): void
    {
        Auth::require('orders');
        $view = self::kitchenView();
        $perms = ['history' => Auth::can('history'), 'contacts' => Auth::can('contacts'), 'owner' => Auth::isOwner()];
        $opt = ['contacts' => $perms['contacts'], 'prices' => $view['showPrices'] || $perms['owner']];
        $tz = new \DateTimeZone('Europe/Vilnius');
        $today = (new \DateTimeImmutable('now', $tz))->format('Y-m-d');
        $tomorrow = (new \DateTimeImmutable('tomorrow', $tz))->format('Y-m-d');
        $start = self::dayStart();
        $incoming = Db::all("SELECT * FROM \"Order\" WHERE status IN ('new','awaiting') ORDER BY createdAt ASC");
        $active = Db::all("SELECT * FROM \"Order\" WHERE status IN ('confirmed','preparing','ready') ORDER BY createdAt ASC");
        $upcoming = Db::all("SELECT * FROM \"Order\" WHERE type = 'reservation' AND resDate IN (?, ?) AND status != 'cancelled' ORDER BY resDate ASC, resTime ASC", [$today, $tomorrow]);
        $todayRows = Db::all('SELECT * FROM "Order" WHERE createdAt >= ? ORDER BY createdAt DESC', [$start]);
        $unread = (int) Db::value("SELECT COUNT(*) FROM \"Order\" WHERE isRead = 0 AND status IN ('new','awaiting')");
        $history = $perms['history'] ? Db::all("SELECT * FROM \"Order\" WHERE status IN ('completed','cancelled') ORDER BY updatedAt DESC LIMIT 60") : [];
        $done = count(array_filter($todayRows, fn($o) => in_array($o['status'], ['completed', 'cancelled'], true)));
        $revenue = 0.0;
        foreach ($todayRows as $o) if ($o['type'] === 'pickup' && $o['status'] !== 'cancelled') $revenue += (float) $o['total'];
        $shape = fn($o) => self::kitchenShape($o, $opt);
        $now = array_values(array_filter($active, fn($o) => $o['type'] === 'pickup' || $o['resDate'] === '' || $o['resDate'] <= $today));
        $todayList = array_merge(
            array_values(array_filter($upcoming, fn($o) => $o['resDate'] === $today)),
            array_values(array_filter($todayRows, fn($o) => $o['type'] === 'pickup' && $o['status'] !== 'cancelled')),
        );
        usort($todayList, fn($a, $b) => strcmp($a['type'] === 'pickup' ? $a['pickupTime'] : $a['resTime'], $b['type'] === 'pickup' ? $b['pickupTime'] : $b['resTime']));
        Http::ok([
            'incoming' => array_map($shape, $incoming),
            'active' => array_map($shape, $now),
            'todayList' => array_map($shape, $todayList),
            'tomorrow' => ($view['showTomorrow'] || $perms['owner']) ? array_map($shape, array_values(array_filter($upcoming, fn($o) => $o['resDate'] === $tomorrow))) : [],
            'history' => array_map($shape, $history),
            'today' => ['count' => count($todayRows), 'done' => $done, 'revenue' => $opt['prices'] ? Orders::round2($revenue) : null],
            'dates' => ['today' => $today, 'tomorrow' => $tomorrow],
            'unread' => $unread,
            'view' => $view,
            'perms' => $perms,
        ]);
    }

    /** Owner chooses how the kitchen board looks for everyone. */
    public static function kitchenViewPut(): void
    {
        Auth::requireOwner();
        $b = Http::json(true);
        $out = Config::shared('kitchenViewDefaults') ?? [];
        if (in_array($b['theme'] ?? null, ['dark', 'light'], true)) $out['theme'] = $b['theme'];
        foreach (['showTomorrow', 'showPrices', 'bigText'] as $k) if (is_bool($b[$k] ?? null)) $out[$k] = $b[$k];
        Settings::put('kitchenView', Json::encode($out));
        Http::ok(['ok' => true, 'view' => $out]);
    }

    // ---------- owner push devices ----------

    public static function pushGet(): void
    {
        Auth::require('orders');
        Http::ok(['publicKey' => Push::vapid()['publicKey'], 'count' => (int) Db::value("SELECT COUNT(*) FROM PushSubscription WHERE audience = 'owner'")]);
    }

    public static function pushPost(): void
    {
        Auth::require('orders');
        $b = Http::json(true);
        $sub = Json::obj($b['subscription'] ?? null);
        $keys = Json::obj($sub['keys'] ?? null);
        $endpoint = is_string($sub['endpoint'] ?? null) ? $sub['endpoint'] : '';
        $p256dh = is_string($keys['p256dh'] ?? null) ? $keys['p256dh'] : '';
        $auth = is_string($keys['auth'] ?? null) ? $keys['auth'] : '';
        $label = is_string($b['label'] ?? null) ? mb_substr($b['label'], 0, 60) : '';
        if (!str_starts_with($endpoint, 'https://') || $p256dh === '' || $auth === '' || strlen($endpoint) > 2000) throw new HttpError(400, 'invalid-subscription');
        self::upsertSub($endpoint, $p256dh, $auth, $label, 'owner', null);
        Http::ok(['ok' => true, 'count' => (int) Db::value("SELECT COUNT(*) FROM PushSubscription WHERE audience = 'owner'")]);
    }

    public static function upsertSub(string $endpoint, string $p256dh, string $auth, ?string $label, string $audience, ?string $userId): void
    {
        $existing = Db::value('SELECT id FROM PushSubscription WHERE endpoint = ?', [$endpoint]);
        if ($existing) {
            $row = ['p256dh' => $p256dh, 'auth' => $auth, 'audience' => $audience, 'userId' => $userId];
            if ($label !== null && $audience === 'owner') $row['label'] = $label;
            Db::update('PushSubscription', (string) $existing, $row);
        } else {
            Db::insert('PushSubscription', ['id' => Db::cuid(), 'endpoint' => $endpoint, 'p256dh' => $p256dh, 'auth' => $auth, 'label' => $label ?? '', 'audience' => $audience, 'userId' => $userId, 'createdAt' => Db::now()]);
        }
    }

    public static function pushDelete(): void
    {
        Auth::require('orders');
        $b = Http::json(true);
        $endpoint = is_scalar($b['endpoint'] ?? null) ? (string) $b['endpoint'] : '';
        if ($endpoint === '') throw new HttpError(400, 'missing-endpoint');
        Db::exec('DELETE FROM PushSubscription WHERE endpoint = ?', [$endpoint]);
        Http::ok(['ok' => true]);
    }

    // ---------- locations ----------

    private static function locRow(array $l): array
    {
        foreach (['isActive', 'isDefault'] as $b) $l[$b] = Db::bool($l[$b]);
        foreach (['createdAt', 'updatedAt'] as $d) $l[$d] = Db::iso($l[$d]);
        foreach (['taxRate', 'deliveryFee'] as $n) $l[$n] = $l[$n] === null ? null : $l[$n] + 0;
        $l['sortOrder'] = (int) $l['sortOrder'];
        return $l;
    }

    private static function locInput(array $v): array
    {
        $out = [];
        if (is_string($v['name'] ?? null)) $out['name'] = mb_substr(trim($v['name']), 0, 120);
        if (is_string($v['address'] ?? null)) $out['address'] = mb_substr(trim($v['address']), 0, 200);
        if (is_string($v['phone'] ?? null)) $out['phone'] = mb_substr(trim($v['phone']), 0, 40);
        if (is_bool($v['isActive'] ?? null)) $out['isActive'] = $v['isActive'];
        if (is_bool($v['isDefault'] ?? null)) $out['isDefault'] = $v['isDefault'];
        if ((is_int($v['sortOrder'] ?? null) || is_float($v['sortOrder'] ?? null)) && is_finite((float) $v['sortOrder'])) $out['sortOrder'] = max(0, (int) floor((float) $v['sortOrder']));
        foreach (['taxRate' => 100, 'deliveryFee' => 1000] as $k => $max) {
            if (!array_key_exists($k, $v)) continue;
            if ($v[$k] === null || $v[$k] === '') $out[$k] = null;
            else $out[$k] = is_numeric($v[$k]) ? max(0, min($max, (float) $v[$k])) : null;
        }
        return $out;
    }

    public static function locationsGet(): void
    {
        Auth::requireOwner();
        $counts = array_column(Db::all('SELECT locationId, COUNT(*) c FROM "Order" WHERE locationId IS NOT NULL GROUP BY locationId'), 'c', 'locationId');
        Http::ok(['locations' => array_map(fn($l) => self::locRow($l) + ['_count' => ['orders' => (int) ($counts[$l['id']] ?? 0)]], Db::all('SELECT * FROM Location ORDER BY sortOrder ASC, createdAt ASC'))]);
    }

    public static function locationsPost(): void
    {
        Auth::requireOwner();
        $d = self::locInput(Http::json(true));
        $name = (string) ($d['name'] ?? '');
        if (mb_strlen($name) < 2) throw new HttpError(400, 'Įveskite filialo pavadinimą.');
        $l = Db::tx(function () use ($d, $name) {
            if (!empty($d['isDefault'])) Db::exec('UPDATE Location SET isDefault = 0');
            $count = (int) Db::value('SELECT COUNT(*) FROM Location');
            $now = Db::now();
            $row = [
                'id' => Db::cuid(), 'name' => $name, 'address' => $d['address'] ?? '', 'phone' => $d['phone'] ?? '',
                'isActive' => array_key_exists('isActive', $d) ? $d['isActive'] : true, 'isDefault' => !empty($d['isDefault']) || $count === 0,
                'taxRate' => $d['taxRate'] ?? null, 'deliveryFee' => $d['deliveryFee'] ?? null, 'sortOrder' => $d['sortOrder'] ?? $count, 'createdAt' => $now, 'updatedAt' => $now,
            ];
            Db::insert('Location', $row);
            return Db::one('SELECT * FROM Location WHERE id = ?', [$row['id']]);
        });
        Http::ok(['ok' => true, 'location' => self::locRow($l)]);
    }

    public static function locationsPut(): void
    {
        Auth::requireOwner();
        $b = Http::json(true);
        $id = is_scalar($b['id'] ?? null) ? (string) $b['id'] : '';
        if (!Db::value('SELECT 1 FROM Location WHERE id = ?', [$id])) throw new HttpError(404, 'Filialas nerastas.');
        $d = self::locInput($b);
        Db::tx(function () use ($d, $id) {
            if (!empty($d['isDefault'])) Db::exec('UPDATE Location SET isDefault = 0 WHERE id <> ?', [$id]);
            Db::update('Location', $id, $d + ['updatedAt' => Db::now()]);
        });
        Http::ok(['ok' => true, 'location' => self::locRow(Db::one('SELECT * FROM Location WHERE id = ?', [$id]))]);
    }

    public static function locationsDelete(): void
    {
        Auth::requireOwner();
        $id = Http::query('id') ?? '';
        if (!Db::value('SELECT 1 FROM Location WHERE id = ?', [$id])) throw new HttpError(404, 'Filialas nerastas.');
        Db::tx(function () use ($id) {
            Db::exec('UPDATE "Order" SET locationId = NULL WHERE locationId = ?', [$id]);
            Db::exec('UPDATE MenuItem SET locationId = NULL WHERE locationId = ?', [$id]);
            Db::exec('DELETE FROM Location WHERE id = ?', [$id]);
            if ((int) Db::value('SELECT COUNT(*) FROM Location') > 0 && !Db::value('SELECT 1 FROM Location WHERE isDefault = 1')) {
                $first = Db::value('SELECT id FROM Location ORDER BY sortOrder ASC LIMIT 1');
                if ($first) Db::exec('UPDATE Location SET isDefault = 1 WHERE id = ?', [$first]);
            }
        });
        Http::ok(['ok' => true]);
    }
}
