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

    /** D4: newsletters go out only through the newsletter service a real test message went through, with these exact settings. */
    public const NOT_VERIFIED = 'Pirmiausia išsiųskite bandomąjį laišką per naujienlaiškių paslaugą: be sėkmingo tikro bandymo naujienlaiškiai nesiunčiami.';

    private static function realTestPassed(): bool
    {
        if (self::$transport !== null || MailServices::$transport !== null) return true; // a recording transport in tests never reaches a provider
        return MailServices::newsletterVerified()['verified'];
    }

    /**
     * The owner's launch checklist for newsletters (plan Phase 9). Ready only for the newsletter service that was really
     * tested with its current settings; changing the host, port, user or sender address needs a new test. Bounces and spam
     * complaints that reach the sender's mailbox later are not read automatically: the checklist says how to record them.
     */
    public static function readiness(): array
    {
        $s = self::settings();
        try { $service = MailServices::smtpFor('newsletter'); } catch (\Throwable) { $service = null; }
        $verified = MailServices::newsletterVerified();
        $item = fn(string $key, bool $ok, bool $required, string $label, string $detail) => compact('key', 'ok', 'required', 'label', 'detail');
        $items = [
            $item('service', (bool) $service, true, 'Naujienlaiškių el. pašto paslauga', $service ? $service['host'] . ':' . $service['port'] : 'Nesukonfigūruota.'),
            $item('real_test', $verified['verified'], true, 'Tikras bandomasis laiškas', $verified['verified'] ? 'Pavyko ' . $verified['at'] . '. Pakeitus serverį, prisijungimą ar siuntėją reikės naujo bandymo.' : 'Dar neišsiųstas su dabartiniais nustatymais.'),
            $item('sender', mb_strlen($s['senderName']) >= 2, true, 'Siuntėjo pavadinimas', $s['senderName'] !== '' ? $s['senderName'] : 'Neįvestas.'),
            $item('postal_address', mb_strlen($s['postalAddress']) >= 10, true, 'Pašto adresas laiškuose', $s['postalAddress'] !== '' ? $s['postalAddress'] : 'Neįvestas.'),
            $item('unsubscribe_key', strlen(trim((string) Config::get('app_secret_key', ''))) >= 32 && Config::siteUrl() !== '', true, 'Atsisakymo nuoroda', 'Pasirašyta vieno paspaudimo nuoroda ir List-Unsubscribe antraštės kiekviename laiške; reikia app_secret_key ir site_url.'),
            $item('bounces', true, false, 'Grįžę laiškai ir skundai', 'Nuolatinis atmetimas siunčiant užblokuojamas automatiškai. Vėliau gauti grįžę laiškai ar skundai dėl šlamšto automatiškai neskaitomi: įrašykite adresą „Neberašyti šiam adresui“. Užblokuotų adresų: ' . Runtime::campaigns()->suppressionCount() . '.'),
            $item('enabled', (bool) $s['enabled'], false, 'Naujienlaiškiai įjungti', $s['enabled'] ? 'Įjungti.' : 'Išjungti. Užsakymų laiškai siunčiami bet kuriuo atveju.'),
        ];
        $ready = true;
        foreach ($items as $i) if ($i['required'] && !$i['ok']) $ready = false;
        return ['ready' => $ready, 'enabled' => (bool) $s['enabled'], 'items' => $items];
    }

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
            if (!MailServices::smtpFor('newsletter')) throw new HttpError(409, 'Pirmiausia sukonfigūruokite el. pašto siuntimą (SMTP).');
            if (strlen(trim((string) Config::get('app_secret_key', ''))) < 32) throw new HttpError(409, 'app_secret_key nenustatytas: be jo negalima pasirašyti atsisakymo nuorodų.');
            if (!self::realTestPassed()) throw new HttpError(409, self::NOT_VERIFIED);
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
        $cfg = MailServices::smtpFor('newsletter');
        if (!$cfg) return ['ok' => false, 'state' => 'failed', 'error' => 'email-disabled'];
        // A refusal of the recipient address (5xx) is permanent: the store suppresses it so it is not tried again.
        return MailServices::send($cfg, $to, $msg['subject'], $msg['html'], $msg['headers'], $s['senderName']);
    }

    public static function sendBatch(string $id, ?string $now = null): array
    {
        $s = self::settings();
        if (!$s['enabled']) throw new HttpError(409, 'Naujienlaiškiai išjungti. Savininkas juos įjungia nustatymuose.');
        // Settings changed after switching on (another server or sender): nothing goes out until a new real test passes.
        if (!self::realTestPassed()) throw new HttpError(409, self::NOT_VERIFIED);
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
