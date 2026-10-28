<?php
declare(strict_types=1);

namespace Alma;

use Alma\Engagement\{Campaigns, Runtime, Units};

/**
 * Marketing e-mail (KIT-CRM-2). Port of src/lib/marketing-email.ts. Off until the owner switches it on with a sender name
 * and a postal address. Each person is checked when their message is sent; every message has a one-click unsubscribe
 * link and List-Unsubscribe headers. Order and account e-mails never depend on this.
 */
final class MarketingEmail
{
    public const DEFAULTS = ['enabled' => false, 'senderName' => '', 'postalAddress' => '', 'perRun' => 50, 'perDay' => 300, 'changedBy' => null, 'changedAt' => null];
    /** Tests replace the SMTP transport with a recorder; production never sets this. */
    public static $transport = null;

    public static function settings(): array
    {
        $s = Settings::get('engagement:marketing-email');
        return array_merge(self::DEFAULTS, is_array($s) ? $s : []);
    }

    public static function setSettings(array $patch, string $by, string $role): array
    {
        if ($role !== 'owner') throw new HttpError(403, 'Tik savininkas gali keisti naujienlaiškių nustatymus.');
        $n = self::settings();
        if (is_string($patch['senderName'] ?? null)) $n['senderName'] = mb_substr(trim($patch['senderName']), 0, 80);
        if (is_string($patch['postalAddress'] ?? null)) $n['postalAddress'] = mb_substr(trim($patch['postalAddress']), 0, 200);
        if (isset($patch['perRun'])) $n['perRun'] = max(1, min(500, (int) floor((float) $patch['perRun']) ?: 50));
        if (isset($patch['perDay'])) $n['perDay'] = max(1, min(5000, (int) floor((float) $patch['perDay']) ?: 300));
        if (is_bool($patch['enabled'] ?? null)) $n['enabled'] = $patch['enabled'];
        if ($n['enabled']) {
            if (mb_strlen($n['senderName']) < 2) throw new HttpError(409, 'Įveskite siuntėjo pavadinimą.');
            if (mb_strlen($n['postalAddress']) < 10) throw new HttpError(409, 'Įveskite pašto adresą: jis rodomas kiekviename laiške.');
            $email = Json::obj(Settings::all()['email']);
            if (empty($email['enabled']) || empty($email['user']) || empty($email['pass'])) throw new HttpError(409, 'Pirmiausia sukonfigūruokite el. pašto siuntimą (SMTP).');
            if (strlen(trim((string) Config::get('app_secret_key', ''))) < 32) throw new HttpError(409, 'app_secret_key nenustatytas: be jo negalima pasirašyti atsisakymo nuorodų.');
        }
        $n['changedBy'] = $by; $n['changedAt'] = Units::now();
        Settings::set('engagement:marketing-email', $n);
        Settings::reset();
        return $n;
    }

    /** Visits per contact, from orders linked to contacts (cancelled orders do not count). */
    public static function contactStats(): array
    {
        $link = array_column(Db::all("SELECT source_id, contact_id FROM eng_contact_links WHERE source_type = 'order'"), 'contact_id', 'source_id');
        $stats = [];
        foreach (Db::all("SELECT id, createdAt FROM \"Order\" WHERE status <> 'cancelled'") as $o) {
            $cid = $link[$o['id']] ?? null;
            if (!$cid) continue;
            $at = Db::iso($o['createdAt']);
            $s = $stats[$cid] ?? ['count' => 0, 'lastAt' => null];
            $s['count']++;
            if (!$s['lastAt'] || $at > $s['lastAt']) $s['lastAt'] = $at;
            $stats[$cid] = $s;
        }
        return $stats;
    }

    public static function key(): string
    {
        $secret = trim((string) Config::get('app_secret_key', ''));
        if (strlen($secret) < 32) throw new HttpError(503, 'app_secret_key nenustatytas.');
        return Campaigns::unsubscribeKey($secret);
    }

    private static function esc(string $v): string { return htmlspecialchars($v, ENT_QUOTES | ENT_HTML5, 'UTF-8'); }

