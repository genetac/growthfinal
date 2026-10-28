<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\Engagement\{EngagementError, Launch, Operations, Runtime, Units};
use Alma\{Auth, Db, Http, HttpError, Loyalty, MailServices, MarketingEmail};

/**
 * Engagement admin — one route for the review page (/engagement-review.html). Port of app/api/admin/engagement/route.ts.
 *   GET                   → programs, approvals waiting, open vouchers, things needing a person, liability, contacts to review
 *   POST { action, ... }  → import-config · adjust · decide · use-voucher · cancel-voucher · enrol · erase · resolve-attention
 *                           · review-resolve · merge-plan · merge-request · merge · backfill-contacts · erase-user
 *                           · tier-settings · referral-settings (owner: tiers by spend, visits or points; referral awards for both sides)
 *                           · mail-service-save · mail-service-test (owner: provider, login, password/API key, test message)
 *                           · consent-record (staff record a customer's yes/no to newsletters) · suppress-address
 *                           · member-export (owner: a person's data for an access request) · integrity (read-only ledger check)
 *                           · simulate (what an activity would earn, nothing recorded) · owner-estimates (owner: cost of one point/stamp)
 *                           · marketing-settings (owner) · campaign-create · campaign-dry-run · campaign-approve · campaign-send · campaign-cancel
 *                           · stamp-reward-name · reward-wording (owner or staff rename rewards; alcohol, tobacco, cash and draws are refused)
 * Everything is recorded with who did it. Nobody approves their own request.
 */
final class EngagementApi
{
    public static function get(): void
    {
        Auth::require('customers');
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $now = Units::now();
        $programs = array_map(function ($id) use ($engine) { $c = $engine->config($id); return ['id' => $id, 'key' => $c['key'], 'name' => $c['name'], 'status' => $c['status'], 'approvals' => $c['approvals'], 'enrolment' => $c['enrolment'], 'terms' => $c['terms']]; }, [Runtime::POINTS_PROGRAM, Runtime::STAMPS_PROGRAM]);
        $imp = Runtime::importedConfig();
        Http::ok([
            'termsVersion' => Runtime::TERMS_VERSION, 'programs' => $programs, 'boot' => Runtime::bootReport(),
            'attention' => $engine->openAttention(), 'approvals' => $engine->pendingApprovals(), 'vouchers' => $engine->openRedemptions(), 'review' => $contacts->reviewList(),
            'liability' => Launch::liability($now), 'estimates' => Launch::ownerEstimates(), 'launch' => Launch::checklist(), 'privacyLog' => Operations::privacyLog(),
            'restricted' => Runtime::restrictedSettings(), 'contacts' => count($contacts->list()),
            'config' => $imp ? ['source' => 'imported', 'version' => $imp['source']['version'], 'businessType' => $imp['businessType'], 'payloadSha256' => $imp['payloadSha256'], 'importedAt' => $imp['importedAt'], 'importedBy' => $imp['importedBy']] : ['source' => 'settings'],
            'verificationKeyConfigured' => Runtime::publicKey() !== '',
            'marketing' => ['settings' => MarketingEmail::settings(), 'campaigns' => Runtime::campaigns()->list(), 'readiness' => MarketingEmail::readiness()],
            'mail' => MailServices::view(),
            'coverage' => Runtime::kitCoverage(),
            'manual' => Runtime::manual()->list(50),
            'tiers' => ['rewardTiers' => Runtime::rewardTiers(), 'overrides' => Runtime::tiers()->overrides(50), 'settings' => Runtime::tierSettings(), 'suggested' => Runtime::importedSuggestions()['tiers'], 'ladder' => $engine->config(Runtime::POINTS_PROGRAM)['ladder'] ?? null, 'members' => Runtime::tiers()->counts()],
            'referrals' => ['settings' => Runtime::referralSettings(), 'suggested' => Runtime::importedSuggestions()['referral'], 'policy' => $engine->config(Runtime::POINTS_PROGRAM)['referral'] ?? null, 'list' => Runtime::referrals()->list(100)],
            'wording' => self::wording(),
        ]);
    }

