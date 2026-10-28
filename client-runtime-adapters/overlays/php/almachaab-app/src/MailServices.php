<?php
declare(strict_types=1);

namespace Alma;

/**
 * Mail services, set up by hand from the admin panel. Port of src/lib/mail-services.ts: the same providers, all over SMTP
 * with TLS. The main service sends order and account e-mails; newsletters use it unless a separate service is set up.
 * Passwords and keys are stored encrypted and never sent back to the browser.
 */
final class MailServices
{
    public const PRESETS = [
        ['id' => 'gmail', 'name' => 'Gmail / Google Workspace', 'host' => 'smtp.gmail.com', 'port' => 465, 'secure' => true, 'userHint' => 'your full Gmail address', 'passHint' => 'an app password (Google account → Security → App passwords)', 'note' => 'Needs 2-step verification. Google limits a mailbox to about 500 messages a day (2,000 on Workspace).'],
        ['id' => 'microsoft365', 'name' => 'Microsoft 365 / Exchange Online', 'host' => 'smtp.office365.com', 'port' => 587, 'secure' => false, 'userHint' => 'the mailbox address', 'passHint' => 'the mailbox password or an app password', 'note' => 'An administrator must allow SMTP AUTH for this mailbox.'],
        ['id' => 'outlook', 'name' => 'Outlook.com / Hotmail', 'host' => 'smtp-mail.outlook.com', 'port' => 587, 'secure' => false, 'userHint' => 'your Outlook address', 'passHint' => 'an app password', 'note' => 'Personal accounts have low daily limits; use a business service for newsletters.'],
        ['id' => 'brevo', 'name' => 'Brevo (Sendinblue)', 'host' => 'smtp-relay.brevo.com', 'port' => 587, 'secure' => false, 'userHint' => 'your Brevo SMTP login', 'passHint' => 'an SMTP key (Brevo → SMTP & API)', 'note' => 'Verify the sender domain in Brevo first.'],
        ['id' => 'sendgrid', 'name' => 'SendGrid', 'host' => 'smtp.sendgrid.net', 'port' => 465, 'secure' => true, 'userHint' => 'the word apikey', 'passHint' => 'a SendGrid API key with Mail Send access', 'note' => 'Verify the sender identity in SendGrid first.'],
        ['id' => 'mailgun-eu', 'name' => 'Mailgun (EU)', 'host' => 'smtp.eu.mailgun.org', 'port' => 587, 'secure' => false, 'userHint' => 'the SMTP login, e.g. postmaster@mg.yourdomain.lt', 'passHint' => 'the SMTP password for that login', 'note' => 'Use the US host if your Mailgun domain is in the US region.'],
        ['id' => 'mailgun-us', 'name' => 'Mailgun (US)', 'host' => 'smtp.mailgun.org', 'port' => 587, 'secure' => false, 'userHint' => 'the SMTP login, e.g. postmaster@mg.yourdomain.com', 'passHint' => 'the SMTP password for that login', 'note' => ''],
        ['id' => 'ses', 'name' => 'Amazon SES', 'host' => 'email-smtp.eu-central-1.amazonaws.com', 'port' => 465, 'secure' => true, 'regionHost' => 'email-smtp.{region}.amazonaws.com', 'regions' => ['eu-central-1', 'eu-west-1', 'eu-north-1', 'us-east-1', 'us-west-2'], 'userHint' => 'the SES SMTP user name (not the IAM access key)', 'passHint' => 'the SES SMTP password', 'note' => 'New SES accounts are in the sandbox until AWS approves production access.'],
        ['id' => 'postmark', 'name' => 'Postmark', 'host' => 'smtp.postmarkapp.com', 'port' => 587, 'secure' => false, 'userHint' => 'the server API token', 'passHint' => 'the same server API token', 'note' => "Newsletters go on Postmark's broadcast stream; create it in the server first.", 'newsletterHeaders' => ['X-PM-Message-Stream' => 'broadcast']],
        ['id' => 'mailjet', 'name' => 'Mailjet', 'host' => 'in-v3.mailjet.com', 'port' => 587, 'secure' => false, 'userHint' => 'the API key', 'passHint' => 'the secret key', 'note' => ''],
        ['id' => 'zoho', 'name' => 'Zoho Mail (EU)', 'host' => 'smtp.zoho.eu', 'port' => 465, 'secure' => true, 'userHint' => 'your Zoho address', 'passHint' => 'an app-specific password', 'note' => 'Use smtp.zoho.com for accounts outside the EU.'],
        ['id' => 'custom', 'name' => 'Other SMTP server (hosting mailbox)', 'host' => '', 'port' => 587, 'secure' => false, 'userHint' => 'the mailbox login', 'passHint' => 'the mailbox password', 'note' => 'Use port 465 with SSL, or 587 with STARTTLS. Unencrypted SMTP is not allowed.'],
    ];
    /** Tests replace SMTP with a recorder; production never sets this. */
    public static $transport = null;

