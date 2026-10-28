<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\Db;

/** Marketing e-mail campaigns on the kit's SQLite file (KIT-CRM-2). Port of adapters/sqlite/campaigns.ts. */
final class CampaignStore
{
    public Store $engine;
    public ContactStore $contacts;

    public function __construct(Store $engine, ContactStore $contacts) { $this->engine = $engine; $this->contacts = $contacts; }
    private function tenant(): string { return $this->engine->tenant; }

    private static function toCampaign(array $r): array
    {
        return ['id' => (string) $r['id'], 'subject' => (string) $r['subject'], 'body' => (string) $r['body'], 'audience' => (string) $r['audience'], 'state' => (string) $r['state'],
            'createdBy' => (string) $r['created_by'], 'createdAt' => (string) $r['created_at'], 'dryRunAt' => $r['dry_run_at'] === null ? null : (string) $r['dry_run_at'],
            'dryRunCount' => $r['dry_run_count'] === null ? null : (int) $r['dry_run_count'], 'approvedBy' => $r['approved_by'] === null ? null : (string) $r['approved_by'], 'approvedAt' => $r['approved_at'] === null ? null : (string) $r['approved_at']];
    }

    /** How many addresses are blocked from newsletters (for the owner's checklist; stored only as hashes). */
    public function suppressionCount(): int
    {
        return (int) Db::value("SELECT COUNT(DISTINCT email_hash) FROM eng_suppressions WHERE tenant_id = ? AND purpose = 'marketing_email'", [$this->tenant()]);
    }

    public function suppressedAt(string $emailNorm): ?string
    {
        $v = Db::value("SELECT MAX(at) FROM eng_suppressions WHERE tenant_id = ? AND purpose = 'marketing_email' AND email_hash = ?", [$this->tenant(), Campaigns::emailHash($emailNorm)]);
        return $v === null ? null : (string) $v;
    }

    public function suppress(string $emailNorm, string $reason, string $source, string $at): void
    {
        Db::exec("INSERT INTO eng_suppressions (tenant_id, purpose, email_hash, reason, source, at) VALUES (?, 'marketing_email', ?, ?, ?, ?) ON CONFLICT DO NOTHING", [$this->tenant(), Campaigns::emailHash($emailNorm), mb_substr($reason, 0, 40), mb_substr($source, 0, 120), $at]);
    }

    public function get(string $id): ?array
    {
        $r = Db::one('SELECT * FROM eng_campaigns WHERE id = ? AND tenant_id = ?', [$id, $this->tenant()]);
        return $r ? self::toCampaign($r) : null;
    }

    public function list(): array
    {
        return array_map(fn($r) => self::toCampaign($r) + ['sent' => (int) $r['sent'], 'failed' => (int) $r['failed']],
            Db::all("SELECT c.*, (SELECT COUNT(*) FROM eng_campaign_sends s WHERE s.campaign_id = c.id AND s.state = 'sent') AS sent, (SELECT COUNT(*) FROM eng_campaign_sends s WHERE s.campaign_id = c.id AND s.state <> 'sent') AS failed FROM eng_campaigns c WHERE c.tenant_id = ? ORDER BY c.created_at DESC", [$this->tenant()]));
    }

    /** in = subject, body, audience, by, now */
    public function create(array $in): array
    {
        $bad = Campaigns::validate($in);
        if ($bad) throw new EngagementError('invalid_campaign', implode('; ', $bad));
        $id = Units::uuid();
        Db::exec("INSERT INTO eng_campaigns (id, tenant_id, subject, body, audience, state, created_by, created_at) VALUES (?,?,?,?,?,'draft',?,?)", [$id, $this->tenant(), trim($in['subject']), trim($in['body']), $in['audience'], $in['by'], $in['now']]);
        return $this->get($id);
    }

