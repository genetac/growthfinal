<?php
declare(strict_types=1);

namespace Alma;

/** Port of src/lib/settings.ts — same Setting rows, same Settings singleton, same encryption. */
final class Settings
{
    private const STORE_SECRETS = ['stripeSecretKey', 'stripeWebhookSecret', 'paypalSecret', 'googleClientSecret', 'facebookClientSecret', 'telegramBotToken', 'turnstileSecretKey'];
    private const STORE_DEFAULTS = [
        'restaurantName' => 'Alma Chaab', 'isOpen' => true,
        'stripePublicKey' => '', 'stripeSecretKey' => '', 'stripeWebhookSecret' => '',
        'paypalClientId' => '', 'paypalSecret' => '', 'paypalSandbox' => true,
        'googleEnabled' => false, 'googleClientId' => '', 'googleClientSecret' => '',
        'facebookEnabled' => false, 'facebookClientId' => '', 'facebookClientSecret' => '',
        'telegramEnabled' => false, 'telegramBotToken' => '', 'telegramBotUsername' => '',
        'turnstileEnabled' => false, 'turnstileSiteKey' => '', 'turnstileSecretKey' => '',
        'currency' => 'EUR', 'taxRate' => 0, 'deliveryFee' => 0,
    ];
    private const BOOL_FIELDS = ['isOpen', 'paypalSandbox', 'googleEnabled', 'facebookEnabled', 'telegramEnabled', 'turnstileEnabled'];

    private static ?array $cache = null;

    public static function defaults(): array
    {
        return Config::shared('settingsDefaults');
    }

    public static function get(string $key): mixed
    {
        $v = Db::value('SELECT value FROM Setting WHERE key = ?', [$key]);
        return $v === null ? null : Json::decode((string) $v);
    }

    /** Full settings (secrets decrypted) — request-cached; call reset() after writes. */
    public static function all(): array
    {
        if (self::$cache !== null) return self::$cache;
        $map = [];
        foreach (Db::all("SELECT key, value FROM Setting WHERE key NOT LIKE 'cms%' AND key NOT LIKE 'staff:%' AND key NOT LIKE 'outbox%' AND key NOT LIKE 'inventory:%' AND key NOT LIKE 'checkout:%'") as $r) {
            $map[$r['key']] = Json::decode((string) $r['value']);
        }
        $out = [];
        foreach (self::defaults() as $k => $def) {
            $out[$k] = Json::merge($def, $map[$k] ?? []);
        }
        $out['content'] = Content::resolveBusiness($map['content'] ?? []);
        $admin = Json::obj($map['admin'] ?? []) + ['passwordHash' => '', 'secret' => ''];
        $admin['secret'] = $admin['secret'] ? Vault::decrypt((string) $admin['secret']) : '';
        if (strlen($admin['secret']) < 32) $admin['secret'] = self::rotateAdminSecret();
        $out['admin'] = $admin;
        $email = Json::obj($out['email']);
        if (!empty($email['pass'])) $email['pass'] = Vault::decrypt((string) $email['pass']);
        $out['email'] = $email;
        $out['store'] = self::store();
        return self::$cache = $out;
    }

    public static function reset(): void
    {
        self::$cache = null;
    }

    /** SEC-001: missing/unreadable admin secret → a fresh random one (logs everyone out). */
    private static function rotateAdminSecret(): string
    {
        return Db::tx(function () {
            // Another request may have rotated it a moment ago — re-read inside the lock.
            $admin = Json::obj(self::get('admin') ?? []);
            $existing = !empty($admin['secret']) ? Vault::decrypt((string) $admin['secret']) : '';
            if (strlen($existing) >= 32) return $existing;
            $fresh = bin2hex(random_bytes(32));
            error_log('[settings] admin session secret was missing or unreadable — generated a new one (all sessions logged out).');
            self::set('admin', array_merge(['passwordHash' => ''], $admin, ['secret' => $fresh]));
            return $fresh;
        });
    }

