<?php
declare(strict_types=1);

namespace Alma;

/** Port of src/lib/mail.ts: editable templates, escaped customer values (SEC-004), SMTP send. */
final class Mail
{
    public const METHOD_LT = [
        'stripe' => 'Banko kortelė (Stripe)',
        'paypal' => 'PayPal',
        'venue' => 'Apmokėta vietoje (grynieji / kortelė)',
    ];

    public static function esc(mixed $v): string
    {
        return htmlspecialchars((string) ($v ?? ''), ENT_QUOTES | ENT_HTML5 | ENT_SUBSTITUTE, 'UTF-8');
    }

    public static function eur(float|int $v): string
    {
        return str_replace('.', ',', number_format((float) $v, 2, '.', '')) . ' €';
    }

    /** @return array{ok:bool, error?:string} */
    public static function send(string $to, string $subject, string $html): array
    {
        $cfg = Json::obj(Settings::all()['email']);
        if (empty($cfg['enabled']) || empty($cfg['user']) || empty($cfg['pass'])) return ['ok' => false, 'error' => 'email-disabled'];
        try {
            $smtp = new Smtp((string) $cfg['host'], (int) $cfg['port'], (bool) $cfg['secure'], (string) $cfg['user'], (string) $cfg['pass']);
            $from = !empty($cfg['from']) ? (string) $cfg['from'] : (string) $cfg['user'];
            $receipt=$smtp->send($from, (string) ($cfg['fromName'] ?? 'Alma Chaab'), $to, $subject, $html);
            return ['ok'=>true,'state'=>'delivered','receiptId'=>$receipt['receiptId']??''];
        } catch (\Throwable $e) {
            return ['ok'=>false,'state'=>$e instanceof SmtpFailure?$e->deliveryState:'uncertain','error'=>$e instanceof SmtpFailure?$e->getMessage():'Email acceptance is unknown. Review the provider before retrying.'];
        }
    }

    private static function layout(string $title, string $body): string
    {
        return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;padding:24px;color:#241a13">
  <div style="border-bottom:3px solid #b47b2d;padding-bottom:12px;margin-bottom:18px">
    <span style="font-family:Georgia,serif;font-size:24px;color:#6d4822">Alma Chaab</span>
    <div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#74665b;margin-top:4px">Kėdainių senamiestis</div>
  </div>
  <h2 style="font-family:Georgia,serif;font-weight:400;color:#241a13">' . $title . '</h2>
  ' . $body . '
  <div style="margin-top:24px;padding-top:12px;border-top:1px solid #ded0bd;font-size:12px;color:#74665b">
    Alma Chaab · Didžioji g. 25, Kėdainiai · +370 666 13 055
  </div>
</div>';
    }

    /** SEC-004: copy of the order with every customer text field (and item names) HTML-escaped. */
    private static function safeOrder(array $o): array
    {
        $items = Orders::items($o['itemsJson'] ?? '[]');
        foreach ($items as &$i) $i['name'] = self::esc($i['name'] ?? '');
        foreach (['number', 'customerName', 'phone', 'email', 'note', 'experiences', 'pickupTime', 'resDate', 'resTime', 'paymentRef', 'paymentMethod'] as $k) {
            if (isset($o[$k]) && is_string($o[$k])) $o[$k] = self::esc($o[$k]);
        }
        $o['itemsJson'] = Json::encode($items);
        return $o;
    }

    private static function rows(array $items): string
    {
        if (!$items) return '';
        $out = '<table style="width:100%;border-collapse:collapse;margin:12px 0">';
        foreach ($items as $i) {
            $out .= '<tr><td style="padding:6px 0;border-bottom:1px solid #eee">' . $i['name'] . ' × ' . (int) $i['qty'] . '</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">' . self::eur((float) $i['price'] * (int) $i['qty']) . '</td></tr>';
        }
        return $out . '</table>';
    }

    private static function paymentBlock(array $o): string
    {
        $method = self::METHOD_LT[$o['paymentMethod']] ?? ($o['paymentMethod'] ?: '—');
        return '<div style="margin:14px 0;padding:12px 16px;background:#f8f2e9;border:1px solid #ded0bd;border-radius:12px;font-size:14px;line-height:1.8">
    Mokėjimo būdas: <strong>' . $method . '</strong><br/>
    ' . ($o['paymentRef'] ? 'Mokėjimo operacijos nr.: <span style="color:#74665b;font-size:12px">' . $o['paymentRef'] . '</span><br/>' : '') . '
    Apmokėta suma: <strong>' . self::eur((float) $o['total']) . '</strong>
  </div>';
    }

    private static function paragraphs(string $text): string
    {
        $out = '';
        foreach (preg_split('/\n+/', $text) as $s) {
            $s = trim($s);
            if ($s !== '') $out .= '<p style="line-height:1.6">' . $s . '</p>';
        }
        return $out;
    }

