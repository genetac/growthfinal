<?php
declare(strict_types=1);

namespace Alma\Api;

use Alma\Engagement\{EngagementError, Runtime, Units};
use Alma\{Auth, Db, Http, HttpError, Loyalty};

/**
 * Engagement admin — one route for the review page (/engagement-review.html). Port of app/api/admin/engagement/route.ts.
 *   GET                   → programs, approvals waiting, open vouchers, things needing a person, liability, contacts to review
 *   POST { action, ... }  → import-config · adjust · decide · use-voucher · cancel-voucher · enrol · erase · resolve-attention
 *                           · review-resolve · merge-plan · merge-request · merge · backfill-contacts · erase-user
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
            'liability' => ['points' => $engine->liabilityReport(Runtime::POINTS_PROGRAM, $now), 'stamps' => $engine->liabilityReport(Runtime::STAMPS_PROGRAM, $now)],
            'restricted' => Runtime::restrictedSettings(), 'contacts' => count($contacts->list()),
            'config' => $imp ? ['source' => 'imported', 'version' => $imp['source']['version'], 'businessType' => $imp['businessType'], 'payloadSha256' => $imp['payloadSha256'], 'importedAt' => $imp['importedAt'], 'importedBy' => $imp['importedBy']] : ['source' => 'settings'],
            'verificationKeyConfigured' => Runtime::publicKey() !== '',
        ]);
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
                    Http::ok(['ok' => true] + $contacts->erase($c['id'], ['now' => $now, 'actor' => $actor]));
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