    public static function preset(string $id): ?array { foreach (self::PRESETS as $p) if ($p['id'] === $id) return $p; return null; }

    private static function detect(string $host): string
    {
        foreach (self::PRESETS as $p) if ($p['host'] !== '' && $p['host'] === $host) return $p['id'];
        if (preg_match('/^email-smtp\.[a-z0-9-]+\.amazonaws\.com$/', $host)) return 'ses';
        return $host !== '' ? 'custom' : 'gmail';
    }

    private static function main(): array { return Json::obj(Settings::all()['email']); }

    private static function newsletterStored(): array
    {
        $s = Settings::get('engagement:newsletter-email');
        return (is_array($s) ? $s : []) + ['preset' => 'custom', 'enabled' => false, 'useMain' => true, 'host' => '', 'port' => 587, 'secure' => false, 'user' => '', 'pass' => '', 'from' => '', 'fromName' => '', 'region' => null];
    }

    /** What the admin panel shows. Never includes a password. */
    public static function view(): array
    {
        $m = self::main();
        $n = self::newsletterStored();
        $mp = Settings::get('engagement:mail-preset');
        return [
            'presets' => self::PRESETS,
            'main' => ['preset' => is_array($mp) && isset($mp['preset']) ? $mp['preset'] : self::detect((string) ($m['host'] ?? '')), 'enabled' => !empty($m['enabled']), 'host' => (string) ($m['host'] ?? ''), 'port' => (int) ($m['port'] ?? 0), 'secure' => !empty($m['secure']), 'user' => (string) ($m['user'] ?? ''), 'from' => (string) ($m['from'] ?? ''), 'fromName' => (string) ($m['fromName'] ?? ''), 'passwordSet' => !empty($m['pass'])],
            'newsletter' => ['preset' => $n['preset'], 'enabled' => (bool) $n['enabled'], 'useMain' => (bool) $n['useMain'], 'host' => $n['host'], 'port' => (int) $n['port'], 'secure' => (bool) $n['secure'], 'user' => $n['user'], 'from' => $n['from'], 'fromName' => $n['fromName'], 'passwordSet' => $n['pass'] !== '', 'region' => $n['region']],
            'lastTest' => Settings::get('engagement:mail-last-test'),
        ];
    }

    private static function validate(array $v): array
    {
        $e = [];
        if (!preg_match('/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i', $v['host']) || strlen($v['host']) > 200) $e[] = 'Įveskite SMTP serverio adresą, pvz. smtp.example.lt.';
        if ($v['port'] < 1 || $v['port'] > 65535) $e[] = 'Prievadas turi būti 1–65535.';
        if ($v['port'] === 25 && !$v['secure']) $e[] = '25 prievadas be šifravimo neleidžiamas: naudokite 465 arba 587.';
        if ($v['user'] === '' || strlen($v['user']) > 200) $e[] = 'Įveskite prisijungimo vardą.';
        if ($v['from'] !== '' && !preg_match('/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/', $v['from'])) $e[] = 'Siuntėjo adresas netinkamas.';
        return $e;
    }

