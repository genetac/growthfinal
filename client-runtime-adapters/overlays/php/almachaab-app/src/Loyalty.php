<?php
declare(strict_types=1);

namespace Alma;

use Alma\Engagement\{Consent, EngagementError, Runtime, Segments, Units};

/**
 * Loyalty — points and a stamp card, kept in the engagement ledger (the eng_* tables of the kit database).
 * Port of src/lib/loyalty.ts, fulfill.ts and crm.ts of the Node kit.
 *
 * The old LoyaltyProfile / LoyaltyTransaction / RewardRedemption tables are read once at first boot, carried over exactly, and then
 * left untouched. Points have no cash value, cannot be transferred and are redeemed only here. Alcohol and tobacco never earn: only the
 * eligible part of an order counts. A member opens an account by consenting and confirming they are 18 or older. A voucher sets the
 * points aside; staff using the code spends them; an unused voucher returns the points by itself.
 */
final class Loyalty
{
    public const DEFAULTS = Runtime::LOYALTY_DEFAULTS;

    public static function config(): array { return Runtime::loyaltySettings(); }

    public static function setConfig(array $patch): array
    {
        $m = array_merge(self::config(), $patch);
        $m['pointsPerEuro'] = max(0, min(100, round((float) $m['pointsPerEuro'] * 100) / 100));
        $m['stampGoal'] = max(1, min(100, (int) floor((float) $m['stampGoal']) ?: 8));
        $m['welcomeBonus'] = max(0, min(10000, (int) floor((float) $m['welcomeBonus'])));
        if (floor($m['pointsPerEuro']) == $m['pointsPerEuro']) $m['pointsPerEuro'] = (int) $m['pointsPerEuro'];
        Settings::set('loyalty', $m);
        Runtime::refreshPrograms();
        return $m;
    }

    private static function now(): string { return Units::now(); }

    /** The contact standing for a signed-in user. Created on first use. */
    public static function contactForUser(string $userId): array
    {
        $contacts = Runtime::contacts();
        $known = $contacts->forUser($userId);
        if ($known) return $known;
        $u = Db::one('SELECT id, email, name, phone FROM "User" WHERE id = ?', [$userId]) ?? throw new HttpError(404, 'Klientas nerastas.');
        $r = $contacts->ensure(['name' => $u['name'], 'email' => $u['email'], 'phone' => $u['phone'], 'userId' => $userId, 'createdFrom' => 'user', 'now' => self::now()]);
        if (isset($r['review'])) throw new HttpError(409, 'Kontaktą reikia patikrinti administratoriui.');
        return $r['contact'];
    }

    /** Makes sure the person is known; it does not enrol them. */
    public static function profile(string $userId): array
    {
        $c = self::contactForUser($userId);
        return ['id' => $c['id'], 'userId' => $userId];
    }

    private static function accountsOf(string $contactId): array
    {
        $out = ['points' => null, 'stamps' => null];
        foreach (Runtime::engine()->accountsOfSubject($contactId) as $a) if (array_key_exists($a['programKey'], $out)) $out[$a['programKey']] = $a;
        return $out;
    }

    /** Open the member's accounts after they consent and confirm they are an adult. Idempotent. 'by' is set when staff enrol someone in person. */
    public static function enrolMember(?string $userId, array $in): array
    {
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        if (empty($in['consent'])) throw new HttpError(400, 'Reikia sutikimo dalyvauti lojalumo programoje.');
        if (empty($in['adultConfirmed'])) throw new HttpError(400, 'Dalyvauti gali tik pilnamečiai (18+). Vaiko vardu registruojasi tėvai ar globėjai.');
        $contact = !empty($in['contactId']) ? $contacts->get((string) $in['contactId']) : ($userId ? self::contactForUser($userId) : null);
        if (!$contact || $contact['mergedInto']) throw new HttpError(404, 'Klientas nerastas.');
        $now = self::now();
        $opts = ['consentVersion' => Runtime::TERMS_VERSION, 'adultConfirmedAt' => $now, 'now' => $now, 'source' => !empty($in['by']) ? 'staff:' . $in['by'] : 'member-page'];
        $before = self::accountsOf($contact['id']);
        try {
            $points = $contacts->enrol(Runtime::POINTS_PROGRAM, $contact['id'], $opts);
            $stamps = $contacts->enrol(Runtime::STAMPS_PROGRAM, $contact['id'], $opts);
        } catch (EngagementError $e) { throw new HttpError(400, $e->getMessage()); }
        $cfg = self::config();
        if (!$before['points'] && $cfg['enabled'] && (int) $cfg['welcomeBonus'] > 0) {
            $engine->run($points['id'], ['type' => 'earn', 'key' => 'welcome:' . $points['id'], 'amount' => (int) $cfg['welcomeBonus'], 'sourceType' => 'welcome', 'sourceId' => $contact['id'], 'note' => 'Sveikinimo dovana'], $now);
        }
        // A friend's code. A wrong or blocked code never stops the enrolment; the member is told what happened.
        $referral = null;
        $code = trim((string) ($in['referralCode'] ?? ''));
        if ($code !== '') {
            $r = Runtime::referrals()->join(mb_substr($code, 0, 32), $contact['id'], $now);
            $referral = $r['ok'] ? ['ok' => true, 'state' => $r['referral']['state']] : ['ok' => false, 'refusal' => $r['refusal']];
        }
        return ['contactId' => $contact['id'], 'pointsAccountId' => $points['id'], 'stampsAccountId' => $stamps['id'], 'referral' => $referral];
    }

