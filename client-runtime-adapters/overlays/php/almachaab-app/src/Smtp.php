<?php
declare(strict_types=1);

namespace Alma;

/**
 * Minimal SMTP client (no Composer dependencies): implicit TLS (port 465) or
 * STARTTLS (587), AUTH LOGIN, one HTML message per call. Enough for order
 * notifications through the hosting mailbox (Getspace) or Gmail.
 */
final class SmtpFailure extends \RuntimeException { public function __construct(public string $deliveryState,string $message){parent::__construct($message);} }

final class Smtp
{
    /** @var resource|null */
    private $s = null;
    private string $log = '';
    private bool $submitted = false;

    public function __construct(private string $host, private int $port, private bool $secure, private string $user, private string $pass, private int $timeout = 15)
    {
    }

    private function read(): string
    {
        $out = '';
        while (($line = fgets($this->s, 1024)) !== false) {
            $out .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') break;
        }
        if ($out === '') throw new SmtpFailure($this->submitted?'uncertain':'pending','SMTP acceptance response unavailable');
        return $out;
    }

    private function cmd(string $line, array $expect, bool $secret = false): string
    {
        fwrite($this->s, $line . "\r\n");
        $res = $this->read();
        $this->log .= ($secret ? '***' : $line) . ' → ' . trim($res) . "\n";
        $code=(int)substr($res,0,3);
        if (!in_array($code, $expect, true)) throw new SmtpFailure($code>=400&&$code<500?'pending':($code>=500&&$code<600?'failed':($this->submitted?'uncertain':'failed')),'SMTP did not accept delivery ('.$code.')');
        return $res;
    }

    /** extraHeaders: name => value, for List-Unsubscribe on marketing mail. Names and values are checked for line breaks. */
    public function send(string $fromEmail, string $fromName, string $to, string $subject, string $html, array $extraHeaders = []): array
    {
        $this->submitted = false;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $this->host]]);
        $remote = ($this->secure ? 'ssl://' : 'tcp://') . $this->host . ':' . $this->port;
        $s = @stream_socket_client($remote, $errno, $err, $this->timeout, STREAM_CLIENT_CONNECT, $ctx);
        if (!$s) throw new SmtpFailure('pending','Email connection failed before delivery');
        $this->s = $s;
        stream_set_timeout($s, $this->timeout);
        try {
            $greeting = $this->read();
            if ((int) substr($greeting, 0, 3) !== 220) throw new \RuntimeException('SMTP: ' . trim($greeting));
            $helo = preg_replace('/[^A-Za-z0-9.-]/', '', (string) parse_url(Config::siteUrl(), PHP_URL_HOST)) ?: 'localhost';
            $ehlo = $this->cmd('EHLO ' . $helo, [250]);
            if (!$this->secure) {
                if (stripos($ehlo, 'STARTTLS') === false) throw new \RuntimeException('SMTP: serveris nepalaiko STARTTLS');
                $this->cmd('STARTTLS', [220]);
                if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) throw new \RuntimeException('SMTP: TLS nepavyko');
                $this->cmd('EHLO ' . $helo, [250]);
            }
            $this->cmd('AUTH LOGIN', [334]);
            $this->cmd(base64_encode($this->user), [334], true);
            $this->cmd(base64_encode($this->pass), [235], true);
            $this->cmd('MAIL FROM:<' . self::addr($fromEmail) . '>', [250]);
            try { $this->cmd('RCPT TO:<' . self::addr($to) . '>', [250, 251]); }
            catch (SmtpFailure $e) { throw new SmtpFailure($e->deliveryState, 'Recipient refused: ' . $e->getMessage()); }
            $this->cmd('DATA', [354]);
            $domain = substr(strrchr($fromEmail, '@') ?: '@localhost', 1);
            $messageId = '<'.bin2hex(random_bytes(12)).'@'.$domain.'>';
            $headers = [
                'Date: ' . date(DATE_RFC2822),
                'From: ' . self::encodeHeader($fromName) . ' <' . self::addr($fromEmail) . '>',
                'To: <' . self::addr($to) . '>',
                'Subject: ' . self::encodeHeader($subject),
                'Message-ID: '.$messageId,
                'MIME-Version: 1.0',
                'Content-Type: text/html; charset=UTF-8',
                'Content-Transfer-Encoding: base64',
            ];
            foreach ($extraHeaders as $name => $value) {
                if (!preg_match('/^[A-Za-z][A-Za-z0-9-]{0,60}$/', (string) $name) || preg_match('/[\r\n]/', (string) $value)) throw new SmtpFailure('failed', 'Invalid message header');
                $headers[] = $name . ': ' . $value;
            }
            $body = implode("\r\n", $headers) . "\r\n\r\n" . rtrim(chunk_split(base64_encode($html), 76, "\r\n")) . "\r\n.";
            $this->submitted = true;
            $this->cmd($body, [250]);
            // SMTP acceptance is already known; a lost QUIT response cannot undo it.
            try { $this->cmd('QUIT', [221, 250]); } catch (\Throwable) {}
            return ['receiptId'=>$messageId];
        } catch (SmtpFailure $error) {
            throw $error;
        } catch (\Throwable) {
            throw new SmtpFailure($this->submitted?'uncertain':'failed','Email configuration or secure transport failed.');
        } finally {
            fclose($s);
            $this->s = null;
        }
    }

    /** Header-injection guard: an address can never carry CR/LF or angle brackets. */
    private static function addr(string $a): string
    {
        $a = trim($a);
        if (!filter_var($a, FILTER_VALIDATE_EMAIL)) throw new \RuntimeException('SMTP: netinkamas adresas');
        return $a;
    }

    private static function encodeHeader(string $s): string
    {
        $s = str_replace(["\r", "\n"], ' ', $s);
        return preg_match('/[^\x20-\x7e]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
    }
}