    /** Owner only. An empty password keeps the stored one. Choosing a preset fills host, port and encryption. */
    public static function save(string $target, array $in, string $by, string $role): array
    {
        if ($role !== 'owner') throw new HttpError(403, 'Tik savininkas gali keisti pašto paslaugos nustatymus.');
        $str = fn(string $k, int $max = 200) => is_string($in[$k] ?? null) ? mb_substr(trim($in[$k]), 0, $max) : null;
        $preset = self::preset((string) ($str('preset') ?? 'custom')) ?? self::preset('custom');
        $region = $str('region');
        if (isset($preset['regions']) && $region && !in_array($region, $preset['regions'], true)) throw new HttpError(400, 'Nežinomas regionas.');
        $fromPreset = $preset['id'] !== 'custom';
        $host = $fromPreset ? (isset($preset['regionHost']) && $region ? str_replace('{region}', $region, $preset['regionHost']) : $preset['host']) : strtolower((string) ($str('host') ?? ''));
        $port = $fromPreset ? $preset['port'] : (int) ($in['port'] ?? 587);
        $secure = $fromPreset ? $preset['secure'] : (($in['secure'] ?? false) === true || $port === 465);
        $pass = is_string($in['pass'] ?? null) && $in['pass'] !== '' ? $in['pass'] : null;
        if ($target === 'newsletter') {
            $cur = self::newsletterStored();
            $useMain = ($in['useMain'] ?? true) !== false;
            $next = array_merge($cur, ['useMain' => $useMain, 'preset' => $preset['id'], 'region' => $region, 'enabled' => ($in['enabled'] ?? false) === true]);
            if (!$useMain) {
                $next = array_merge($next, ['host' => $host, 'port' => $port, 'secure' => $secure, 'user' => $str('user') ?? $cur['user'], 'from' => $str('from') ?? $cur['from'], 'fromName' => $str('fromName', 80) ?? $cur['fromName']]);
                $bad = self::validate($next);
                if ($bad) throw new HttpError(400, implode(' ', $bad));
                $next['pass'] = $pass !== null ? Vault::encrypt($pass) : $cur['pass'];
                if ($next['pass'] === '') throw new HttpError(400, 'Įveskite slaptažodį arba API raktą.');
            }
            Settings::set('engagement:newsletter-email', $next);
        } else {
            $cur = self::main();
            $next = array_merge($cur, ['host' => $host, 'port' => $port, 'secure' => $secure, 'user' => $str('user') ?? (string) ($cur['user'] ?? ''), 'from' => $str('from') ?? (string) ($cur['from'] ?? ''), 'fromName' => $str('fromName', 80) ?? (string) ($cur['fromName'] ?? ''), 'enabled' => ($in['enabled'] ?? false) === true]);
            $bad = self::validate($next);
            if ($bad) throw new HttpError(400, implode(' ', $bad));
            $next['pass'] = $pass ?? (string) ($cur['pass'] ?? '');
            if ($next['pass'] === '') throw new HttpError(400, 'Įveskite slaptažodį arba API raktą.');
            Settings::set('email', $next); // Settings::set encrypts the password of "email"
            Settings::set('engagement:mail-preset', ['preset' => $preset['id'], 'region' => $region, 'by' => $by, 'at' => gmdate('c')]);
        }
        Settings::reset();
        return self::view();
    }

    /** The connection a target really uses; newsletters fall back to the main service unless a separate one is switched on. */
    public static function smtpFor(string $target): ?array
    {
        if ($target === 'newsletter') {
            $n = self::newsletterStored();
            if (!$n['useMain'] && $n['enabled'] && $n['host'] && $n['user'] && $n['pass']) {
                return ['host' => $n['host'], 'port' => (int) $n['port'], 'secure' => (bool) $n['secure'], 'user' => $n['user'], 'pass' => Vault::decrypt($n['pass']), 'from' => $n['from'] ?: $n['user'], 'fromName' => $n['fromName'], 'headers' => self::preset($n['preset'])['newsletterHeaders'] ?? []];
            }
        }
        $m = self::main();
        if (empty($m['enabled']) || empty($m['host']) || empty($m['user']) || empty($m['pass'])) return null;
        $mp = Settings::get('engagement:mail-preset');
        $preset = is_array($mp) && isset($mp['preset']) ? $mp['preset'] : self::detect((string) $m['host']);
        return ['host' => (string) $m['host'], 'port' => (int) $m['port'], 'secure' => (bool) $m['secure'], 'user' => (string) $m['user'], 'pass' => (string) $m['pass'], 'from' => (string) (($m['from'] ?? '') ?: $m['user']), 'fromName' => (string) ($m['fromName'] ?? ''), 'headers' => $target === 'newsletter' ? (self::preset($preset)['newsletterHeaders'] ?? []) : []];
    }