    /** One-time welcome bonus. It is granted when the member enrols; for members already enrolled this is a no-op. */
    public static function welcomeBonus(string $userId): ?int
    {
        $cfg = self::config();
        if (!$cfg['enabled'] || (int) $cfg['welcomeBonus'] <= 0) return null;
        $c = self::contactForUser($userId);
        $points = self::accountsOf($c['id'])['points'];
        if (!$points || $points['status'] !== 'active') return null;
        $d = Runtime::engine()->run($points['id'], ['type' => 'earn', 'key' => 'welcome:' . $points['id'], 'amount' => (int) $cfg['welcomeBonus'], 'sourceType' => 'welcome', 'sourceId' => $c['id'], 'note' => 'Sveikinimo dovana']);
        return $d['outcome'] === 'applied' ? (int) $cfg['welcomeBonus'] : null;
    }

    /** Award points and a stamp for an order, once. Works for guests too, if their contact was enrolled by staff. */
    public static function awardForOrder(array $order): ?array
    {
        $cfg = self::config();
        if (!$cfg['enabled']) return null;
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $contact = $contacts->forLink('order', $order['id']) ?? (!empty($order['userId']) ? $contacts->forUser($order['userId']) : null);
        if (!$contact && !empty($order['userId'])) $contact = self::contactForUser($order['userId']);
        if (!$contact && (!empty($order['email']) || !empty($order['phone']))) {
            $r = $contacts->ensure(['name' => $order['customerName'] ?? '', 'email' => $order['email'] ?? null, 'phone' => $order['phone'] ?? null, 'createdFrom' => 'order', 'now' => self::now()]);
            if (isset($r['contact'])) $contact = $r['contact'];
        }
        if (!$contact) return null;
        Db::exec("INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?, 'order', ?, ?) ON CONFLICT DO NOTHING", [$engine->tenant, $order['id'], $contact['id']]);
        $accounts = self::accountsOf($contact['id']);
        $activity = Runtime::activityFromOrder($order);
        $points = 0; $stamps = 0;
        foreach ([[$accounts['points'], 'points'], [$accounts['stamps'], 'stamps']] as [$acct, $kind]) {
            if (!$acct || $acct['status'] !== 'active') continue;
            foreach ($engine->record($acct['id'], $activity, self::now()) as $d) {
                if ($d['outcome'] !== 'applied') continue;
                foreach ($d['entries'] as $e) if ($e['kind'] === 'earn') { if ($kind === 'points') $points += $e['delta']; else $stamps += $e['delta']; }
            }
        }
        // Tiers and referrals look at the same activity: the tier is recomputed, a referral pays on the first qualifying order.
        $now = self::now();
        if ($accounts['points'] && $accounts['points']['status'] === 'active') { $points += Runtime::tiers()->boost($accounts['points']['id'], $activity, $now); Runtime::tiers()->evaluate($accounts['points']['id'], $now); }
        foreach (Runtime::referrals()->onActivity($contact['id'], $activity, $now) as $paid) Runtime::tiers()->evaluate($paid['referrerAccountId'], $now);
        return $points > 0 || $stamps > 0 ? ['points' => $points, 'stamps' => $stamps] : null;
    }

    /** Award for a stored order and tell the member's devices. Loyalty must never break the order flow. */
    public static function awardFor(string $orderId): ?array
    {
        try {
            $o = Db::one('SELECT * FROM "Order" WHERE id = ?', [$orderId]);
            if (!$o || !self::config()['enabled']) return null;
            $award = self::awardForOrder($o);
            if ($award && $award['points'] > 0 && !empty($o['userId'])) {
                Push::toUser($o['userId'], ['title' => '＋ ' . $award['points'] . ' lojalumo taškų ✓', 'body' => 'Užsakymas #' . $o['number'] . ' — jau turite taškų prizams /mano puslapyje.', 'tag' => 'alma-loyalty', 'url' => '/mano']);
            }
            return $award;
        } catch (\Throwable) {
            return null;
        }
    }