    /** stats: contactId => [count, lastAt] */
    public function audienceRows(array $stats, array $thresholds, string $now): array
    {
        return array_map(function ($c) use ($stats, $thresholds, $now) {
            $email = $c['email_norm'] === null ? null : (string) $c['email_norm'];
            return ['contactId' => (string) $c['id'], 'emailNorm' => $email, 'emailHash' => $email ? Campaigns::emailHash($email) : null, 'consents' => $this->contacts->consents((string) $c['id']),
                'suppressedAt' => $email ? $this->suppressedAt($email) : null, 'recency' => Segments::of($stats[(string) $c['id']] ?? ['count' => 0, 'lastAt' => null], $thresholds, $now)['recency'],
                'pseudonymized' => $c['pseudonymized_at'] !== null, 'merged' => $c['merged_into'] !== null];
        }, Db::all('SELECT * FROM eng_contacts WHERE tenant_id = ?', [$this->tenant()]));
    }

    private function sentTo(string $id): array
    {
        return array_map(fn($r) => (string) $r['contact_id'], Db::all('SELECT contact_id FROM eng_campaign_sends WHERE campaign_id = ?', [$id]));
    }

    public function dryRun(string $id, array $stats, array $thresholds, string $now): array
    {
        $c = $this->get($id) ?? throw new EngagementError('unknown_campaign', 'no such campaign');
        $a = Campaigns::audience($this->audienceRows($stats, $thresholds, $now), $c['audience'], $this->sentTo($id));
        if ($c['state'] === 'draft') Db::exec('UPDATE eng_campaigns SET dry_run_at = ?, dry_run_count = ? WHERE id = ?', [$now, count($a['eligible']), $id]);
        $sample = array_map(function ($cid) { $p = $this->contacts->get($cid); return ['name' => $p['name'], 'email' => self::maskEmail((string) $p['emailNorm'])]; }, array_slice($a['eligible'], 0, 20));
        return ['count' => count($a['eligible']), 'excluded' => $a['excluded'], 'sample' => $sample];
    }

    /** in = by, role, mode, now */
    public function approve(string $id, array $in): array
    {
        return $this->engine->tx(function () use ($id, $in) {
            $c = $this->get($id);
            if (!$c) return ['ok' => false, 'refusal' => 'unknown_campaign'];
            $firstEver = !Db::one("SELECT 1 FROM eng_campaigns WHERE tenant_id = ? AND id <> ? AND state IN ('approved','sending','sent')", [$this->tenant(), $id]);
            $r = Campaigns::approve($c, $in + ['firstEver' => $firstEver]);
            if (!$r['ok']) return $r;
            Db::exec("UPDATE eng_campaigns SET state = 'approved', approved_by = ?, approved_at = ? WHERE id = ? AND state = 'draft'", [$in['by'], $in['now'], $id]);
            return ['ok' => true, 'campaign' => $this->get($id)];
        });
    }

    public function cancel(string $id, string $now): bool
    {
        return Db::exec("UPDATE eng_campaigns SET state = 'cancelled', finished_at = ? WHERE id = ? AND tenant_id = ? AND state IN ('draft','approved','sending')", [$now, $id, $this->tenant()]) === 1;
    }

