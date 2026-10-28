<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * A signed program configuration from Growth OS, verified offline. Ed25519: the kit holds only the public key
 * (ENGAGEMENT_CONFIG_PUBLIC_KEY / config key engagement_config_public_key), so a stolen kit cannot forge a configuration.
 * Canonical JSON (sorted keys, no whitespace) is what is hashed and signed; it is built from the decoded document so
 * an empty object stays distinct from an empty list.
 */
final class ConfigEnvelope
{
    public static function canonical(mixed $v): string
    {
        if (is_object($v)) $v = get_object_vars($v);
        elseif (is_array($v) && array_is_list($v)) return '[' . implode(',', array_map([self::class, 'canonical'], $v)) . ']';
        if (is_array($v)) {
            ksort($v, SORT_STRING);
            $parts = [];
            foreach ($v as $k => $x) $parts[] = self::scalar((string) $k) . ':' . self::canonical($x);
            return '{' . implode(',', $parts) . '}';
        }
        return self::scalar($v);
    }

    private static function scalar(mixed $v): string
    {
        if (is_float($v) && !is_finite($v)) throw new EngagementError('invalid_json', 'non-finite number');
        return json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS | JSON_THROW_ON_ERROR);
    }

    public static function b64urlDecode(string $s): string
    {
        $raw = sodium_base642bin($s, SODIUM_BASE64_VARIANT_URLSAFE_NO_PADDING);
        return $raw;
    }

    public static function keyId(string $publicKeyRaw): string { return substr(hash('sha256', $publicKeyRaw), 0, 16); }

    /** Everything wrong with a configuration payload, as "path: message". */
    public static function validatePayload(array $p): array
    {
        $out = [];
        if (($p['schema'] ?? null) !== 1) $out[] = 'schema: must be 1';
        if (($p['kind'] ?? null) !== 'engagement-config') $out[] = 'kind: must be engagement-config';
        try { new \DateTimeImmutable((string) ($p['issuedAt'] ?? '')); } catch (\Throwable) { $out[] = 'issuedAt: not a date'; }
        $src = $p['source'] ?? null;
        if (!$src || empty($src['blueprintId']) || !is_int($src['version'] ?? null) || $src['version'] < 1) $out[] = 'source: blueprintId and a version ≥ 1 are required';
        $programs = $p['programs'] ?? null;
        if (!is_array($programs) || count($programs) === 0 || count($programs) > 4) $out[] = 'programs: 1 to 4 programs';
        else foreach (array_values($programs) as $i => $prog) foreach (Program::validate($prog) as $m) $out[] = "programs[$i].$m";
        if (is_array($programs) && count(array_unique(array_column($programs, 'key'))) !== count($programs)) $out[] = 'programs: keys must be unique';
        if (empty($p['segments'])) $out[] = 'segments: required';
        else foreach (Segments::validateThresholds($p['segments']) as $m) $out[] = "segments: $m";
        $kw = $p['restrictedKeywords'] ?? null;
        if (!is_array($kw) || count($kw) > 100) $out[] = 'restrictedKeywords: up to 100 words of 2-40 characters';
        else foreach ($kw as $k) if (!is_string($k) || mb_strlen($k) < 2 || mb_strlen($k) > 40) { $out[] = 'restrictedKeywords: up to 100 words of 2-40 characters'; break; }
        $health = false;
        foreach (is_array($programs) ? $programs : [] as $x) if (($x['businessType'] ?? '') === 'health' && ($x['status'] ?? '') === 'active') $health = true;
        if ($health && empty($p['regulatedConfirmation'])) $out[] = 'regulatedConfirmation: required for an active health program';
        if (array_key_exists('coverage', $p)) {
            $c = $p['coverage'];
            if (!is_array($c) || !is_int($c['version'] ?? null) || $c['version'] < 1) $out[] = 'coverage.version: whole number ≥ 1';
            $tasks = is_array($c) ? ($c['providerTasks'] ?? null) : null;
            $bad = !is_array($tasks) || !array_is_list($tasks) || count($tasks) > 100;
            if (!$bad) foreach ($tasks as $t) {
                if (!is_array($t) || !is_string($t['feature'] ?? null) || $t['feature'] === '' || !is_string($t['task'] ?? null) || mb_strlen($t['task']) < 3 || mb_strlen($t['task']) > 500 || !array_key_exists('price', $t) || ($t['price'] !== null && !is_string($t['price']))) { $bad = true; break; }
            }
            if ($bad) $out[] = 'coverage.providerTasks: up to 100 tasks with a feature, a task of 3-500 characters and a price or null';
        }
        return $out;
    }

    /** → ['ok' => true, 'payload' => array, 'sha256' => …] or ['ok' => false, 'failure' => …, 'errors' => [...]] */
    public static function verify(string $json, string $publicKeyRaw): array
    {
        $fail = fn(string $failure, string $msg) => ['ok' => false, 'failure' => $failure, 'errors' => [$msg]];
        try { $obj = json_decode($json, false, 64, JSON_THROW_ON_ERROR); } catch (\Throwable) { return $fail('bad_shape', 'envelope: not valid JSON'); }
        if (!is_object($obj) || ($obj->alg ?? null) !== 'Ed25519' || !is_string($obj->signature ?? null) || !is_string($obj->payloadSha256 ?? null) || !is_string($obj->keyId ?? null) || !is_object($obj->payload ?? null))
            return $fail('bad_shape', 'envelope: expected alg, keyId, payload, payloadSha256, signature');
        if (strlen($publicKeyRaw) !== SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES) return $fail('unknown_key', 'keyId: the site\'s verification key is not a valid Ed25519 key');
        if (!hash_equals(self::keyId($publicKeyRaw), $obj->keyId)) return $fail('unknown_key', 'keyId: this configuration was not signed by the key this site trusts');
        $canonical = self::canonical($obj->payload);
        if (!hash_equals(hash('sha256', $canonical), $obj->payloadSha256)) return $fail('hash_mismatch', 'payloadSha256: the content differs from what was signed');
        try { $sig = self::b64urlDecode($obj->signature); } catch (\Throwable) { return $fail('bad_signature', 'signature: does not match'); }
        if (strlen($sig) !== SODIUM_CRYPTO_SIGN_BYTES || !sodium_crypto_sign_verify_detached($sig, $canonical, $publicKeyRaw)) return $fail('bad_signature', 'signature: does not match');
        $payload = json_decode(json_encode($obj->payload), true);
        $errors = self::validatePayload($payload);
        return $errors ? ['ok' => false, 'failure' => 'invalid_config', 'errors' => $errors] : ['ok' => true, 'payload' => $payload, 'sha256' => $obj->payloadSha256];
    }
}