    /** An order was cancelled or refunded: take back what it earned. Whatever cannot be taken back is raised for the owner. */
    public static function reverseForOrder(string $orderId, string $actor = 'system'): array
    {
        $engine = Runtime::engine(); $now = self::now();
        $r = $engine->reverseSource('orders', $orderId, $now, $actor);
        $r['referralsReversed'] = Runtime::referrals()->onReversed('orders', $orderId, $now, $actor);
        $c = Runtime::contacts()->forLink('order', $orderId);
        $acct = $c ? self::accountsOf($c['id'])['points'] : null;
        if ($acct && $acct['status'] === 'active') Runtime::tiers()->evaluate($acct['id'], $now);
        return $r;
    }

    /** Staff record a refund of part or all of an order; the matching share of points is taken back (see refundOrder in the Node kit). */
    public static function refundOrder(string $orderId, float $amountEuro, string $reference, string $by): array
    {
        $o = Db::one('SELECT * FROM "Order" WHERE id = ?', [$orderId]);
        if (!$o) throw new HttpError(404, 'Užsakymas nerastas.');
        $amount = (int) round($amountEuro * 100); $total = (int) round((float) $o['total'] * 100);
        if ($amount <= 0) throw new HttpError(400, 'Įveskite grąžinamą sumą.');
        if ($amount > $total) throw new HttpError(400, 'Grąžinama suma negali viršyti užsakymo sumos.');
        if (trim($reference) === '') throw new HttpError(400, 'Įveskite grąžinimo numerį ar pastabą.');
        $engine = Runtime::engine(); $now = self::now();
        try { $r = $engine->refundSource(['sourceType' => 'orders', 'sourceId' => $orderId, 'refundKey' => $reference, 'amountMinor' => $amount, 'totalMinor' => $total, 'by' => $by, 'now' => $now]); }
        catch (EngagementError $e) { throw new HttpError(400, $e->getMessage()); }
        $r['referralsReversed'] = $r['full'] ? Runtime::referrals()->onReversed('orders', $orderId, $now, $by) : 0;
        $c = Runtime::contacts()->forLink('order', $orderId);
        $acct = $c ? self::accountsOf($c['id'])['points'] : null;
        if ($acct && $acct['status'] === 'active') Runtime::tiers()->evaluate($acct['id'], $now);
        return $r;
    }

    /** What an order earned and why. */
    public static function explainOrder(string $orderId): array
    {
        $o = Db::one('SELECT * FROM "Order" WHERE id = ?', [$orderId]);
        if (!$o) throw new HttpError(404, 'Užsakymas nerastas.');
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $contact = $contacts->forLink('order', $orderId) ?? (!empty($o['userId']) ? $contacts->forUser($o['userId']) : null);
        $enrolled = $contact ? count($engine->accountsOfSubject($contact['id'])) > 0 : false;
        $el = Runtime::eligibleFor($o);
        $reasons = [];
        if (!self::config()['enabled']) $reasons[] = 'Lojalumo programa išjungta.';
        if (!$contact) $reasons[] = 'Užsakymas nesusietas su klientu (nėra paskyros, el. pašto ar telefono).';
        elseif (!$enrolled) $reasons[] = 'Klientas nedalyvauja lojalumo programoje.';
        if ($el['restrictedSeen']) $reasons[] = 'Alkoholis ir tabakas taškų neuždirba: skaičiuojama tik tinkama dalis.';
        if (!$el['readable']) $reasons[] = 'Užsakymo prekių nepavyko perskaityti, todėl niekas neuždirbta.';
        if ($o['paymentStatus'] !== 'paid' && $o['status'] !== 'completed') $reasons[] = 'Užsakymas dar neapmokėtas ir neįvykdytas.';
        return ['orderId' => $orderId, 'number' => $o['number'], 'totalMinor' => (int) round((float) $o['total'] * 100), 'eligibleMinor' => $el['eligibleMinor'], 'contactId' => $contact['id'] ?? null, 'enrolled' => $enrolled, 'reasons' => $reasons] + $engine->explainSource('orders', $orderId);
    }

    // ---------- activities staff record by hand ----------

