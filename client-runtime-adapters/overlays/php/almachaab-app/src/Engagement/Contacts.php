<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Canonical contacts: one row per real person, however they reached the business. Pure functions only; the ContactStore
 * stores the result. Matching never merges on a guess: anything unclear goes to a review list.
 * An identity is ['id', 'emailNorm', 'phoneNorm', 'userId'].
 */
final class Contacts
{
    public static function normalizeEmail(?string $raw): ?string
    {
        $e = mb_strtolower(trim((string) $raw));
        return preg_match('/^[^@\s]+@[^@\s]+\.[^@\s]+$/u', $e) ? $e : null;
    }

    /** Digits only, Lithuanian national forms (86…, 6…) rewritten to 370…; null when too short to identify anyone. */
    public static function normalizePhone(?string $raw): ?string
    {
        $d = preg_replace('/\D/', '', (string) $raw) ?? '';
        if (str_starts_with($d, '00')) $d = substr($d, 2);
        if (strlen($d) === 9 && str_starts_with($d, '86')) $d = '370' . substr($d, 1);
        if (strlen($d) === 8 && str_starts_with($d, '6')) $d = '370' . $d;
        return strlen($d) >= 8 ? $d : null;
    }

    private static function ambiguous(array $ids, string $reason): array { return ['kind' => 'ambiguous', 'contactIds' => array_values($ids), 'reason' => $reason]; }

    /** candidate = ['email'?, 'phone'?, 'userId'?] → none | match | ambiguous */
    public static function match(array $existing, array $c): array
    {
        if (!empty($c['userId'])) {
            $u = array_values(array_filter($existing, fn($x) => $x['userId'] === $c['userId']));
            if (count($u) === 1) return ['kind' => 'match', 'contactId' => $u[0]['id'], 'by' => 'user'];
            if (count($u) > 1) return self::ambiguous(array_column($u, 'id'), 'email_shared');
        }
        $email = self::normalizeEmail($c['email'] ?? null);
        $phone = self::normalizePhone($c['phone'] ?? null);
        $byEmail = $email ? array_values(array_filter($existing, fn($x) => $x['emailNorm'] === $email)) : [];
        $byPhone = $phone ? array_values(array_filter($existing, fn($x) => $x['phoneNorm'] === $phone)) : [];
        if (count($byEmail) > 1) return self::ambiguous(array_column($byEmail, 'id'), 'email_shared');
        if (count($byEmail) === 1) {
            $other = array_values(array_filter($byPhone, fn($x) => $x['id'] !== $byEmail[0]['id']));
            if ($other && $byEmail[0]['phoneNorm'] !== $phone) return self::ambiguous([$byEmail[0]['id'], ...array_column($other, 'id')], 'email_and_phone_disagree');
            return ['kind' => 'match', 'contactId' => $byEmail[0]['id'], 'by' => 'email'];
        }
        if (count($byPhone) > 1) return self::ambiguous(array_column($byPhone, 'id'), 'phone_shared');
        if (count($byPhone) === 1) {
            $hit = $byPhone[0];
            if ($email && $hit['emailNorm'] && $hit['emailNorm'] !== $email) return self::ambiguous([$hit['id']], 'phone_belongs_to_other_email');
            return ['kind' => 'match', 'contactId' => $hit['id'], 'by' => 'phone'];
        }
        return ['kind' => 'none'];
    }