    private static function wording(): array
    {
        $w = Runtime::rewardWording();
        $card = null;
        foreach (Runtime::engine()->config(Runtime::STAMPS_PROGRAM)['rewards'] as $r) if ($r['key'] === 'full-card') $card = $r;
        return [
            'stampRewardName' => $card['name'] ?? Runtime::DEFAULT_STAMP_REWARD, 'stampRewardOwnName' => $w['stampRewardName'], 'changedBy' => $w['by'], 'changedAt' => $w['at'],
            'rewards' => array_map(fn($r) => ['id' => $r['id'], 'name' => $r['name'], 'description' => $r['description'], 'pointsCost' => (int) $r['pointsCost'], 'active' => Db::bool($r['active']), 'source' => str_starts_with($r['id'], 'cfg-') ? 'program file' : 'kit'],
                Db::all('SELECT id, name, description, pointsCost, active FROM Reward ORDER BY sortOrder ASC, createdAt ASC')),
        ];
    }

    private static function str(array $b, string $k): string { return is_scalar($b[$k] ?? null) ? (string) $b[$k] : ''; }

    public static function post(): void
    {
        Auth::require('customers');
        $b = Http::json(true);
        $action = self::str($b, 'action');
        $engine = Runtime::engine(); $contacts = Runtime::contacts();
        $st = Auth::state();
        $actor = Auth::actor();
        $role = ($st['role'] ?? '') === 'owner' ? 'owner' : 'staff';
        $now = Units::now();
        $bad = fn(string $m, int $code = 400) => throw new HttpError($code, $m);

        try {
            switch ($action) {
                case 'import-config':
                    // Only the owner brings in a configuration; staff cannot change the rules of the program.
                    if ($role !== 'owner') $bad('Tik savininkas gali įkelti konfigūraciją.', 403);
                    $obj = json_decode(Http::rawBody(), false);
                    $r = Runtime::importConfig(json_encode($obj->envelope ?? null, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), $actor);
                    Http::ok(['ok' => true, 'replay' => $r['replay'], 'version' => $r['config']['source']['version'], 'businessType' => $r['config']['businessType']]);
                case 'adjust':
                    $contact = $contacts->get(self::str($b, 'contactId')) ?? $bad('Klientas nerastas.', 404);
                    $key = ($b['program'] ?? '') === 'stamps' ? 'stamps' : 'points';
                    $acct = null;
                    foreach ($engine->accountsOfSubject($contact['id']) as $a) if ($a['programKey'] === $key) $acct = $a;
                    if (!$acct) $bad('Klientas nedalyvauja programoje.');
                    $r = $engine->requestAdjustment($acct['id'], (int) trunc_num($b['amount'] ?? 0), self::str($b, 'reason'), $actor, $now);
                    Http::ok(['ok' => true, 'approval' => $r['approval'], 'applied' => ($r['decision']['outcome'] ?? null) === 'applied']);
                case 'decide':
                    $r = $engine->decideRequest(self::str($b, 'approvalId'), ['by' => $actor, 'approve' => ($b['approve'] ?? false) === true, 'now' => $now, 'role' => $role]);
                    if (!$r['ok']) $bad($r['refusal'], 409);
                    if ($r['approval']['subject'] === 'manual_activity' && ($m = Runtime::manual()->byApproval($r['approval']['id']))) Loyalty::afterManual($m['id']);
                    if ($r['approval']['subject'] === 'referral_release' && $r['approval']['state'] === 'approved' && $r['approval']['accountId']) {
                        Runtime::tiers()->evaluate($r['approval']['accountId'], $now);
                        foreach (Runtime::referrals()->list(500) as $x) if ($x['releaseApprovalId'] === $r['approval']['id']) foreach ($engine->accountsOfSubject($x['refereeContactId']) as $a) if ($a['programKey'] === 'points' && $a['status'] === 'active') Runtime::tiers()->evaluate($a['id'], $now);
                    }
                    Http::ok(['ok' => true, 'approval' => $r['approval'], 'applied' => ($r['decision']['outcome'] ?? null) === 'applied']);
                case 'use-voucher':
                    Http::ok(['ok' => true, 'redemption' => Loyalty::useVoucher(self::str($b, 'code'), $actor)]);
                case 'cancel-voucher':
                    Http::ok(['ok' => $engine->cancelRedemption(self::str($b, 'id'), $actor, $now)]);
                case 'enrol':
                    // Staff enrol a customer who agreed in person (for example a phone customer).
                    Http::ok(['ok' => true] + Loyalty::enrolMember(null, ['contactId' => self::str($b, 'contactId'), 'consent' => ($b['consent'] ?? false) === true, 'adultConfirmed' => ($b['adult'] ?? false) === true, 'by' => $actor]));
                case 'erase':
                    $c = $contacts->get(self::str($b, 'contactId')) ?? $bad('Klientas nerastas.', 404);
                    $r = $contacts->erase($c['id'], ['now' => $now, 'actor' => $actor]);
                    Operations::log('erase', $c['id'], $actor);
                    Http::ok(['ok' => true] + $r);
                case 'member-export':
                    Http::ok(['ok' => true, 'export' => Operations::exportMember(['contactId' => self::str($b, 'contactId'), 'email' => self::str($b, 'email')], $actor, $role)]);
                case 'integrity':
                    Http::ok(['ok' => true, 'integrity' => Operations::integrity()]);
                case 'resolve-attention':
                    Http::ok(['ok' => $engine->resolveAttention(self::str($b, 'id'), $actor, self::str($b, 'resolution') ?: 'handled', $now)]);
                case 'review-resolve':
                    $contacts->resolveReview(self::str($b, 'id'), ['by' => $actor, 'now' => $now, 'contactId' => self::str($b, 'contactId') ?: null]);
                    Http::ok(['ok' => true]);
                case 'merge-plan':
                    Http::ok(['ok' => true, 'steps' => $contacts->planMerge(self::str($b, 'survivorId'), self::str($b, 'mergedId'))]);
                case 'merge-request':
                    Http::ok(['ok' => true, 'approval' => $contacts->requestMergeApproval(self::str($b, 'survivorId'), self::str($b, 'mergedId'), ['by' => $actor, 'now' => $now, 'reason' => self::str($b, 'reason') ?: 'Same person'])]);
                case 'merge':
                    $r = $contacts->merge(self::str($b, 'survivorId'), self::str($b, 'mergedId'), ['by' => $actor, 'now' => $now, 'approvalId' => self::str($b, 'approvalId') ?: null]);
                    Http::send($r['ok'] ? 200 : 409, $r);
                case 'mail-service-save':
                    Http::ok(['ok' => true, 'mail' => MailServices::save(($b['target'] ?? '') === 'newsletter' ? 'newsletter' : 'main', is_array($b['value'] ?? null) ? $b['value'] : [], $actor, $role)]);
                case 'mail-service-test':
                    Http::ok(['ok' => true, 'test' => MailServices::test(($b['target'] ?? '') === 'newsletter' ? 'newsletter' : 'main', trim(self::str($b, 'to')), $actor, $role)]);
                case 'consent-record':
                    // A customer said yes or no in person or on the phone. Recorded as a new consent row with who wrote it down.
                    $c = $contacts->get(self::str($b, 'contactId'));
                    if (!$c || $c['mergedInto']) $bad('Klientas nerastas.', 404);
                    $state = self::str($b, 'state');
                    if (!in_array($state, ['granted', 'withdrawn'], true)) $bad('Nurodykite sutikimą arba atsisakymą.');
                    if ($state === 'granted' && !$c['emailNorm']) $bad('Šis klientas neturi el. pašto adreso.');
                    $contacts->recordConsent($c['id'], 'marketing_email', $state, ['version' => mb_substr(self::str($b, 'version') ?: 'staff-recorded', 0, 60), 'source' => 'staff:' . $actor, 'at' => $now]);
                    Http::ok(['ok' => true, 'canContact' => $contacts->canContact($c['id'], 'marketing_email')]);
                case 'suppress-address':
                    // Someone asked by phone or e-mail not to receive newsletters, or an address bounced outside the kit.
                    $email = strtolower(trim(self::str($b, 'email')));
                    if (!preg_match('/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/', $email)) $bad('Įveskite tikrą el. pašto adresą.');
                    Runtime::campaigns()->suppress($email, mb_substr(self::str($b, 'reason') ?: 'staff', 0, 40), 'staff:' . $actor, $now);
                    Http::ok(['ok' => true]);
                case 'simulate':
                    Http::ok(['ok' => true, 'simulation' => Launch::simulate(is_array($b['value'] ?? null) ? $b['value'] : [])]);
                case 'owner-estimates':
                    Http::ok(['ok' => true, 'estimates' => Launch::setOwnerEstimates(is_array($b['value'] ?? null) ? $b['value'] : [], $actor, $role)]);
                case 'marketing-settings':
                    $v = is_array($b['value'] ?? null) ? $b['value'] : [];
                    Http::ok(['ok' => true, 'settings' => MarketingEmail::setSettings($v, $actor, $role)]);
                case 'campaign-create':
                    Http::ok(['ok' => true, 'campaign' => Runtime::campaigns()->create(['subject' => self::str($b, 'subject'), 'body' => self::str($b, 'body'), 'audience' => self::str($b, 'audience') ?: 'all', 'by' => $actor, 'now' => $now])]);
                case 'campaign-dry-run':
                    Http::ok(['ok' => true] + Runtime::campaigns()->dryRun(self::str($b, 'id'), MarketingEmail::contactStats(), Runtime::segmentThresholds(), $now));
                case 'campaign-approve':
                    $mode = $engine->config(Runtime::POINTS_PROGRAM)['approvals']['mode'];
                    $r = Runtime::campaigns()->approve(self::str($b, 'id'), ['by' => $actor, 'role' => $role, 'mode' => $mode, 'now' => $now]);
                    if (!$r['ok']) $bad($r['refusal'], 409);
                    Http::ok($r);
                case 'campaign-send':
                    Http::ok(['ok' => true] + MarketingEmail::sendBatch(self::str($b, 'id'), $now));
                case 'campaign-cancel':
                    Http::ok(['ok' => Runtime::campaigns()->cancel(self::str($b, 'id'), $now)]);
                case 'stamp-reward-name':
                    $name = is_string($b['name'] ?? null) && trim($b['name']) !== '' ? $b['name'] : null;
                    Runtime::setStampRewardName($name, $actor);
                    Http::ok(['ok' => true, 'stampRewardName' => $name]);
                case 'reward-wording':
                    $name = trim(self::str($b, 'name'));
                    $desc = is_string($b['description'] ?? null) ? mb_substr(trim($b['description']), 0, 300) : null;
                    $problem = Runtime::rewardNameProblem($name) ?? ($desc !== null && mb_strlen($desc) >= 2 ? Runtime::rewardNameProblem(mb_substr($desc, 0, 80)) : null);
                    if ($problem) $bad($problem);
                    $id = self::str($b, 'rewardId');
                    if (!Db::one('SELECT id FROM Reward WHERE id = ?', [$id])) $bad('Prizas nerastas.', 404);
                    Db::exec('UPDATE Reward SET name = ?' . ($desc !== null ? ', description = ?' : '') . ' WHERE id = ?', $desc !== null ? [$name, $desc, $id] : [$name, $id]);
                    Http::ok(['ok' => true, 'reward' => ['id' => $id, 'name' => $name, 'description' => $desc], 'by' => $actor]);
                case 'contact-search':
                    Http::ok(['ok' => true, 'contacts' => Loyalty::findContacts(mb_substr(self::str($b, 'q'), 0, 80))]);
                case 'activity-preview':
                    Http::ok(['ok' => true, 'preview' => Loyalty::previewActivity(is_array($b['value'] ?? null) ? $b['value'] : [], $actor)]);
                case 'activity-record':
                    Http::ok(['ok' => true] + Loyalty::recordActivity(is_array($b['value'] ?? null) ? $b['value'] : [], $actor));
                case 'activity-correct':
                    Http::ok(['ok' => true] + Loyalty::correctActivity(self::str($b, 'id'), self::str($b, 'reason'), $actor));
                case 'order-refund':
                    Http::ok(['ok' => true, 'refund' => Loyalty::refundOrder(self::str($b, 'orderId'), (float) ($b['amountEuro'] ?? 0), mb_substr(self::str($b, 'reference'), 0, 120), $actor)]);
                case 'order-explain':
                    Http::ok(['ok' => true, 'explanation' => Loyalty::explainOrder(self::str($b, 'orderId'))]);
                case 'reward-tier':
                    Http::ok(['ok' => true, 'rewardTiers' => Runtime::setRewardTier(self::str($b, 'rewardId'), !empty($b['tier']) ? (string) $b['tier'] : null, $role)]);
                case 'tier-override-request':
                    $c = $contacts->get(self::str($b, 'contactId'));
                    $acct = null; if ($c) foreach ($engine->accountsOfSubject($c['id']) as $a) if ($a['programKey'] === 'points') $acct = $a;
                    if (!$acct) $bad('Klientas nedalyvauja programoje.');
                    Http::ok(['ok' => true] + Runtime::tiers()->requestOverride($acct['id'], self::str($b, 'tier'), self::str($b, 'until'), self::str($b, 'reason'), $actor, $now));
                case 'tier-override-cancel':
                    Http::ok(['ok' => Runtime::tiers()->cancelOverride(self::str($b, 'id'), $actor, $now)]);
                case 'referral-release-request':
                    $r = Runtime::referrals()->requestRelease(self::str($b, 'id'), $actor, self::str($b, 'reason'), $now);
                    $msg = ['unknown_referral' => 'Rekomendacija nerasta.', 'not_blocked' => 'Ši rekomendacija neužblokuota.', 'never_releasable' => 'Rekomendacijos sau pačiam atblokuoti negalima.', 'not_allowed_by_policy' => 'Programos taisyklės neleidžia atblokuoti tokios rekomendacijos.', 'referrals_off' => 'Rekomendacijos išjungtos.'];
                    if (!$r['ok']) $bad($msg[$r['refusal']] ?? $r['refusal'], 409);
                    Http::ok($r);
                case 'referral-cancel':
                    Http::ok(['ok' => Runtime::referrals()->cancel(self::str($b, 'id'), $actor, self::str($b, 'reason'), $now)]);
                case 'tier-settings':
                    Http::ok(['ok' => true, 'settings' => Runtime::saveTierSettings(is_array($b['value'] ?? null) ? $b['value'] : [], $actor, $role)]);
                case 'referral-settings':
                    Http::ok(['ok' => true, 'settings' => Runtime::saveReferralSettings(is_array($b['value'] ?? null) ? $b['value'] : [], $actor, $role)]);
                case 'backfill-contacts':
                    Http::ok(['ok' => true] + Runtime::backfillContactsFromKit());
                case 'erase-user':
                    $c = Loyalty::contactForUser(self::str($b, 'userId'));
                    Http::ok(['ok' => true] + $contacts->erase($c['id'], ['now' => $now, 'actor' => $actor]));
            }
        } catch (EngagementError $e) {
            throw new HttpError($e->errorCode === 'config_refused' ? 422 : 400, $e->getMessage());
        }
        $bad('unknown-action');
    }
}

/** Number → integer toward zero (JavaScript Math.trunc(Number(x))); non-numbers become 0. */
function trunc_num(mixed $v): int|float { return is_numeric($v) ? (int) $v : 0; }