    private const MANUAL_REFUSALS = [
        'unknown_kind' => 'Nežinoma veikla.', 'reference_required' => 'Įveskite kvito, rezervacijos ar darbo numerį.', 'bad_date' => 'Netinkama data.', 'future_date' => 'Data negali būti ateityje.',
        'too_old' => 'Galima įrašyti tik paskutinių 90 dienų veiklą.', 'bad_amount' => 'Įveskite sumą, už kurią galima kaupti (be alkoholio ir tabako).', 'not_member' => 'Klientas nedalyvauja lojalumo programoje.',
        'duplicate_reference' => 'Ši veikla su tuo pačiu numeriu jau įrašyta.', 'already_recorded_automatically' => 'Šis užsakymas jau įrašytas automatiškai.', 'nothing_to_earn' => 'Pagal programos taisykles ši veikla nieko neuždirba.',
    ];

    private static function manualInput(array $i, string $by): array
    {
        $kind = (string) ($i['kind'] ?? '');
        if (!\Alma\Engagement\Coverage::offered(Runtime::kitCoverage(), "activity:$kind:manual")) throw new HttpError(400, 'Šios veiklos rankiniu būdu įrašyti negalima: žr. „Ko reikia iš paslaugų teikėjo“.');
        $ref = trim((string) ($i['reference'] ?? ''));
        if ($kind === 'purchase' && $ref !== '' && Db::value('SELECT 1 FROM "Order" WHERE number = ?', [$ref])) throw new HttpError(400, self::MANUAL_REFUSALS['already_recorded_automatically']);
        $amt = $i['amountEuro'] ?? null;
        return ['contactId' => (string) ($i['contactId'] ?? ''), 'kind' => $kind, 'reference' => $ref, 'occurredAt' => (string) ($i['occurredAt'] ?? ''), 'amountMinor' => $amt === null || $amt === '' ? null : (int) round((float) $amt * 100),
            'note' => isset($i['note']) ? (string) $i['note'] : null, 'by' => $by, 'now' => self::now()];
    }

    public static function previewActivity(array $i, string $by): array
    {
        $r = Runtime::manual()->preview(self::manualInput($i, $by));
        if (!$r['ok']) throw new HttpError(400, self::MANUAL_REFUSALS[$r['refusal']] ?? $r['refusal']);
        return $r;
    }

    public static function recordActivity(array $i, string $by): array
    {
        $r = Runtime::manual()->record(self::manualInput($i, $by));
        if (!$r['ok']) throw new HttpError(400, self::MANUAL_REFUSALS[$r['refusal']] ?? $r['refusal']);
        if ($r['row']['state'] === 'recorded') self::afterManual($r['row']['id']);
        return ['row' => $r['row'], 'approval' => $r['approval'], 'earned' => $r['earned']];
    }

    public static function afterManual(string $id): void
    {
        $row = Runtime::manual()->get($id);
        if (!$row || $row['state'] !== 'recorded') return;
        $now = self::now();
        $act = ['id' => $row['reference'], 'kind' => $row['kind'], 'source' => 'staff-' . $row['kind'], 'eligibleAmountMinor' => $row['amountMinor'], 'amountMinor' => $row['amountMinor']];
        $points = self::accountsOf($row['contactId'])['points'];
        if ($points && $points['status'] === 'active') { Runtime::tiers()->boost($points['id'], $act, $now); Runtime::tiers()->evaluate($points['id'], $now); }
        foreach (Runtime::referrals()->onActivity($row['contactId'], $act, $now) as $paid) Runtime::tiers()->evaluate($paid['referrerAccountId'], $now);
    }

    public static function correctActivity(string $id, string $reason, string $by): array
    {
        try { $r = Runtime::manual()->correct($id, $by, $reason, self::now()); } catch (EngagementError $e) { throw new HttpError(400, $e->getMessage()); }
        $row = Runtime::manual()->get($id);
        $points = $row ? self::accountsOf($row['contactId'])['points'] : null;
        if ($points && $points['status'] === 'active') Runtime::tiers()->evaluate($points['id'], self::now());
        return $r;
    }

    public static function findContacts(string $q): array
    {
        $needle = mb_strtolower(trim($q)); $digits = preg_replace('/\D/', '', $needle);
        if (mb_strlen($needle) < 2) return [];
        $out = [];
        foreach (Runtime::contacts()->list() as $c) {
            $hit = str_contains(mb_strtolower($c['name']), $needle) || str_contains((string) $c['emailNorm'], $needle) || (strlen($digits) >= 4 && str_contains((string) $c['phoneNorm'], $digits));
            if (!$hit) continue;
            $out[] = ['id' => $c['id'], 'name' => $c['name'], 'email' => $c['emailNorm'] ? preg_replace('/^(.{2}).*(@.*)$/', '$1***$2', $c['emailNorm']) : null, 'phoneEnd' => $c['phoneNorm'] ? substr($c['phoneNorm'], -3) : null,
                'member' => (bool) array_filter(Runtime::engine()->accountsOfSubject($c['id']), fn($a) => $a['status'] === 'active')];
            if (count($out) >= 20) break;
        }
        return $out;
    }