    /**
     * One contact per user, then every order matched by user, e-mail, then phone. Safe to rerun: linked orders are skipped and
     * existing contacts reused. input = users, orders, existing?, linkedOrders? (list of order ids)
     */
    public static function backfill(array $in): array
    {
        $contacts = [];
        $pool = array_map(fn($c) => ['id' => $c['id'], 'emailNorm' => $c['emailNorm'], 'phoneNorm' => $c['phoneNorm'], 'userId' => $c['userId']], $in['existing'] ?? []);
        $res = ['contacts' => [], 'userLinks' => [], 'orderLinks' => [], 'enrich' => [], 'review' => [], 'skipped' => []];
        $linked = array_flip($in['linkedOrders'] ?? []);
        $idx = function (string $id) use (&$pool) { return array_search($id, array_column($pool, 'id'), true); };
        $add = function (array $d) use (&$contacts, &$pool) {
            $ref = 'new:' . (count($contacts) + 1);
            $contacts[] = ['ref' => $ref] + $d;
            $pool[] = ['id' => $ref, 'emailNorm' => $d['emailNorm'], 'phoneNorm' => $d['phoneNorm'], 'userId' => $d['userId']];
            return $ref;
        };
        $learn = function (string $id, ?string $email, ?string $phone) use (&$pool, &$contacts, &$res, $idx) {
            $i = $idx($id);
            $ci = array_search($id, array_column($contacts, 'ref'), true);
            if ($pool[$i]['emailNorm'] === null && $email) { $pool[$i]['emailNorm'] = $email; if ($ci !== false) $contacts[$ci]['emailNorm'] = $email; else $res['enrich'][$id]['emailNorm'] = $email; }
            if ($pool[$i]['phoneNorm'] === null && $phone) { $pool[$i]['phoneNorm'] = $phone; if ($ci !== false) $contacts[$ci]['phoneNorm'] = $phone; else $res['enrich'][$id]['phoneNorm'] = $phone; }
        };
        $byDate = function (array $rows) { usort($rows, fn($a, $b) => strcmp($a['createdAt'], $b['createdAt']) ?: strcmp($a['id'], $b['id'])); return $rows; };

        foreach ($byDate($in['users']) as $u) {
            foreach ($pool as $p) if ($p['userId'] === $u['id']) { $res['userLinks'][$u['id']] = $p['id']; continue 2; }
            $email = self::normalizeEmail($u['email'] ?? null);
            $phone = self::normalizePhone($u['phone'] ?? null);
            $m = self::match(array_values(array_filter($pool, fn($p) => $p['userId'] === null)), ['email' => $u['email'] ?? null, 'phone' => $u['phone'] ?? null]);
            if ($m['kind'] === 'ambiguous') { $res['review'][] = ['source' => 'user:' . $u['id'], 'candidates' => $m['contactIds'], 'reason' => $m['reason']]; continue; }
            if ($m['kind'] === 'match') {
                $i = $idx($m['contactId']);
                $pool[$i]['userId'] = $u['id'];
                $ci = array_search($m['contactId'], array_column($contacts, 'ref'), true);
                if ($ci !== false) $contacts[$ci]['userId'] = $u['id'];
                $res['userLinks'][$u['id']] = $m['contactId'];
                $learn($m['contactId'], $email, $phone);
                continue;
            }
            $res['userLinks'][$u['id']] = $add(['name' => $u['name'], 'emailNorm' => $email, 'phoneNorm' => $phone, 'userId' => $u['id'], 'createdFrom' => 'user', 'createdAt' => $u['createdAt']]);
        }

        foreach ($byDate($in['orders']) as $o) {
            if (isset($linked[$o['id']])) continue;
            $email = self::normalizeEmail($o['email'] ?? null);
            $phone = self::normalizePhone($o['phone'] ?? null);
            if (empty($o['userId']) && !$email && !$phone) { $res['skipped'][] = ['source' => 'order:' . $o['id'], 'reason' => 'no_identifier']; continue; }
            $m = self::match($pool, ['email' => $o['email'] ?? null, 'phone' => $o['phone'] ?? null, 'userId' => $o['userId'] ?? null]);
            if ($m['kind'] === 'ambiguous') { $res['review'][] = ['source' => 'order:' . $o['id'], 'candidates' => $m['contactIds'], 'reason' => $m['reason']]; continue; }
            if ($m['kind'] === 'match') { $res['orderLinks'][$o['id']] = $m['contactId']; $learn($m['contactId'], $email, $phone); continue; }
            $res['orderLinks'][$o['id']] = $add(['name' => $o['customerName'], 'emailNorm' => $email, 'phoneNorm' => $phone, 'userId' => null, 'createdFrom' => 'order', 'createdAt' => $o['createdAt']]);
        }
        $res['contacts'] = $contacts;
        return $res;
    }

    /** Pairs of contacts that share an e-mail or phone and are therefore worth a human look. */
    public static function duplicateCandidates(array $contacts): array
    {
        $out = [];
        foreach (['email', 'phone'] as $by) {
            $groups = [];
            foreach ($contacts as $c) {
                $k = $by === 'email' ? $c['emailNorm'] : $c['phoneNorm'];
                if ($k) $groups[$k][] = $c['id'];
            }
            foreach ($groups as $ids) for ($i = 0; $i < count($ids); $i++) for ($j = $i + 1; $j < count($ids); $j++) $out[] = ['a' => $ids[$i], 'b' => $ids[$j], 'by' => $by];
        }
        return $out;
    }

    /** What to do with value programs when two customer records turn out to be the same person. Balances are never combined automatically. */
    public static function planMerge(array $survivor, array $merged): array
    {
        $programs = [];
        foreach ([...$survivor, ...$merged] as $a) $programs[$a['programId']] = true;
        $steps = [];
        foreach (array_keys($programs) as $p) {
            $s = null; foreach ($survivor as $a) if ($a['programId'] === $p) $s = $a;
            $m = null; foreach ($merged as $a) if ($a['programId'] === $p) $m = $a;
            if (!$m) { $steps[] = ['program' => $p, 'action' => 'nothing']; continue; }
            if (!$s) { $steps[] = ['program' => $p, 'action' => 'repoint', 'account' => $m['id']]; continue; }
            $value = fn($a) => $a['balance'] !== 0 || $a['held'] !== 0 || $a['debt'] !== 0;
            $history = fn($a) => $a['totals']['earned'] + $a['totals']['spent'] + $a['totals']['expired'] + abs($a['totals']['adjusted']) > 0;
            if ($value($s) && $value($m)) $steps[] = ['program' => $p, 'action' => 'decide', 'survivor' => $s['id'], 'merged' => $m['id'], 'reason' => 'both_have_value'];
            elseif ($history($s) && $history($m)) $steps[] = ['program' => $p, 'action' => 'decide', 'survivor' => $s['id'], 'merged' => $m['id'], 'reason' => 'both_have_history'];
            else $steps[] = ['program' => $p, 'action' => 'repoint', 'account' => ($value($m) || $history($m)) ? $m['id'] : $s['id']];
        }
        return $steps;
    }
}