    /** campaign: subject, body · recipient: name, unsubscribeToken · settings: senderName, postalAddress */
    public static function compose(array $c, array $r, array $s, string $base): array
    {
        $url = $base . '/api/unsubscribe?t=' . rawurlencode($r['unsubscribeToken']);
        $first = preg_split('/\s+/', trim((string) $r['name']))[0] ?? '';
        $paras = '';
        foreach (preg_split('/\n{2,}|\r?\n/', (string) $c['body']) as $p) if (trim($p) !== '') $paras .= '<p style="line-height:1.6">' . self::esc(trim($p)) . '</p>';
        $html = '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;padding:24px;color:#241a13">' . ($first !== '' ? '<p>Sveiki, ' . self::esc($first) . ',</p>' : '') . $paras
            . "\n" . '<div style="margin-top:24px;padding-top:12px;border-top:1px solid #ded0bd;font-size:12px;color:#74665b;line-height:1.6">' . self::esc($s['senderName']) . ' · ' . self::esc($s['postalAddress'])
            . '<br>Gaunate šį laišką, nes sutikote gauti mūsų naujienas.<br><a href="' . self::esc($url) . '" style="color:#74665b">Atsisakyti naujienlaiškių</a> — vienu paspaudimu, be prisijungimo.</div></div>';
        return ['subject' => $c['subject'], 'html' => $html, 'headers' => ['List-Unsubscribe' => '<' . $url . '>', 'List-Unsubscribe-Post' => 'List-Unsubscribe=One-Click'], 'unsubscribeUrl' => $url];
    }

    private static function deliver(string $to, array $msg, array $s): array
    {
        if (self::$transport) return (self::$transport)($to, $msg);
        $cfg = Json::obj(Settings::all()['email']);
        if (empty($cfg['enabled']) || empty($cfg['user']) || empty($cfg['pass'])) return ['ok' => false, 'state' => 'failed', 'error' => 'email-disabled'];
        try {
            $smtp = new Smtp((string) $cfg['host'], (int) $cfg['port'], (bool) $cfg['secure'], (string) $cfg['user'], (string) $cfg['pass']);
            $from = !empty($cfg['from']) ? (string) $cfg['from'] : (string) $cfg['user'];
            $receipt = $smtp->send($from, $s['senderName'], $to, $msg['subject'], $msg['html'], $msg['headers']);
            return ['ok' => true, 'receipt' => $receipt['receiptId'] ?? ''];
        } catch (SmtpFailure $e) {
            return ['ok' => false, 'state' => $e->deliveryState === 'uncertain' ? 'uncertain' : 'failed', 'error' => $e->getMessage()];
        } catch (\Throwable) {
            return ['ok' => false, 'state' => 'uncertain', 'error' => 'Email acceptance is unknown.'];
        }
    }

    public static function sendBatch(string $id, ?string $now = null): array
    {
        $s = self::settings();
        if (!$s['enabled']) throw new HttpError(409, 'Naujienlaiškiai išjungti. Savininkas juos įjungia nustatymuose.');
        $base = Config::siteUrl();
        return Runtime::campaigns()->sendBatch($id, [
            'stats' => self::contactStats(), 'thresholds' => Runtime::segmentThresholds(), 'now' => $now ?? Units::now(), 'limits' => ['perRun' => $s['perRun'], 'perDay' => $s['perDay']], 'key' => self::key(),
            'send' => fn(array $r, array $c) => self::deliver($r['email'], self::compose($c, $r, $s, $base), $s),
        ]);
    }

    public static function sendDue(?string $now = null): array
    {
        $s = self::settings();
        if (!$s['enabled']) return ['enabled' => false, 'campaigns' => []];
        $out = [];
        foreach (array_reverse(Runtime::campaigns()->list()) as $c) {
            if (!in_array($c['state'], ['approved', 'sending'], true)) continue;
            $r = self::sendBatch($c['id'], $now);
            $out[] = ['id' => $c['id'], 'sent' => $r['sent'], 'remaining' => $r['remaining']];
        }
        return ['enabled' => true, 'campaigns' => $out];
    }

    public static function unsubscribe(string $token): array
    {
        return Runtime::campaigns()->unsubscribe($token, self::key(), Units::now());
    }
}