    private static function baseInfo(array $o, string $kind): string
    {
        if ($kind === 'reservation') {
            return '<p>Rezervacijos numeris: <strong>#' . $o['number'] . '</strong><br/>
Data ir laikas: <strong>' . $o['resDate'] . ' ' . $o['resTime'] . '</strong><br/>
Svečių skaičius: <strong>' . (int) $o['guests'] . '</strong><br/>
' . ($o['experiences'] ? 'Patirtys: ' . $o['experiences'] . '<br/>' : '') . '
' . ((float) $o['total'] > 0 ? 'Numatoma patiekalų suma: <strong>' . self::eur((float) $o['total']) . '</strong><br/>' : '') . '</p>' . ($o['note'] ? '<p>Pastaba: ' . $o['note'] . '</p>' : '');
        }
        return '<p>Atsiėmimo laikas: <strong>' . ($o['pickupTime'] ?: 'patvirtinsime') . '</strong><br/>Užsakymo numeris: <strong>#' . $o['number'] . '</strong><br/>Suma: <strong>' . self::eur((float) $o['total']) . '</strong></p>' . ($o['note'] ? '<p>Pastaba: ' . $o['note'] . '</p>' : '');
    }

    private static function vars(array $o, string $kind, array $s, string $link): array
    {
        $site = Json::obj($s['site']);
        return [
            'vardas' => (string) ($o['customerName'] ?? ''),
            'numeris' => (string) $o['number'],
            'suma' => self::eur((float) $o['total']),
            'laikas' => $kind === 'order' ? ($o['pickupTime'] ?: 'patvirtinsime') : trim($o['resDate'] . ' ' . $o['resTime']),
            'sveciai' => !empty($o['guests']) ? (string) $o['guests'] : '',
            'mokejimas' => self::METHOD_LT[$o['paymentMethod'] ?? ''] ?? (string) ($o['paymentMethod'] ?? ''),
            'ref' => (string) ($o['paymentRef'] ?? ''),
            'telefonas' => (string) (($site['phoneDisplay'] ?? '') ?: ($site['phone'] ?? '')),
            'nuoroda' => $link,
            'restoranas' => (string) ($site['name'] ?? ''),
        ];
    }

    public static function render(string $str, array $vars): string
    {
        return (string) preg_replace_callback('/\{\{\s*([a-zA-Z_]+)\s*\}\}/', fn($m) => $vars[$m[1]] ?? '', $str);
    }

    public static function template(string $key, mixed $saved = null): array
    {
        $def = Config::shared('emailTemplates')[$key];
        $s = Json::obj(Json::obj($saved)[$key] ?? null);
        $out = [];
        foreach ($def as $f => $v) $out[$f] = (gettype($s[$f] ?? null) === gettype($v)) ? $s[$f] : $v;
        return $out;
    }

    public static function trackLink(string $base, string $number, string $token): string
    {
        return $base . '/mano?nr=' . rawurlencode($number) . '&t=' . rawurlencode($token);
    }

    /** @return array{subject:string, html:string} */
    private static function compose(array $order, array $tpl, string $kind, array $s, string $base): array
    {
        $link = self::trackLink($base, (string) $order['number'], (string) ($order['trackToken'] ?? ''));
        $safe = self::safeOrder($order);
        $vars = self::vars($safe, $kind, $s, self::esc($link));
        $raw = self::vars($order, $kind, $s, $link);
        $items = Orders::items($safe['itemsJson']);
        $parts = [];
        $body = self::paragraphs(self::render($tpl['body'], $vars));
        if ($body !== '') $parts[] = $body;
        if ($tpl['showDetails']) $parts[] = self::baseInfo($safe, $kind);
        if ($tpl['showItems']) $parts[] = self::rows($items);
        if ($tpl['showPayment'] && !empty($order['paymentMethod'])) $parts[] = self::paymentBlock($safe);
        if ($tpl['showTrack']) $parts[] = '<p>Būseną galite stebėti čia:<br/><a href="' . self::esc($link) . '">' . self::esc($link) . '</a></p>';
        return ['subject' => self::render($tpl['subject'], $raw), 'html' => self::layout(self::render($tpl['title'], $vars), implode('', $parts))];
    }

    /** Customer e-mail for an order event ("received", "confirmed", "ready", "cancelled", "paid"). */
    public static function orderEvent(array $order, string $event, ?string $kind = null): array
    {
        $kind ??= ($order['type'] ?? '') === 'pickup' ? 'order' : 'reservation';
        $key = "{$kind}.{$event}";
        if (!isset(Config::shared('emailTemplates')[$key]) || empty($order['email'])) return ['ok' => false, 'error' => 'no-recipient'];
        $s = Settings::all();
        $tpl = self::template($key, Json::obj($s['email'])['templates'] ?? null);
        $m = self::compose($order, $tpl, $kind, $s, Config::siteUrl());
        return self::send((string) $order['email'], $m['subject'], $m['html']);
    }