    // ---------- rewards ----------

    private static function mirrorReward(string $rewardId): string
    {
        $r = Db::one('SELECT * FROM Reward WHERE id = ?', [$rewardId]);
        if (!$r) throw new HttpError(400, 'Šis prizas nebegalioja.');
        $rs = Runtime::restrictedSettings();
        if (Runtime::looksRestricted($r['name'], '', $rs) || Runtime::looksRestricted((string) $r['description'], '', $rs)) throw new HttpError(400, 'Alkoholio ir tabako gaminiai negali būti prizais.');
        $key = substr(preg_replace('/[^a-z0-9_-]/', '-', strtolower('r-' . $r['id'])), 0, 48);
        $ladder = Runtime::engine()->config(Runtime::POINTS_PROGRAM)['ladder'] ?? null;
        $minTier = !empty($ladder['benefits']['tierRewards']) ? (Runtime::rewardTiers()[$r['id']] ?? null) : null;
        Runtime::engine()->upsertReward(Runtime::POINTS_PROGRAM, ['key' => $key, 'name' => $r['name'], 'cost' => max(1, (int) $r['pointsCost']), 'status' => Db::bool($r['active']) && (int) $r['pointsCost'] > 0 ? 'active' : 'paused', 'minTier' => $minTier]);
        return $key;
    }

    public static function statusOf(string $s): string
    {
        return match ($s) { 'held' => 'issued', 'fulfilled' => 'used', 'lapsed' => 'expired', 'awaiting_approval', 'requested' => 'pending', default => 'cancelled' };
    }

    private static function voucherOut(array $red): array
    {
        return ['id' => $red['id'], 'code' => $red['reference'] ?? '', 'status' => self::statusOf($red['state']), 'pointsSpent' => $red['cost'], 'pendingApproval' => $red['state'] === 'awaiting_approval'];
    }

    /** Spend points on a reward → a voucher code. */
    public static function redeem(string $userId, string $rewardId, ?string $key = null): array
    {
        $cfg = self::config();
        if (!$cfg['enabled']) throw new HttpError(400, 'Lojalumo programa šiuo metu neaktyvi.');
        $reward = Db::one('SELECT * FROM Reward WHERE id = ?', [$rewardId]);
        if (!$reward || !Db::bool($reward['active'])) throw new HttpError(400, 'Šis prizas nebegalioja.');
        $contact = self::contactForUser($userId);
        $points = self::accountsOf($contact['id'])['points'];
        if (!$points) throw new HttpError(400, 'Pirmiausia prisijunkite prie lojalumo programos.');
        if ($points['status'] !== 'active') throw new HttpError(400, 'Jūsų lojalumo paskyra šiuo metu neaktyvi.');
        $rewardKey = self::mirrorReward($rewardId);
        $r = Runtime::engine()->redeem(['accountId' => $points['id'], 'rewardKey' => $rewardKey, 'key' => $key ?? 'web:' . Units::uuid(), 'by' => $userId, 'now' => self::now(), 'voucherMinutes' => Runtime::VOUCHER_MINUTES, 'codePrefix' => Runtime::CODE_PREFIX]);
        if (!$r['ok']) {
            throw new HttpError(400, match ($r['refusal']) {
                'insufficient_value' => 'Trūksta taškų — reikia ' . (int) $reward['pointsCost'] . '.',
                'out_of_stock' => 'Šio prizo nebeliko.',
                'member_limit_reached' => 'Šį prizą jau iškeitėte maksimalų kartų skaičių.',
                'tier_required' => 'Šis prizas skirtas aukštesnio lygio nariams.',
                default => 'Šio prizo iškeisti negalima.',
            });
        }
        return self::voucherOut($r['redemption']);
    }

    /** Redeem a full stamp card. */
    public static function redeemStampCard(string $userId, ?string $key = null): array
    {
        if (!self::config()['enabled']) throw new HttpError(400, 'Lojalumo programa šiuo metu neaktyvi.');
        $contact = self::contactForUser($userId);
        $stamps = self::accountsOf($contact['id'])['stamps'];
        if (!$stamps || $stamps['status'] !== 'active') throw new HttpError(400, 'Pirmiausia prisijunkite prie lojalumo programos.');
        $r = Runtime::engine()->redeem(['accountId' => $stamps['id'], 'rewardKey' => 'full-card', 'key' => $key ?? 'web:' . Units::uuid(), 'by' => $userId, 'now' => self::now(), 'voucherMinutes' => Runtime::VOUCHER_MINUTES, 'codePrefix' => Runtime::CODE_PREFIX]);
        if (!$r['ok']) throw new HttpError(400, $r['refusal'] === 'insufficient_value' ? 'Kortelė dar neužpildyta.' : 'Kortelės iškeisti negalima.');
        return self::voucherOut($r['redemption']);
    }