    /**
     * Send the next batch; each person is checked again right before their message. in = stats, thresholds, now, limits[perRun, perDay], key,
     * send(callable(recipient, campaign) → ['ok'=>true,'receipt'=>?] | ['ok'=>false,'state'=>'failed'|'uncertain','error'=>?])
     */
    public function sendBatch(string $id, array $in): array
    {
        $c = $this->get($id) ?? throw new EngagementError('unknown_campaign', 'no such campaign');
        if ($c['state'] !== 'approved' && $c['state'] !== 'sending') throw new EngagementError('not_approved', 'only an approved campaign can be sent');
        Db::exec("UPDATE eng_campaigns SET state = 'sending' WHERE id = ? AND state = 'approved'", [$id]);
        $sentToday = (int) Db::value('SELECT COUNT(*) FROM eng_campaign_sends WHERE tenant_id = ? AND substr(at, 1, 10) = ?', [$this->tenant(), substr($in['now'], 0, 10)]);
        $waiting = Campaigns::audience($this->audienceRows($in['stats'], $in['thresholds'], $in['now']), $c['audience'], $this->sentTo($id))['eligible'];
        $n = Campaigns::batchSize(count($waiting), $sentToday, $in['limits']);
        $sent = 0; $failed = 0; $skipped = 0;
        foreach (array_slice($waiting, 0, $n) as $contactId) {
            $row = null;
            foreach ($this->audienceRows($in['stats'], $in['thresholds'], $in['now']) as $r) if ($r['contactId'] === $contactId) $row = $r;
            if (!$row || Campaigns::exclusionOf($row, $c['audience'], array_flip($this->sentTo($id)))) { $skipped++; continue; }
            $p = $this->contacts->get($contactId);
            $recipient = ['contactId' => $contactId, 'name' => $p['name'], 'email' => (string) $p['emailNorm'], 'unsubscribeToken' => Campaigns::unsubscribeToken($in['key'], $contactId, $id)];
            try { $result = ($in['send'])($recipient, $c); } catch (\Throwable $e) { $result = ['ok' => false, 'state' => 'uncertain', 'error' => $e->getMessage()]; }
            $ok = !empty($result['ok']);
            Db::exec('INSERT INTO eng_campaign_sends (campaign_id, contact_id, tenant_id, email_hash, state, detail, at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
                [$id, $contactId, $this->tenant(), Campaigns::emailHash((string) $p['emailNorm']), $ok ? 'sent' : (($result['state'] ?? 'failed') === 'uncertain' ? 'uncertain' : 'failed'), $ok ? ($result['receipt'] ?? null) : mb_substr((string) ($result['error'] ?? ''), 0, 200), $in['now']]);
            if ($ok) $sent++; else $failed++;
            if (!$ok && !empty($result['permanent'])) $this->suppress((string) $p['emailNorm'], 'bounce', 'campaign:' . $id, $in['now']);
        }
        $remaining = count(Campaigns::audience($this->audienceRows($in['stats'], $in['thresholds'], $in['now']), $c['audience'], $this->sentTo($id))['eligible']);
        if ($remaining === 0) Db::exec("UPDATE eng_campaigns SET state = 'sent', finished_at = ? WHERE id = ? AND state = 'sending'", [$in['now'], $id]);
        return ['sent' => $sent, 'failed' => $failed, 'skipped' => $skipped, 'remaining' => $remaining, 'limitedBy' => $n < count($waiting) ? ($n === $in['limits']['perRun'] ? 'per-run limit' : 'daily limit') : null];
    }

    /** The person used the link in a message: withdraw consent and suppress the address. Safe to repeat. */
    public function unsubscribe(string $token, string $key, string $now): array
    {
        $v = Campaigns::verifyUnsubscribeToken($key, $token);
        if (!$v) return ['ok' => false];
        $c = $this->contacts->resolve($v['contactId']);
        if (!$c) return ['ok' => false];
        return $this->engine->tx(function () use ($c, $v, $now) {
            $already = !$this->contacts->canContact($c['id'], 'marketing_email') && (!$c['emailNorm'] || $this->suppressedAt($c['emailNorm']) !== null);
            if ($this->contacts->canContact($c['id'], 'marketing_email')) $this->contacts->recordConsent($c['id'], 'marketing_email', 'withdrawn', ['version' => 'campaign:' . $v['campaignId'], 'source' => 'unsubscribe-link', 'at' => $now]);
            if ($c['emailNorm']) $this->suppress($c['emailNorm'], 'unsubscribe-link', 'campaign:' . $v['campaignId'], $now);
            return ['ok' => true, 'already' => $already];
        });
    }

    public static function maskEmail(string $e): string
    {
        $parts = explode('@', $e);
        return count($parts) === 2 ? mb_substr($parts[0], 0, 2) . '***@' . $parts[1] : '***';
    }
}