    private static function sampleOrder(string $kind): array
    {
        $items = [['id' => 's1', 'name' => 'Obuolių pyragas', 'price' => 4.5, 'qty' => 2], ['id' => 's2', 'name' => 'Kava „Alma“', 'price' => 3.2, 'qty' => 1]];
        $base = [
            'id' => 'preview', 'number' => 'AC-1042', 'trackToken' => '', 'status' => 'confirmed', 'customerName' => 'Eglė Petraitienė',
            'phone' => '+370 600 00000', 'email' => 'klientas@pavyzdys.lt', 'itemsJson' => Json::encode($items), 'total' => 12.2,
            'note' => $kind === 'reservation' ? 'Staliukas prie lango, jei įmanoma.' : 'Be riešutų, prašau.',
            'paymentStatus' => 'paid', 'paymentMethod' => 'stripe', 'paymentRef' => 'pi_3PxYzDemo123456',
        ];
        return $kind === 'reservation'
            ? $base + ['type' => 'reservation', 'resDate' => '2026-05-15', 'resTime' => '18:30', 'guests' => 4, 'experiences' => 'Degustacija', 'pickupTime' => '']
            : $base + ['type' => 'pickup', 'resDate' => '', 'resTime' => '', 'guests' => 0, 'experiences' => '', 'pickupTime' => 'Šiandien 17:30'];
    }

    /** Admin preview with optional unsaved edits — nothing is sent. */
    public static function preview(string $key, mixed $draft = null): ?array
    {
        if (!isset(Config::shared('emailTemplates')[$key])) return null;
        $kind = explode('.', $key)[0];
        $tpl = self::template($key, [$key => $draft]);
        return self::compose(self::sampleOrder($kind), $tpl, $kind, Settings::all(), Config::siteUrl());
    }

    /** Internal notification to the restaurant mailbox. */
    public static function notifyRestaurant(array $raw): array
    {
        $o = self::safeOrder($raw);
        $s = Settings::all();
        $to = (string) ((Json::obj($s['email'])['notifyEmail'] ?? '') ?: (Json::obj($s['site'])['email'] ?? ''));
        if ($to === '') return ['ok' => false, 'error' => 'no-notify-email'];
        $items = Orders::items($o['itemsJson']);
        $pickup = $o['type'] === 'pickup';
        $link = Config::siteUrl() . '/admin';
        $body = '
    <p><strong>' . ($pickup ? 'Naujas atsiėmimo užsakymas' : 'Nauja rezervacijos užklausa') . '</strong> #' . $o['number'] . '</p>
    <p>Klientas: ' . $o['customerName'] . ', tel. ' . $o['phone'] . ($o['email'] ? ', ' . $o['email'] : '') . '<br/>
    ' . ($pickup ? 'Atsiėmimas: ' . ($o['pickupTime'] ?: '—') : 'Data: ' . $o['resDate'] . ' ' . $o['resTime'] . ', svečių: ' . (int) $o['guests']) . '</p>
    ' . self::rows($items) . '
    ' . ((float) $o['total'] > 0 ? '<p>Suma: <strong>' . self::eur((float) $o['total']) . '</strong></p>' : '') . '
    ' . ($o['note'] ? '<p>Pastaba: ' . $o['note'] . '</p>' : '') . '
    <p><a href="' . $link . '">Atidaryti /admin →</a></p>';
        return self::send($to, ($pickup ? 'Naujas užsakymas' : 'Nauja rezervacija') . ' #' . $raw['number'], self::layout('Naujas įrašas sistemoje', $body));
    }

    public static function test(string $to): array
    {
        return self::send($to, 'Alma Chaab – bandomasis laiškas', self::layout('Sistema veikia!', '<p>Šis bandomasis laiškas patvirtina, kad el. pašto nustatymai teisingi.</p>'));
    }

    public static function winBack(string $to, string $name, string $message): array
    {
        $base = Config::siteUrl();
        $first = self::esc(explode(' ', $name)[0] ?? '');
        $html = self::layout(
            $first !== '' ? "{$first}, seniai nebuvote pas mus!" : 'Seniai nebuvote pas mus!',
            '<p style="line-height:1.6">' . $message . '</p>
     <p style="margin:22px 0">
       <a href="' . $base . '/#meniu" style="background:#b47b2d;color:#fff;padding:12px 26px;border-radius:24px;text-decoration:none;font-weight:bold">Užsisakyti dabar</a>
     </p>
     <p style="font-size:13px;color:#74665b;line-height:1.6">Jūsų lojalumo taškai laukia — prisijunkite prie <a href="' . $base . '/mano" style="color:#b47b2d">mano paskyros</a> ir pamatysite, ką už juos galite gauti.</p>'
        );
        return self::send($to, 'Seniai matėmės — jūsų mėgstami skoniai laukia ✦', $html);
    }
}