    /** Persist a settings blob, encrypting known secret fields (email.pass, vapid.privateKey, admin.secret). */
    public static function set(string $key, mixed $value): void
    {
        if (is_array($value)) {
            if ($key === 'email' && array_key_exists('pass', $value)) $value['pass'] = Vault::encrypt((string) ($value['pass'] ?? ''));
            if ($key === 'vapid' && array_key_exists('privateKey', $value)) $value['privateKey'] = Vault::encrypt((string) ($value['privateKey'] ?? ''));
            if ($key === 'admin' && array_key_exists('secret', $value)) $value['secret'] = Vault::encrypt((string) ($value['secret'] ?? ''));
        }
        self::put($key, Json::encode($value));
    }

    /** Raw upsert of a Setting row (value already JSON). */
    public static function put(string $key, string $json): void
    {
        Db::exec('INSERT INTO Setting (key, value, updatedAt) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt', [$key, $json, Db::now()]);
        self::$cache = null;
    }

    // ---------- Store singleton (Settings table, id "global") ----------

    public static function store(): array
    {
        $row = Db::one("SELECT * FROM Settings WHERE id = 'global'");
        $out = [];
        foreach (self::STORE_DEFAULTS as $k => $def) {
            $v = $row[$k] ?? null;
            if (in_array($k, self::BOOL_FIELDS, true)) $out[$k] = $row ? Db::bool($v) : $def;
            elseif (in_array($k, ['taxRate', 'deliveryFee'], true)) $out[$k] = is_numeric($v) ? $v + 0 : $def;
            else $out[$k] = ($v !== null && $v !== '') ? (string) $v : $def;
        }
        foreach (self::STORE_SECRETS as $k) $out[$k] = Vault::decrypt($out[$k]);
        return $out;
    }

    public static function setStore(array $patch): array
    {
        $merged = array_merge(self::store(), array_intersect_key($patch, self::STORE_DEFAULTS));
        $atRest = $merged;
        foreach (self::STORE_SECRETS as $k) $atRest[$k] = Vault::encrypt((string) $atRest[$k]);
        foreach (self::BOOL_FIELDS as $k) $atRest[$k] = $atRest[$k] ? 1 : 0;
        $atRest['updatedAt'] = Db::now();
        if (Db::value("SELECT 1 FROM Settings WHERE id = 'global'")) Db::update('Settings', 'global', $atRest);
        else Db::insert('Settings', ['id' => 'global'] + $atRest);
        self::$cache = null;
        return $merged;
    }

    /** Public-safe projection (no admin/email/payment secrets) — same shape as publicSettings(). */
    public static function publicView(array $s): array
    {
        $store = $s['store'];
        $rating = Json::obj($s['rating']);
        return [
            'site' => $s['site'],
            'dietaryDisplay' => $s['dietaryDisplay'],
            'hours' => $s['hours'],
            'theme' => $s['theme'],
            'rating' => ['mode' => $rating['mode'] ?? 'manual', 'score' => $rating['score'] ?? 0, 'count' => $rating['count'] ?? 0, 'note' => $rating['note'] ?? ''],
            'pickup' => $s['pickup'],
            'orders' => ['prefix' => Json::obj($s['orders'])['prefix'] ?? 'AC'],
            'store' => [
                'restaurantName' => $store['restaurantName'], 'isOpen' => $store['isOpen'], 'currency' => $store['currency'],
                'taxRate' => $store['taxRate'], 'deliveryFee' => $store['deliveryFee'],
            ],
            'analyticsEnabled' => (Json::obj($s['analytics'])['enabled'] ?? false) === true,
            'content' => Content::publicContent($s['content']),
            'pageLinks' => Content::pageLinks(),
        ];
    }

    /** v1.4 §C: empty / placeholder / demo credentials count as OFF everywhere. */
    public static function isPlaceholder(?string $v): bool
    {
        $s = trim((string) $v);
        if ($s === '') return true;
        if (preg_match('/^0+$/', $s)) return true;
        if (preg_match('/placeholder/i', $s)) return true;
        if (preg_match('/^[123]x0000/', $s)) return true;
        if (preg_match('/^(changeme|xxx|test|demo|dummy|\*+)$/i', $s)) return true;
        return false;
    }
}