    /** Staff mark a shown voucher as used: the points that were set aside are now spent. */
    public static function useVoucher(string $code, string $by = 'staff'): array
    {
        $r = Runtime::engine()->useVoucher($code, $by, self::now());
        if (!$r['ok']) throw new HttpError(400, $r['refusal'] === 'expired' ? 'Kuponas nebegalioja.' : 'Kuponas nerastas arba jau panaudotas.');
        return ['code' => $r['redemption']['reference'] ?? $code, 'status' => 'used', 'id' => $r['redemption']['id']];
    }

    // ---------- the member's own view ----------

    public static function memberView(string $userId): array
    {
        $cfg = array_merge(self::config(), Runtime::displayRates());
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $contact = self::contactForUser($userId);
        $acc = self::accountsOf($contact['id']);
        $points = $acc['points']; $stamps = $acc['stamps'];
        $hist = $points ? $engine->history($points['id']) : null;
        $rewards = Db::all('SELECT * FROM Reward WHERE active = 1 AND pointsCost > 0 ORDER BY pointsCost ASC, createdAt ASC');
        $restricted = Runtime::restrictedSettings();
        $spendable = $points ? $points['balance'] - $points['held'] : 0;
        $rows = [...($points ? $engine->redemptionsOf($points['id']) : []), ...($stamps ? $engine->redemptionsOf($stamps['id']) : [])];
        $nameOf = fn(string $rid) => (string) (Db::value('SELECT name FROM eng_rewards WHERE id = ?', [$rid]) ?? 'Prizas');
        $consent = Consent::current($contacts->consents($contact['id']));
        $enrolled = $points !== null;
        $stampGoal = (int) $cfg['stampGoal'];
        $nowIso = self::now();
        $tier = $points && $points['status'] === 'active' ? Runtime::tiers()->evaluate($points['id'], $nowIso) : null;
        $unit = fn(string $basis, int $v) => $basis === 'spend_minor' ? preg_replace('/\.00$/', '', number_format($v / 100, 2, '.', '')) . ' €' : ($basis === 'visits' ? "$v apsilank." : "$v tšk.");
        $rewardTierMap = Runtime::rewardTiers();
        $refPolicy = Runtime::referrals()->policy(Runtime::POINTS_PROGRAM);
        $refCode = $points && $refPolicy ? Runtime::referrals()->codeFor($points['id'], $nowIso, Runtime::CODE_PREFIX) : null;
        return [
            'tier' => $tier ? ['name' => $tier['tier']['name'] ?? null, 'next' => $tier['next'] ? ['name' => $tier['next']['tier']['name'], 'missing' => $unit($tier['ladder']['basis'], (int) $tier['next']['missing'])] : null,
                'pendingName' => $tier['pending'] ? ($tier['pending']['tier']['name'] ?? 'be lygio') : null, 'pendingAt' => $tier['pending']['at'] ?? null, 'periodEndsAt' => $tier['periodEndsAt'],
                'overrideUntil' => $tier['override']['until'] ?? null, 'boostPct' => !empty($tier['ladder']['benefits']['boost']) ? (int) ($tier['tier']['boostPct'] ?? 0) : 0,
                'levels' => array_map(fn($t) => ['name' => $t['name'], 'needs' => $unit($tier['ladder']['basis'], (int) $t['threshold']), 'boostPct' => !empty($tier['ladder']['benefits']['boost']) ? (int) ($t['boostPct'] ?? 0) : 0, 'thankYou' => !empty($tier['ladder']['benefits']['thankYou']) ? (int) ($t['thankYou'] ?? 0) : 0], $tier['ladder']['tiers'])] : null,
            'referral' => $refPolicy && $refCode ? ['code' => $refCode, 'referrerAward' => (int) $refPolicy['referrerAward'], 'refereeAward' => (int) $refPolicy['refereeAward'], 'minEuro' => $refPolicy['minAmountMinor'] / 100,
                'made' => array_map(fn($r) => ['state' => $r['state'], 'at' => $r['issuedAt']], Runtime::referrals()->madeBy($points['id']))] : null,
            'referralOpen' => (bool) $refPolicy,
            'enabled' => (bool) $cfg['enabled'], 'stampGoal' => $stampGoal, 'stampRewardName' => $cfg['stampRewardName'], 'pointsPerEuro' => $cfg['pointsPerEuro'],
            'enrolled' => $enrolled, 'needsEnrolment' => (bool) $cfg['enabled'] && !$enrolled, 'needsReconfirm' => (bool) $cfg['enabled'] && $enrolled && !isset($consent['loyalty']),
            'termsVersion' => Runtime::TERMS_VERSION,
            'terms' => 'Taškai neturi piniginės vertės, jų negalima perleisti kitam asmeniui ar išsimokėti pinigais; juos galima iškeisti tik šioje įmonėje. Alkoholis ir tabakas taškų neuždirba ir nėra prizai.',
            'profile' => $enrolled ? ['points' => $spendable, 'held' => $points['held'], 'lifetimePoints' => $points['totals']['earned'], 'stamps' => $stamps ? min($stamps['balance'], $stampGoal) : 0,
                'stampCardReady' => $stamps ? $stamps['balance'] - $stamps['held'] >= $stampGoal : false, 'totalStamps' => $stamps['totals']['earned'] ?? 0] : null,
            'rewards' => array_values(array_map(function ($r) use ($spendable, $tier, $rewardTierMap) {
                    $need = null;
                    if (!empty($tier['ladder']['benefits']['tierRewards']) && isset($rewardTierMap[$r['id']])) foreach ($tier['ladder']['tiers'] as $t) if ($t['key'] === $rewardTierMap[$r['id']]) $need = $t;
                    $ok = !$need || (int) ($tier['tier']['rank'] ?? -1) >= (int) $need['rank'];
                    return ['id' => $r['id'], 'name' => $r['name'], 'description' => $r['description'], 'pointsCost' => (int) $r['pointsCost'], 'affordable' => $spendable >= (int) $r['pointsCost'] && $ok, 'minTierName' => $need['name'] ?? null, 'lockedReason' => $ok ? null : "Nuo lygio „{$need['name']}“"];
                },
                array_filter($rewards, fn($r) => !Runtime::looksRestricted($r['name'], '', $restricted) && !Runtime::looksRestricted((string) $r['description'], '', $restricted)))),
            'redemptions' => array_map(fn($r) => ['id' => $r['id'], 'code' => $r['reference'], 'status' => self::statusOf($r['state']), 'pointsSpent' => $r['cost'], 'rewardName' => $nameOf($r['rewardId']), 'createdAt' => $r['at'], 'usedAt' => $r['state'] === 'fulfilled' ? $r['settledAt'] : null], array_slice($rows, 0, 20)),
            'transactions' => array_map(fn($e) => ['id' => $e['id'], 'type' => $e['kind'] === 'spend' ? 'redeem' : $e['kind'], 'points' => $e['delta'], 'note' => $e['note'] ?? '', 'createdAt' => $e['at']], array_slice(array_reverse($hist['entries'] ?? []), 0, 20)),
        ];
    }

