<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\{Db, Http, HttpError, Json, Loyalty, Orders, Push, RateLimit, Settings, UserAuth};

/** Customer accounts (/mano) — ports of api/auth/{login,register,logout} and api/me/*. */
final class CustomerApi
{
    private const TOO_MANY = 'Per daug nesėkmingų bandymų. Bandykite po 15 min.';

    /** Cloudflare Turnstile — fail-closed when enabled with real keys. */
    private static function turnstile(string $token): bool
    {
        $s = Settings::all()['store'];
        $real = $s['turnstileSiteKey'] !== '' && $s['turnstileSecretKey'] !== '' && !Settings::isPlaceholder($s['turnstileSiteKey']) && !Settings::isPlaceholder($s['turnstileSecretKey']);
        if (!($s['turnstileEnabled'] && $real)) return true;
        if ($token === '' || !function_exists('curl_init')) return false;
        $ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 5,
            CURLOPT_POSTFIELDS => http_build_query(['secret' => $s['turnstileSecretKey'], 'response' => $token, 'remoteip' => Http::clientIp()])]);
        $res = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if (!is_string($res) || $code !== 200) return false;
        return (bool) (Json::obj(Json::decode($res))['success'] ?? false);
    }

    private static function str(array $b, string $k): string
    {
        return is_scalar($b[$k] ?? null) ? (string) $b[$k] : '';
    }

    public static function login(): void
    {
        $b = Http::json(true);
        $email = mb_strtolower(trim(self::str($b, 'email')));
        $password = self::str($b, 'password');
        if (!self::turnstile(self::str($b, 'turnstileToken'))) throw new HttpError(403, 'Patvirtinkite, kad esate žmogus (Cloudflare patikra).');
        $ip = Http::clientIp();
        $keys = ['cust-login|global' => 300, 'cust-login|ip|' . $ip => 10, 'cust-login|em|' . $email => 5];
        foreach ($keys as $k => $max) if (RateLimit::blocked($k, $max)) throw new HttpError(429, self::TOO_MANY);
        $fail = function () use ($keys): never {
            foreach (array_keys($keys) as $k) RateLimit::fail($k, 900000);
            throw new HttpError(401, 'Neteisingas el. paštas arba slaptažodis.');
        };
        $user = Db::one('SELECT * FROM "User" WHERE email = ?', [$email]);
        if (!$user) {
            UserAuth::verifyPassword($password, '0123456789abcdef0123456789abcdef:' . str_repeat('0', 128)); // timing equaliser
            $fail();
        }
        if (empty($user['passwordHash'])) throw new HttpError(409, 'Ši paskyra sukurta per socialinį tinklą — prisijunkite mygtuku žemiau (Google / Facebook / Telegram).');
        if (!UserAuth::verifyPassword($password, (string) $user['passwordHash'])) $fail();
        RateLimit::clear('cust-login|ip|' . $ip);
        RateLimit::clear('cust-login|em|' . $email);
        UserAuth::login($user['id']);
        Http::ok(['ok' => true, 'user' => ['id' => $user['id'], 'email' => $user['email'], 'name' => $user['name'], 'phone' => $user['phone']]]);
    }

    public static function register(): void
    {
        if (RateLimit::hit('register|' . Http::clientIp(), 5, 3600000) > 0) throw new HttpError(429, 'Per daug registracijų. Bandykite vėliau.');
        $b = Http::json(true);
        $email = mb_substr(mb_strtolower(trim(self::str($b, 'email'))), 0, 120);
        $password = self::str($b, 'password');
        $name = mb_substr(trim(self::str($b, 'name')), 0, 80);
        $phone = mb_substr(trim(self::str($b, 'phone')), 0, 30);
        if (!self::turnstile(self::str($b, 'turnstileToken'))) throw new HttpError(403, 'Patvirtinkite, kad esate žmogus (Cloudflare patikra).');
        if (!preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/u', $email)) throw new HttpError(400, 'Įveskite tikrą el. pašto adresą.');
        if (mb_strlen($password) < 8) throw new HttpError(400, 'Slaptažodis per trumpas — bent 8 simboliai.');
        if (mb_strlen($password) > 200) throw new HttpError(400, 'Slaptažodis per ilgas.');
        if (Db::value('SELECT 1 FROM "User" WHERE email = ?', [$email])) throw new HttpError(409, 'Šis el. paštas jau registruotas — prisijunkite.');
        $now = Db::now();
        $id = Db::cuid();
        Db::insert('User', ['id' => $id, 'email' => $email, 'name' => $name, 'phone' => $phone, 'passwordHash' => UserAuth::hash($password), 'image' => '', 'createdAt' => $now, 'updatedAt' => $now]);
        UserAuth::login($id);
        $out = ['ok' => true, 'user' => ['id' => $id, 'email' => $email, 'name' => $name, 'phone' => $phone]];
        Http::ok($out);
    }

    public static function logout(): void
    {
        UserAuth::logout();
        Http::ok(['ok' => true]);
    }

    private static function user(): array
    {
        return UserAuth::current() ?? throw new HttpError(401, 'unauthorized');
    }

    public static function orders(): void
    {
        $u = self::user();
        $rows = Db::all('SELECT o.*, l.name AS _loc FROM "Order" o LEFT JOIN Location l ON l.id = o.locationId WHERE o.userId = ? ORDER BY o.createdAt DESC LIMIT 50', [$u['id']]);
        Http::ok(['orders' => array_map(fn($o) => [
            'number' => $o['number'], 'trackToken' => $o['trackToken'], 'type' => $o['type'], 'status' => $o['status'], 'statusLabel' => Orders::statusLt($o['status']),
            'paymentStatus' => $o['paymentStatus'], 'paymentMethod' => $o['paymentMethod'], 'total' => $o['total'] + 0, 'taxAmount' => $o['taxAmount'] + 0,
            'locationName' => $o['_loc'] ?? '', 'items' => Orders::items($o['itemsJson']), 'pickupTime' => $o['pickupTime'], 'resDate' => $o['resDate'],
            'resTime' => $o['resTime'], 'guests' => (int) $o['guests'], 'createdAt' => Db::iso($o['createdAt']),
        ], $rows)]);
    }

    public static function loyalty(): void
    {
        $u = self::user();
        Http::ok(Loyalty::memberView($u['id']));
    }

    /** Join the loyalty program. The member agrees to the terms and confirms they are 18 or older; both answers are recorded. An optional friend's code never stops the joining. */
    public static function enrol(): void
    {
        $u = self::user();
        $b = Http::json(true);
        $r = Loyalty::enrolMember($u['id'], ['consent' => ($b['consent'] ?? false) === true, 'adultConfirmed' => ($b['adult'] ?? false) === true, 'referralCode' => is_string($b['referralCode'] ?? null) ? $b['referralCode'] : null]);
        Http::ok(['ok' => true, 'referral' => $r['referral']]);
    }

    /** "Erase me": unredeemed points are forfeited, accounts are closed and unlinked, consents are withdrawn. Orders keep their own retention. */
    public static function erase(): void
    {
        $u = self::user();
        $b = Http::json(true);
        if (($b['confirm'] ?? false) !== true) throw new HttpError(400, 'Patvirtinkite ištrynimą.');
        $cid = Loyalty::contactForUser($u['id'])['id']; // looked up first: erasure unlinks the person
        $r = Loyalty::eraseMember($u['id'], 'member:' . $u['id']);
        \Alma\Engagement\Operations::log('erase', $cid, 'member:' . $u['id']);
        Http::ok(['ok' => true, 'forfeited' => $r['forfeited']]);
    }

    /** The member's own newsletter switch. Every change is a new consent record; a newer "yes" lifts an earlier unsubscribe. */
    public static function newsletterGet(): void
    {
        $u = self::user();
        $c = Loyalty::contactForUser($u['id']);
        Http::ok(['subscribed' => \Alma\Engagement\Runtime::contacts()->canContact($c['id'], 'marketing_email'), 'email' => $c['emailNorm']]);
    }

    public static function newsletterPost(): void
    {
        $u = self::user();
        $b = Http::json(true);
        if (!is_bool($b['subscribe'] ?? null)) throw new HttpError(400, 'subscribe must be true or false');
        $contacts = \Alma\Engagement\Runtime::contacts();
        $c = Loyalty::contactForUser($u['id']);
        if ($b['subscribe'] && !$c['emailNorm']) throw new HttpError(400, 'Paskyroje nėra el. pašto adreso.');
        if ($contacts->canContact($c['id'], 'marketing_email') !== $b['subscribe']) {
            $contacts->recordConsent($c['id'], 'marketing_email', $b['subscribe'] ? 'granted' : 'withdrawn', ['version' => 'member-page-v1', 'source' => 'member-page', 'at' => \Alma\Engagement\Units::now()]);
        }
        Http::ok(['ok' => true, 'subscribed' => $contacts->canContact($c['id'], 'marketing_email')]);
    }

    public static function redeem(): void
    {
        $u = self::user();
        $b = Http::json(true);
        $rewardId = self::str($b, 'rewardId');
        $stampCard = ($b['stampCard'] ?? false) === true;
        if ($rewardId === '' && !$stampCard) throw new HttpError(400, 'Pasirinkite prizą.');
        // A repeated tap with the same key returns the same voucher instead of spending twice.
        $key = is_string($b['key'] ?? null) && preg_match('/^[A-Za-z0-9:_-]{8,80}$/', $b['key']) ? 'web:' . $u['id'] . ':' . $b['key'] : null;
        $r = $stampCard ? Loyalty::redeemStampCard($u['id'], $key) : Loyalty::redeem($u['id'], $rewardId, $key);
        if (empty($r['pendingApproval'])) Http::defer(fn() => Push::toUser($u['id'], ['title' => 'Prizas iškeistas ✓', 'body' => $r['code'] . ' — parodykite šį kodą atsiėmimo metu.', 'tag' => 'alma-reward', 'url' => '/mano']));
        Http::ok(['ok' => true, 'redemption' => $r]);
    }

    public static function pushGet(): void
    {
        $u = self::user();
        $endpoint = Http::query('endpoint') ?? '';
        $sub = $endpoint !== '' ? Db::value("SELECT 1 FROM PushSubscription WHERE endpoint = ? AND userId = ? AND audience = 'customer'", [$endpoint, $u['id']]) : null;
        Http::ok(['publicKey' => Push::vapid()['publicKey'], 'subscribed' => (bool) $sub]);
    }

    public static function pushPost(): void
    {
        $u = self::user();
        $b = Http::json(true);
        $sub = Json::obj($b['subscription'] ?? null);
        $keys = Json::obj($sub['keys'] ?? null);
        $endpoint = is_string($sub['endpoint'] ?? null) ? $sub['endpoint'] : '';
        $p256dh = is_string($keys['p256dh'] ?? null) ? $keys['p256dh'] : '';
        $auth = is_string($keys['auth'] ?? null) ? $keys['auth'] : '';
        if (!str_starts_with($endpoint, 'https://') || $p256dh === '' || $auth === '' || strlen($endpoint) > 2000) throw new HttpError(400, 'invalid-subscription');
        OrdersApi::upsertSub($endpoint, $p256dh, $auth, mb_substr($u['name'] ?: $u['email'], 0, 60), 'customer', $u['id']);
        Http::ok(['ok' => true]);
    }

    public static function pushDelete(): void
    {
        $u = self::user();
        $b = Http::json(true);
        $endpoint = self::str($b, 'endpoint');
        if ($endpoint === '') throw new HttpError(400, 'missing-endpoint');
        Db::exec("DELETE FROM PushSubscription WHERE endpoint = ? AND userId = ? AND audience = 'customer'", [$endpoint, $u['id']]);
        Http::ok(['ok' => true]);
    }
}