    /** → ['ok'=>true,'receipt'=>…] or ['ok'=>false,'state'=>'failed'|'uncertain','error'=>…,'permanent'=>bool] */
    public static function send(array $cfg, string $to, string $subject, string $html, array $headers = [], ?string $fromName = null): array
    {
        $headers = $cfg['headers'] + $headers;
        $name = str_replace(['"', "\r", "\n"], '', (string) ($fromName ?: $cfg['fromName']));
        if (self::$transport) return (self::$transport)($cfg, ['to' => $to, 'subject' => $subject, 'html' => $html, 'headers' => $headers, 'fromName' => $name]);
        try {
            $smtp = new Smtp($cfg['host'], $cfg['port'], $cfg['secure'], $cfg['user'], $cfg['pass']);
            $r = $smtp->send($cfg['from'], $name, $to, $subject, $html, $headers);
            return ['ok' => true, 'receipt' => $r['receiptId'] ?? ''];
        } catch (SmtpFailure $e) {
            $state = $e->deliveryState === 'uncertain' ? 'uncertain' : 'failed';
            return ['ok' => false, 'state' => $state, 'error' => $e->getMessage(), 'permanent' => $state === 'failed' && str_starts_with($e->getMessage(), 'Recipient refused') && str_contains($e->getMessage(), '(5')];
        } catch (\Throwable) {
            return ['ok' => false, 'state' => 'uncertain', 'error' => 'Email acceptance is unknown.'];
        }
    }

    /** Owner only: a short test message through a target; the outcome is kept for the panel. */
    public static function test(string $target, string $to, string $by, string $role): array
    {
        if ($role !== 'owner') throw new HttpError(403, 'Tik savininkas gali siųsti bandomąjį laišką.');
        if (!preg_match('/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/', $to)) throw new HttpError(400, 'Įveskite tikrą el. pašto adresą.');
        $cfg = self::smtpFor($target);
        $at = gmdate('Y-m-d\TH:i:s\Z');
        if (!$cfg) $result = ['target' => $target, 'at' => $at, 'ok' => false, 'to' => $to, 'error' => 'Pašto paslauga dar nesukonfigūruota arba išjungta.'];
        else {
            $r = self::send($cfg, $to, 'Bandomasis laiškas', '<p>Pašto paslauga veikia (' . ($target === 'newsletter' ? 'naujienlaiškiams' : 'užsakymų laiškams') . '). Siuntė: ' . htmlspecialchars($by, ENT_QUOTES) . '.</p>');
            $result = ['target' => $target, 'at' => $at, 'ok' => $r['ok'], 'to' => $to] + ($r['ok'] ? [] : ['error' => $r['error']]);
        }
        Settings::set('engagement:mail-last-test', $result);
        // Decision D4: newsletters count as verified only after a real message went through the connection they use.
        // A test transport (automated tests) never verifies anything.
        if ($result['ok'] && $cfg && !self::$transport) Settings::set('engagement:newsletter-verified', ['fingerprint' => self::fingerprint($cfg), 'at' => $at, 'to' => $to, 'by' => $by]);
        Settings::reset();
        return $result;
    }

    private static function fingerprint(array $c): string { return hash('sha256', implode('|', [$c['host'], $c['port'], $c['user'], $c['from']])); }

    /** ['verified' => bool, 'at' => ?string]: the newsletter connection now is the one a real test went through. */
    public static function newsletterVerified(): array
    {
        $v = Settings::get('engagement:newsletter-verified');
        if (!is_array($v)) return ['verified' => false, 'at' => null];
        try { $cfg = self::smtpFor('newsletter'); } catch (\Throwable) { return ['verified' => false, 'at' => null]; } // no key or no service: not verified
        $ok = is_array($v) && $cfg && ($v['fingerprint'] ?? '') === self::fingerprint($cfg);
        return ['verified' => $ok, 'at' => $ok ? $v['at'] : null];
    }
}
