<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\{Cms, Config, Customers, Db, Http, HttpError, Json, Mail, Menu, Orders, Push, RateLimit, Settings, UserAuth};

/** Guest-facing endpoints — ports of src/app/api/{site,orders,track,files,…}/route.ts. */
final class PublicApi
{
    public static function hello(): void
    {
        Http::ok(['message' => 'Hello, world!']);
    }

    /** Uptime check: one boolean, no details (details: `php cron.php check`). */
    public static function health(): void
    {
        Http::ok(['ok' => \Alma\Health::ok(), 'version' => ALMA_VERSION]);
    }

    public static function site(): void
    {
        $s = Settings::all();
        Http::ok(['settings' => Settings::publicView($s), 'categories' => Menu::publicCategories($s['dietaryDisplay'])]);
    }

    /**
     * Instant content on shared hosting: published pages and articles are read
     * live, so a page published in /admin is on the site at once — before (or
     * without) the static rebuild. Drafts never leave the server here.
     */
    public static function page(): void
    {
        $slug = (string) (Http::query('slug') ?? '');
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) throw new HttpError(404, 'Puslapis nerastas.');
        $page = null;
        foreach (Cms::pageRecords() as $p) {
            $pub = Json::obj($p['published'] ?? null);
            if (($pub['slug'] ?? '') === $slug && ($pub['visible'] ?? true) !== false) {
                $page = $pub;
                break;
            }
        }
        if ($page === null) throw new HttpError(404, 'Puslapis nerastas.');
        $out = ['page' => $page, 'settings' => Settings::publicView(Settings::all())];
        if (Http::query('articles') === '1') $out['articles'] = self::articleCards();
        header('Cache-Control: no-store');
        Http::ok($out);
    }

    public static function article(): void
    {
        $slug = (string) (Http::query('slug') ?? '');
        if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) throw new HttpError(404, 'Straipsnis nerastas.');
        $a = Db::one('SELECT * FROM Article WHERE slug = ? AND published = 1', [$slug]);
        if (!$a) throw new HttpError(404, 'Straipsnis nerastas.');
        $body = Json::decode((string) ($a['bodyJson'] ?: '[]'));
        $s = Settings::all();
        $articles = Json::obj(Json::obj($s['content'])['articles'] ?? null);
        $name = trim((string) ($articles['authorName'] ?? 'Irina Eid'));
        $related = Db::all('SELECT slug, title, excerpt FROM Article WHERE published = 1 AND id <> ? ORDER BY publishedAt DESC LIMIT 3', [$a['id']]);
        header('Cache-Control: no-store');
        Http::ok([
            'article' => [
                'slug' => $a['slug'], 'title' => $a['title'], 'excerpt' => $a['excerpt'], 'coverImage' => $a['coverImage'],
                'body' => is_array($body) ? $body : [], 'publishedAt' => Db::iso($a['publishedAt']),
            ],
            'author' => $name !== '' ? ['name' => $name, 'role' => trim((string) ($articles['authorRole'] ?? '„AlmaChaab“ vadovė'))] : null,
            'related' => $related,
            'settings' => Settings::publicView($s),
        ]);
    }

    /** Cards for the articles hub on /apie-mus. */
    private static function articleCards(): array
    {
        return array_map(fn($r) => ['slug' => $r['slug'], 'title' => $r['title'], 'excerpt' => $r['excerpt'], 'coverImage' => $r['coverImage'], 'publishedAt' => Db::iso($r['publishedAt'])],
            Db::all('SELECT slug, title, excerpt, coverImage, publishedAt FROM Article WHERE published = 1 ORDER BY publishedAt DESC'));
    }

    /**
     * Live streams (Server-Sent Events) would hold a PHP worker per open tab
     * on shared hosting. 204 tells EventSource to stop for good; the kitchen
     * screen and the tracking card then poll (every 9 s / 15 s).
     */
    public static function noStream(): void
    {
        http_response_code(204);
        header('Cache-Control: no-store');
        exit;
    }

    public static function createOrder(): void
    {
        $ip = Http::clientIp();
        $retry = RateLimit::hit('orders|' . $ip, 10, 600000);
        if ($retry > 0) throw new HttpError(429, 'Per daug užsakymų iš vieno įrenginio. Pabandykite po ' . (int) ceil($retry / 60) . ' min. arba paskambinkite mums.');

        $p = Http::json();
        if (trim((string) (is_string($p['company'] ?? null) ? $p['company'] : '')) !== '') throw new HttpError(400, 'Netinkama užklausos forma.');

        $type = ($p['type'] ?? '') === 'reservation' ? 'reservation' : 'pickup';
        $str = fn($k, $max) => mb_substr(trim(is_scalar($p[$k] ?? null) ? (string) $p[$k] : ''), 0, $max);
        $name = $str('customerName', 80);
        $phone = $str('phone', 30);
        $email = $str('email', 120);
        if (mb_strlen($name) < 2) throw new HttpError(400, 'Įveskite vardą.');
        if (strlen(preg_replace('/\D/', '', $phone)) < 8) throw new HttpError(400, 'Įveskite tikrą telefono numerį.');
        if ($email !== '' && !preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/u', $email)) throw new HttpError(400, 'Netinkamas el. pašto adresas.');

        $s = Settings::all();
        if (!$s['store']['isOpen']) throw new HttpError(503, 'Šiuo metu nepriimame užsakymų — paskambinkite mums telefonu.');

        $items = is_array($p['items'] ?? null) && array_is_list($p['items']) ? array_slice($p['items'], 0, 100) : [];
        $cart = Orders::priceCart($items);
        if ($cart['soldOut']) throw new HttpError(409, 'Šie patiekalai jau išparduoti: ' . implode(', ', $cart['soldOut']) . '. Pašalinkite juos iš krepšelio.');
        $pricing = Orders::pricing();
        $totals = Orders::totals($cart['total'], $pricing['taxRate'], $pricing['deliveryFee']);

        $pickupTime = $resDate = $resTime = $experiences = '';
        $guests = 0;
        if ($type === 'pickup') {
            $pickupTime = $str('pickupTime', 20);
            if (!preg_match('/^\d{2}:\d{2}$/', $pickupTime)) throw new HttpError(400, 'Pasirinkite atsiėmimo laiką.');
        } else {
            $resDate = $str('resDate', 20);
            $resTime = $str('resTime', 20);
            $guests = max(1, min(80, (int) floor(is_numeric($p['guests'] ?? null) ? (float) $p['guests'] : 0)));
            $experiences = $str('experiences', 300);
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $resDate)) throw new HttpError(400, 'Pasirinkite rezervacijos datą.');
            if (!preg_match('/^\d{2}:\d{2}$/', $resTime)) throw new HttpError(400, 'Pasirinkite rezervacijos laiką.');
        }
        $note = mb_substr(is_scalar($p['note'] ?? null) ? (string) $p['note'] : '', 0, 1000);
        $user = UserAuth::current();
        // Offers by e-mail only with an address and an explicit tick.
        $consent = ($p['marketingConsent'] ?? false) === true && $email !== '' ? 1 : 0;
        Customers::ensureSchema();

        $operationKey = (string) ($p['operationKey'] ?? ($_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? ''));
        if ($operationKey !== '' && !preg_match('/^[A-Za-z0-9_-]{16,120}$/', $operationKey)) throw new HttpError(400, 'Invalid checkout operation key.');
        $requestHash = hash('sha256', Json::encode([$type,$name,$phone,$email,$cart,$totals,$pickupTime,$resDate,$resTime,$guests,$experiences,$note,$consent,$user['id'] ?? null]));
        $order = Db::tx(function () use ($type, $name, $phone, $email, $cart, $totals, $pickupTime, $resDate, $resTime, $guests, $experiences, $note, $user, $pricing, $consent, $operationKey, $requestHash) {
            $key = 'checkout:'.$operationKey;
            if ($operationKey !== '' && ($prior = Settings::get($key))) {
                if ($prior['hash'] !== $requestHash) throw new HttpError(409, 'Checkout key was reused.');
                return Db::one('SELECT * FROM "Order" WHERE id=?', [$prior['orderId']]);
            }
            $reserved = Orders::reserveStock($cart['clean']);
            $now = Db::now();
            $row = [
                'id' => Db::cuid(), 'number' => Orders::nextNumber(), 'trackToken' => Orders::newTrackToken(), 'type' => $type, 'status' => 'new',
                'customerName' => $name, 'phone' => $phone, 'email' => $email, 'itemsJson' => Json::encode($cart['clean']),
                'total' => $totals['total'], 'taxAmount' => $totals['tax'], 'pickupTime' => $pickupTime, 'resDate' => $resDate, 'resTime' => $resTime,
                'guests' => $guests, 'experiences' => $experiences, 'note' => $note,
                'historyJson' => Json::encode([['status' => 'new', 'at' => Db::iso($now)]]),
                'isRead' => 0, 'marketingConsent' => $consent, 'paymentStatus' => 'unpaid', 'paymentMethod' => '', 'paymentRef' => '',
                'userId' => $user['id'] ?? null, 'locationId' => $pricing['locationId'], 'createdAt' => $now, 'updatedAt' => $now,
            ];
            Db::insert('Order', $row);
            Settings::put('inventory:'.$row['id'], Json::encode(['state'=>'reserved','items'=>$reserved]));
            if ($operationKey !== '') Settings::put($key, Json::encode(['hash'=>$requestHash,'orderId'=>$row['id']]));
            \Alma\Outbox::enqueue('created', $row['id']);
            \Alma\Outbox::enqueue('outcome-created', $row['id']);
            return $row;
        });

        Http::defer(fn()=>\Alma\Outbox::drain(5));

        Http::ok([
            'ok' => true, 'number' => $order['number'], 'trackToken' => $order['trackToken'], 'status' => Orders::statusLt('new'),
            'total' => $order['total'], 'tax' => $totals['tax'], 'subtotal' => $totals['subtotal'], 'type' => $type,
        ]);
    }

    public static function track(string $number): void
    {
        $clean = ltrim(strtoupper(trim($number)), '#');
        if ($clean === '' || strlen($clean) > 40) throw new HttpError(404, 'Tokio užsakymo nerasta.');
        $cols = 'id, userId, number, trackToken, phone, type, status, total, paymentStatus, paymentMethod, pickupTime, resDate, resTime, guests, itemsJson, createdAt, updatedAt, prepMinutes, prepSetAt, historyJson';
        if (preg_match('/^[A-Z]+-/', $clean)) {
            $bare = preg_replace('/^[A-Z]+-?/', '', $clean);
            $order = Db::one("SELECT {$cols} FROM \"Order\" WHERE number = ? OR (? <> '' AND number = ?) LIMIT 1", [$clean, $bare, $bare]);
        } else {
            $order = Db::one("SELECT {$cols} FROM \"Order\" WHERE number = ? OR substr(number, -length(?)) = ? LIMIT 1", [$clean, $clean, $clean]);
        }
        if (!$order) throw new HttpError(404, 'Tokio užsakymo nerasta.');
        Orders::requireAccess($order, Http::query('t'), Http::query('p4'));

        $readyAt = null;
        $left = null;
        if (!empty($order['prepMinutes']) && $order['prepSetAt'] !== null) {
            $ready = Db::ms($order['prepSetAt']) + (int) $order['prepMinutes'] * 60000;
            $readyAt = Db::iso($ready);
            $left = max(0, (int) ceil(($ready - Db::now()) / 60000));
        }
        $history = array_map(fn($h) => ['status' => $h['status'] ?? '', 'label' => Orders::statusLt((string) ($h['status'] ?? '')), 'at' => $h['at'] ?? null], Orders::items($order['historyJson']));
        Http::ok([
            'number' => $order['number'], 'type' => $order['type'], 'status' => $order['status'], 'statusLabel' => Orders::statusLt($order['status']),
            'total' => $order['total'] + 0, 'paymentStatus' => $order['paymentStatus'], 'paymentMethod' => $order['paymentMethod'],
            'pickupTime' => $order['pickupTime'], 'resDate' => $order['resDate'], 'resTime' => $order['resTime'], 'guests' => (int) $order['guests'],
            'items' => Orders::items($order['itemsJson']), 'createdAt' => Db::iso($order['createdAt']), 'updatedAt' => Db::iso($order['updatedAt']),
            'readyAt' => $readyAt, 'prepMinutesLeft' => $left, 'history' => $history,
        ]);
    }

    private const MIME = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'webp' => 'image/webp', 'gif' => 'image/gif', 'svg' => 'image/svg+xml', 'avif' => 'image/avif'];

    public static function file(string $name): void
    {
        if (!preg_match('/^[A-Za-z0-9._-]+$/', $name) || str_starts_with($name, '.')) {
            http_response_code(400);
            exit('Bad request');
        }
        $full = rtrim((string) Config::get('upload_dir'), '/') . '/' . $name;
        if (!is_file($full)) {
            http_response_code(404);
            exit('Not found');
        }
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        header('Content-Type: ' . (self::MIME[$ext] ?? 'application/octet-stream'));
        header('Cache-Control: public, max-age=31536000, immutable');
        header('X-Content-Type-Options: nosniff');
        if ($ext === 'svg') header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox");
        header('Content-Length: ' . filesize($full));
        readfile($full);
        exit;
    }

    private const UPSELL = ['gerimai', 'desertai', 'padazai', 'uzkandziai'];

    public static function recommendations(): void
    {
        $split = fn(?string $v, int $n) => array_slice(array_values(array_filter(array_map('trim', explode(',', (string) $v)), fn($x) => $x !== '')), 0, $n);
        $ids = $split(Http::query('ids'), 30);
        if (!$ids) Http::ok(['recommendations' => []]);
        $cats = $split(Http::query('cats'), 6);
        $limit = max(1, min(6, (int) floor(is_numeric(Http::query('limit')) ? (float) Http::query('limit') : 3) ?: 3));
        try {
            $sql = 'SELECT * FROM MenuItem WHERE active = 1 AND inStock = 1 AND (stockCount IS NULL OR stockCount > 0)';
            $params = [];
            if ($cats) {
                $sql .= ' AND categoryId IN (' . implode(',', array_fill(0, count($cats), '?')) . ')';
                $params = $cats;
            }
            $pool = Db::all($sql, $params);
            $cart = array_flip($ids);
            $cands = array_values(array_filter($pool, fn($i) => !isset($cart[$i['id']])));
            if (!$cands) Http::ok(['recommendations' => []]);
            $scores = [];
            $reasons = [];
            $bump = function (string $id, int $pts, string $reason) use (&$scores, &$reasons) {
                $scores[$id] = ($scores[$id] ?? 0) + $pts;
                $reasons[$id] ??= $reason;
            };
            $mined = 0;
            foreach (Db::all("SELECT itemsJson FROM \"Order\" WHERE itemsJson <> '[]' AND status <> 'cancelled' ORDER BY createdAt DESC LIMIT 300") as $o) {
                $itemIds = array_values(array_filter(array_map(fn($i) => (string) ($i['id'] ?? ''), Orders::items($o['itemsJson']))));
                if (!array_filter($itemIds, fn($id) => isset($cart[$id]))) continue;
                $mined++;
                foreach ($itemIds as $id) if (!isset($cart[$id])) $bump($id, 10, 'Dažniausiai kartu perkama');
            }
            $catOf = array_column($pool, 'categoryId', 'id');
            $cartCats = [];
            foreach ($ids as $id) if (isset($catOf[$id])) $cartCats[$catOf[$id]] = true;
            foreach ($cands as $c) {
                if (isset($scores[$c['id']])) continue;
                if (in_array($c['categoryId'], self::UPSELL, true)) $bump($c['id'], 4, 'Puikus priedas prie jūsų pasirinkimo');
                elseif (isset($cartCats[$c['categoryId']])) $bump($c['id'], 2, 'Panašaus skonio pasirinkimų');
            }
            if ($mined === 0) foreach ($cands as $c) if (in_array($c['categoryId'], self::UPSELL, true)) $bump($c['id'], 3, 'Mėgstamiausi priedai');
            $ranked = array_values(array_filter($cands, fn($c) => ($scores[$c['id']] ?? 0) > 0));
            usort($ranked, fn($a, $b) => ($scores[$b['id']] <=> $scores[$a['id']]) ?: ((int) $a['sortOrder'] <=> (int) $b['sortOrder']));
            $out = array_map(fn($c) => [
                'id' => $c['id'], 'name' => $c['name'], 'price' => $c['price'] + 0, 'image' => $c['image'], 'description' => $c['description'],
                'reason' => $reasons[$c['id']] ?? 'Rekomenduojame', 'score' => $scores[$c['id']],
            ], array_slice($ranked, 0, $limit));
            Http::ok(['recommendations' => $out]);
        } catch (HttpError $e) {
            throw $e;
        } catch (\Throwable) {
            Http::ok(['recommendations' => []]);
        }
    }

    /** Online payments are not offered in the shared-hosting build (pay at the restaurant). */
    public static function paymentsConfig(): void
    {
        $s = Settings::all();
        $p = Orders::pricing();
        Http::ok([
            'restaurantName' => $s['store']['restaurantName'], 'isOpen' => $s['store']['isOpen'],
            'pickupEnabled' => (bool) (Json::obj($s['pickup'])['enabled'] ?? true), 'currency' => $s['store']['currency'],
            'taxRate' => $p['taxRate'], 'deliveryFee' => $p['deliveryFee'],
            'stripeEnabled' => false, 'paypalEnabled' => false, 'paypalClientId' => null, 'paypalSandbox' => $s['store']['paypalSandbox'],
        ]);
    }

    /** Social sign-in (Google/Facebook/Telegram) needs the Node.js server — always off here. */
    public static function socialConfig(): void
    {
        $store = Settings::all()['store'];
        $real = $store['turnstileSiteKey'] !== '' && $store['turnstileSecretKey'] !== '' && !Settings::isPlaceholder($store['turnstileSiteKey']) && !Settings::isPlaceholder($store['turnstileSecretKey']);
        Http::ok([
            'social' => ['google' => false, 'facebook' => false, 'telegram' => false, 'telegramBot' => Settings::isPlaceholder($store['telegramBotUsername']) ? '' : $store['telegramBotUsername']],
            'turnstile' => ['enabled' => $store['turnstileEnabled'] && $real, 'siteKey' => $real ? $store['turnstileSiteKey'] : ''],
        ]);
    }

    public static function me(): void
    {
        $user = UserAuth::current();
        if (!$user) Http::ok(['user' => null]);
        $accounts = array_column(Db::all('SELECT provider FROM Account WHERE userId = ?', [$user['id']]), 'provider');
        $hash = Db::value('SELECT passwordHash FROM "User" WHERE id = ?', [$user['id']]);
        Http::ok(['user' => $user + ['hasPassword' => (bool) $hash, 'accounts' => $accounts]]);
    }
}