    /** Erase a member's loyalty data (their own request, or the owner acting on it). Safe to repeat. */
    public static function eraseMember(string $userId, string $actor): array
    {
        $c = self::contactForUser($userId);
        return Runtime::contacts()->erase($c['id'], ['now' => self::now(), 'actor' => $actor]);
    }

    // ---------- fulfill.ts ----------

    /** Single "paid" funnel (here: cash/card at the venue, marked by staff). Idempotent. */
    public static function markPaid(string $orderId, string $method, string $ref): array
    {
        $result = Db::tx(function () use ($orderId,$method,$ref) {
            $o=Db::one('SELECT * FROM "Order" WHERE id=?',[$orderId]);
            if (!$o) return ['ok'=>false];
            if ($o['paymentStatus']==='paid') return ['ok'=>true,'alreadyPaid'=>true];
            if ($o['status']==='cancelled') throw new HttpError(409,'Payment arrived after cancellation. Reconcile stock and payment.');
            $next=in_array($o['status'],['new','awaiting'],true)?'confirmed':$o['status'];
            Db::update('Order',$orderId,['paymentStatus'=>'paid','paymentMethod'=>$method,'paymentRef'=>mb_substr($ref,0,200),'paidAt'=>Db::now(),'status'=>$next,'updatedAt'=>Db::now()]);
            Outbox::enqueue('paid',$orderId);
            Outbox::enqueue('outcome-paid',$orderId);
            return ['ok'=>true,'number'=>$o['number'],'trackToken'=>$o['trackToken'],'status'=>$next];
        });
        Http::defer(fn()=>Outbox::drain(5)); return $result;
    }

    // ---------- crm.ts ----------

