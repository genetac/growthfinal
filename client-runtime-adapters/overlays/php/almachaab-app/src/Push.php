<?php
declare(strict_types=1);

namespace Alma;

/**
 * Web Push without Composer: VAPID (RFC 8292, ES256 JWT) + aes128gcm payload
 * encryption (RFC 8291) using PHP's openssl. Keys are the same base64url
 * format as the npm "web-push" package, stored in Setting "vapid" with the
 * private key encrypted (SEC-008) — subscriptions made under the Node build
 * keep working.
 */
final class Push
{
    private const SPKI_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d030107034200';

    public static function b64u(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    public static function unb64u(string $s): string
    {
        return (string) base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4));
    }

    /** @return array{publicKey:string, privateKey:string} base64url */
    public static function vapid(): array
    {
        $keys = Json::obj(Settings::get('vapid'));
        if (!empty($keys['privateKey'])) $keys['privateKey'] = Vault::decrypt((string) $keys['privateKey']);
        if (empty($keys['publicKey']) || empty($keys['privateKey'])) {
            $k = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
            $d = openssl_pkey_get_details($k)['ec'];
            $keys = [
                'publicKey' => self::b64u("\x04" . str_pad($d['x'], 32, "\0", STR_PAD_LEFT) . str_pad($d['y'], 32, "\0", STR_PAD_LEFT)),
                'privateKey' => self::b64u(str_pad($d['d'], 32, "\0", STR_PAD_LEFT)),
            ];
            Settings::set('vapid', $keys);
        }
        return ['publicKey' => (string) $keys['publicKey'], 'privateKey' => (string) $keys['privateKey']];
    }

    private static function pem(string $label, string $der): string
    {
        return "-----BEGIN {$label}-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END {$label}-----\n";
    }

    private static function privateKeyPem(string $d, string $pub): string
    {
        $der = hex2bin('30770201010420') . $d . hex2bin('a00a06082a8648ce3d030107a144034200') . $pub;
        return self::pem('EC PRIVATE KEY', $der);
    }

    private static function publicKeyPem(string $pub): string
    {
        return self::pem('PUBLIC KEY', hex2bin(self::SPKI_PREFIX) . $pub);
    }

    /** DER ECDSA signature → raw 64-byte r||s (JOSE). */
    private static function derToRaw(string $der): string
    {
        $pos = 2;
        if (ord($der[1]) & 0x80) $pos += ord($der[1]) & 0x7f;
        $out = '';
        for ($i = 0; $i < 2; $i++) {
            $len = ord($der[$pos + 1]);
            $int = substr($der, $pos + 2, $len);
            $out .= str_pad(ltrim($int, "\0"), 32, "\0", STR_PAD_LEFT);
            $pos += 2 + $len;
        }
        return $out;
    }

    private static function jwt(string $endpoint, array $keys): string
    {
        $u = parse_url($endpoint);
        $aud = $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
        $head = self::b64u(Json::encode(['typ' => 'JWT', 'alg' => 'ES256']));
        $claims = self::b64u(Json::encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => 'mailto:info@almachaab.lt']));
        $pem = self::privateKeyPem(self::unb64u($keys['privateKey']), self::unb64u($keys['publicKey']));
        openssl_sign("{$head}.{$claims}", $sig, $pem, OPENSSL_ALGO_SHA256);
        return "{$head}.{$claims}." . self::b64u(self::derToRaw($sig));
    }

    /** RFC 8291 aes128gcm body for one subscription. */
    public static function encrypt(string $payload, string $p256dh, string $authSecret): string
    {
        $uaPublic = self::unb64u($p256dh);
        $auth = self::unb64u($authSecret);
        if (strlen($uaPublic) !== 65 || strlen($auth) < 16) throw new \RuntimeException('bad subscription keys');
        $local = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
        $ld = openssl_pkey_get_details($local)['ec'];
        $asPublic = "\x04" . str_pad($ld['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ld['y'], 32, "\0", STR_PAD_LEFT);
        $shared = openssl_pkey_derive(openssl_pkey_get_public(self::publicKeyPem($uaPublic)), $local, 32);
        if ($shared === false) throw new \RuntimeException('ecdh failed');
        $salt = random_bytes(16);
        $ikm = hash_hkdf('sha256', $shared, 32, "WebPush: info\0" . $uaPublic . $asPublic, $auth);
        $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
        $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
        $tag = '';
        $ct = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag, '', 16);
        return $salt . pack('N', 4096) . chr(65) . $asPublic . $ct . $tag;
    }

    /** @return array{sent:int, removed:int} */
    private static function sendTo(array $subs, array $payload, int $ttl): array
    {
        if (!$subs || !function_exists('curl_multi_init')) return ['sent' => 0, 'removed' => 0];
        $keys = self::vapid();
        $body = Json::encode($payload);
        $mh = curl_multi_init();
        $handles = [];
        foreach ($subs as $s) {
            if (!preg_match('#^https://#', (string) $s['endpoint'])) continue;
            try {
                $enc = self::encrypt($body, (string) $s['p256dh'], (string) $s['auth']);
            } catch (\Throwable) {
                continue;
            }
            $ch = curl_init((string) $s['endpoint']);
            curl_setopt_array($ch, [
                CURLOPT_POST => true, CURLOPT_POSTFIELDS => $enc, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
                CURLOPT_HTTPHEADER => [
                    'Authorization: vapid t=' . self::jwt((string) $s['endpoint'], $keys) . ', k=' . $keys['publicKey'],
                    'Content-Encoding: aes128gcm', 'Content-Type: application/octet-stream', 'TTL: ' . $ttl, 'Urgency: high',
                ],
            ]);
            curl_multi_add_handle($mh, $ch);
            $handles[] = [$ch, $s['id']];
        }
        do {
            $status = curl_multi_exec($mh, $running);
            if ($running) curl_multi_select($mh, 1.0);
        } while ($running && $status === CURLM_OK);
        $sent = 0;
        $removed = 0;
        foreach ($handles as [$ch, $id]) {
            $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            if ($code >= 200 && $code < 300) $sent++;
            elseif ($code === 404 || $code === 410) {
                Db::exec('DELETE FROM PushSubscription WHERE id = ?', [$id]);
                $removed++;
            }
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
        }
        curl_multi_close($mh);
        return ['sent' => $sent, 'removed' => $removed];
    }

    public static function toOwners(array $payload): array
    {
        return self::sendTo(Db::all("SELECT * FROM PushSubscription WHERE audience = 'owner'"), $payload, 3600);
    }

    public static function toUser(string $userId, array $payload): array
    {
        return self::sendTo(Db::all("SELECT * FROM PushSubscription WHERE userId = ? AND audience = 'customer'", [$userId]), $payload, 86400);
    }

    /** Exactly one snapshotted owner-device effect. */
    public static function toOwnerSubscription(string $id,array $payload):array {
        $sub=Db::one("SELECT * FROM PushSubscription WHERE id=? AND audience='owner'",[$id]);
        if(!$sub)return ['ok'=>false,'state'=>'skipped','error'=>'Owner device subscription no longer exists.'];
        if(!function_exists('curl_init'))return ['ok'=>false,'state'=>'waiting','error'=>'Enable the PHP curl extension for push delivery.'];
        try {
            $keys=self::vapid();$body=self::encrypt(Json::encode($payload),(string)$sub['p256dh'],(string)$sub['auth']);$endpoint=(string)$sub['endpoint'];
            if(!preg_match('#^https://#',$endpoint))return ['ok'=>false,'state'=>'failed','error'=>'Invalid push destination.'];
            $curl=curl_init($endpoint);curl_setopt_array($curl,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$body,CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_TIMEOUT=>30,CURLOPT_HTTPHEADER=>['Authorization: vapid t='.self::jwt($endpoint,$keys).', k='.$keys['publicKey'],'Content-Encoding: aes128gcm','Content-Type: application/octet-stream','TTL: 3600']]);
            curl_exec($curl);$code=(int)curl_getinfo($curl,CURLINFO_RESPONSE_CODE);curl_close($curl);
            if($code>=200&&$code<300)return ['ok'=>true,'state'=>'delivered','receiptId'=>'push-http:'.$code];
            if(in_array($code,[404,410],true)){Db::exec('DELETE FROM PushSubscription WHERE id=?',[$id]);return ['ok'=>false,'state'=>'skipped','error'=>'Expired owner-device subscription removed.'];}
            return ['ok'=>false,'state'=>$code===429||$code>=500?'pending':($code>=400?'failed':'uncertain'),'error'=>$code?'Push service rejected delivery ('.$code.').':'Push acceptance is unknown. Review before replay.'];
        }catch(\Throwable){return ['ok'=>false,'state'=>'uncertain','error'=>'Push acceptance is unknown. Review before replay.'];}
    }
}
