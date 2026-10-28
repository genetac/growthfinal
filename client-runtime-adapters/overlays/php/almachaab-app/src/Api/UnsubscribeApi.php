<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\{Http, MarketingEmail};

/**
 * Unsubscribe from marketing e-mail, no login needed. GET shows a page with one button, so a link scanner that opens the
 * URL changes nothing; POST does it (mail apps that support RFC 8058 one-click send POST directly). Port of /api/unsubscribe.
 */
final class UnsubscribeApi
{
    private static function page(string $title, string $body, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store');
        header('Referrer-Policy: no-referrer');
        echo '<!doctype html><html lang="lt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' . $title . '</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:48px auto;padding:0 16px;color:#241a13"><h1 style="font-size:22px">' . $title . '</h1>' . $body . '</body></html>';
        exit;
    }

    private static function token(): string
    {
        $t = (string) (Http::query('t') ?? '');
        return strlen($t) <= 600 && preg_match('/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/', $t) ? $t : '';
    }

    public static function get(): void
    {
        $t = self::token();
        if ($t === '') self::page('Nuoroda netinkama', '<p>Ši atsisakymo nuoroda neveikia. Atsakykite į laišką ir mes jus išbrauksime rankiniu būdu.</p>', 400);
        self::page('Atsisakyti naujienlaiškių', '<p>Paspauskite mygtuką ir daugiau nebegausite mūsų naujienų el. paštu. Užsakymų laiškai ir toliau ateis.</p><form method="post" action="/api/unsubscribe?t=' . rawurlencode($t) . '"><button type="submit" style="padding:10px 18px">Atsisakyti</button></form>');
    }

    public static function post(): void
    {
        $t = self::token();
        $r = ['ok' => false];
        if ($t !== '') { try { $r = MarketingEmail::unsubscribe($t); } catch (\Throwable) { $r = ['ok' => false]; } }
        if (!$r['ok']) self::page('Nuoroda netinkama', '<p>Ši atsisakymo nuoroda neveikia. Atsakykite į laišką ir mes jus išbrauksime rankiniu būdu.</p>', 400);
        self::page('Atsisakyta', '<p>Daugiau nebegausite mūsų naujienų el. paštu. Jei apsigalvosite, sutikimą galite vėl duoti savo paskyroje.</p>');
    }
}