    /** Dormant customers: no order for $days days. A person is a push target only while their `push` consent is still granted. */
    public static function dormant(int $days): array
    {
        $now = Db::now();
        $cutoff = $now - max(1, $days) * 86400000;
        $contacts = Runtime::contacts();
        $last = [];
        foreach (Db::all('SELECT userId, MAX(createdAt) m FROM "Order" WHERE userId IS NOT NULL GROUP BY userId') as $r) $last[$r['userId']] = Db::ms($r['m']);
        $push = array_flip(array_column(Db::all("SELECT DISTINCT userId FROM PushSubscription WHERE audience = 'customer' AND userId IS NOT NULL"), 'userId'));
        $points = [];
        foreach (Db::all("SELECT c.user_id AS user_id, a.balance - a.held AS spendable FROM eng_accounts a JOIN eng_contacts c ON c.id = a.subject_id WHERE a.program_id = 'prog-points' AND c.user_id IS NOT NULL AND a.status <> 'closed'") as $r) $points[$r['user_id']] = (int) $r['spendable'];
        $thresholds = Runtime::segmentThresholds();
        $link = array_column(Db::all("SELECT source_id, contact_id FROM eng_contact_links WHERE source_type = 'order'"), 'contact_id', 'source_id');
        $stats = [];
        foreach (Db::all('SELECT id, createdAt FROM "Order" WHERE status <> \'cancelled\'') as $o) {
            $cid = $link[$o['id']] ?? null;
            if (!$cid) continue;
            $at = Db::iso($o['createdAt']);
            $s = $stats[$cid] ?? ['count' => 0, 'lastAt' => null];
            $s['count']++;
            if (!$s['lastAt'] || $at > $s['lastAt']) $s['lastAt'] = $at;
            $stats[$cid] = $s;
        }
        $out = [];
        foreach (Db::all('SELECT id, name, email, createdAt FROM "User"') as $u) {
            $l = $last[$u['id']] ?? null;
            if ($l !== null && $l >= $cutoff) continue;
            $anchor = $l ?? Db::ms($u['createdAt']);
            if ($anchor !== null && $anchor > $cutoff) continue;
            $contact = $contacts->forUser($u['id']);
            if ($contact && $contact['pseudonymized']) continue;
            $out[] = [
                'userId' => $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'lastOrderAt' => $l !== null ? Db::iso($l) : null,
                'daysSilent' => (int) floor(($now - (int) $anchor) / 86400000),
                'hasPush' => isset($push[$u['id']]) && $contact && $contacts->canContact($contact['id'], 'push'),
                'segment' => $contact ? Segments::of($stats[$contact['id']] ?? ['count' => 0, 'lastAt' => null], $thresholds, self::now()) : null,
                'points' => $points[$u['id']] ?? 0,
            ];
        }
        usort($out, fn($a, $b) => $b['daysSilent'] <=> $a['daysSilent']);
        return $out;
    }

    public const WINBACK_MESSAGE = 'Jau kurį laiką nesimatėm — jūsų mėgstami Libano skoniai vis dar kvepia Alma Chaab virtuvėje. Užsisakykite atsiėmimui internetu ir grįžkite paragauti!';

    public static function winBack(array $opts): array
    {
        if (empty(Json::obj(Settings::get('loyalty'))['enabled'])) throw new HttpError(500, 'Lojalumo / CRM pilotas dar neįjungtas. Pirmiausia suderinkite taisykles ir sutikimus.');
        if (($opts['sendEmail'] ?? true) !== false) throw new HttpError(500, 'Reklaminiai laiškai išjungti, kol neįgyvendintas ir nepatikrintas atskiras el. pašto sutikimų bei atsisakymo procesas.');
        $days = max(1, min(365, (int) ($opts['days'] ?? 14)));
        $message = mb_substr((string) (($opts['message'] ?? '') ?: self::WINBACK_MESSAGE), 0, 600);
        $pushSent = 0;
        $recipients = [];
        $dormant = self::dormant($days);
        foreach ($dormant as $c) {
            $did = false;
            if (($opts['sendPush'] ?? true) !== false && $c['hasPush']) {
                $r = Push::toUser($c['userId'], ['title' => 'Seniai matėmės Alma Chaab? ✦', 'body' => mb_substr($message, 0, 140), 'tag' => 'alma-winback', 'url' => '/mano']);
                if ($r['sent'] > 0) {
                    $pushSent++;
                    $did = true;
                }
            }
            if ($did) $recipients[] = ['name' => $c['name'], 'email' => $c['email'], 'push' => true, 'emailed' => false];
        }
        $result = ['targeted' => count($dormant), 'pushSent' => $pushSent, 'emailsSent' => 0, 'recipients' => $recipients];
        Settings::set('crmLastRun', ['at' => Db::isoNow(), 'days' => $days, 'targeted' => $result['targeted'], 'pushSent' => $pushSent, 'emailsSent' => 0]);
        return $result;
    }
}
