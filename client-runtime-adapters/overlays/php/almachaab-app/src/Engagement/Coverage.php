<?php
declare(strict_types=1);

namespace Alma\Engagement;

/**
 * Coverage map (v1): per business type and feature, ready / owner_setup / provider_work / not_offered. Anything unknown is
 * provider_work. Port of packages/engagement-core/src/coverage.ts; replayed against the golden vectors.
 */
final class Coverage
{
    public const VERSION = 1;
    public const INTAKE_KINDS = ['purchase', 'booking', 'visit', 'job', 'membership'];
    public const PROGRAM_FEATURES = ['customers', 'points', 'stamps', 'tiers', 'tier_boost', 'tier_rewards', 'tier_thank_you', 'referrals', 'newsletters', 'member_page'];
    private const LABEL = ['purchase' => 'purchases', 'booking' => 'completed bookings', 'visit' => 'visits', 'job' => 'completed jobs', 'membership' => 'membership payments'];

    public static function features(): array
    {
        $out = self::PROGRAM_FEATURES;
        foreach (self::INTAKE_KINDS as $k) { $out[] = "activity:$k:automatic"; $out[] = "activity:$k:manual"; }
        return $out;
    }

    private static function entry(string $feature, string $status, string $reason, array $o = []): array
    {
        $e = ['feature' => $feature, 'status' => $status, 'reason' => $reason, 'prerequisites' => $o['prerequisites'] ?? [], 'setup' => $o['setup'] ?? null, 'providerTask' => $o['providerTask'] ?? null, 'price' => $o['price'] ?? null];
        if (array_key_exists('inTemplate', $o)) $e['inTemplate'] = $o['inTemplate'];
        return $e;
    }

    private static function unknown(string $feature, string $why): array
    {
        return self::entry($feature, 'provider_work', $why, ['providerTask' => "Check and describe \"$feature\" for this client before offering it.", 'price' => 'custom quote']);
    }

    public static function templateKinds(string $type): array
    {
        $kinds = [];
        foreach (Program::blueprintFor($type)['programs'] as $p) foreach ($p['rules'] as $r) $kinds[$r['kind']] = true;
        if ($type === 'health') { $kinds['booking'] = true; $kinds['visit'] = true; }
        return array_values(array_filter(self::INTAKE_KINDS, fn($k) => isset($kinds[$k])));
    }

    /** input: businessType, capabilities?, programs?, regulatedConfirmation?, newsletterVerified?, fileCoverageVersion?, providerTasks? */
    public static function forInput(array $in): array
    {
        $type = (string) $in['businessType'];
        $kitKnown = array_key_exists('capabilities', $in) && $in['capabilities'] !== null;
        $caps = array_flip($in['capabilities'] ?? []);
        $out = [];
        $done = function (array $entries) use ($in, $type): array {
            $tasks = [];
            foreach ($entries as $e) if ($e['status'] === 'provider_work' && $e['providerTask']) $tasks[] = ['feature' => $e['feature'], 'task' => $e['providerTask'], 'price' => $e['price']];
            foreach ($in['providerTasks'] ?? [] as $t) {
                $dup = false; foreach ($tasks as $x) if ($x['feature'] === $t['feature'] && $x['task'] === $t['task']) $dup = true;
                if (!$dup) $tasks[] = $t;
            }
            return ['version' => self::VERSION, 'businessType' => $type, 'entries' => $entries, 'providerTasks' => $tasks];
        };
        if (in_array($type, Program::NO_BLUEPRINT_SECTORS, true)) {
            foreach (self::features() as $f) $out[] = $f === 'customers' ? self::entry($f, 'ready', 'Customer records are kept for every business.') : self::entry($f, 'not_offered', "Sector \"$type\" has no loyalty or marketing programs: an operator reviews the business first.");
            return $done($out);
        }
        if (!in_array($type, Program::BUSINESS_TYPES, true)) {
            foreach (self::features() as $f) $out[] = self::unknown($f, "Business type \"$type\" is not in coverage map v" . self::VERSION . '.');
            return $done($out);
        }
        $fv = $in['fileCoverageVersion'] ?? null;
        if ($fv !== null && $fv > self::VERSION) {
            foreach (self::features() as $f) $out[] = self::unknown($f, "The program file was written for coverage map v$fv; this kit knows v" . self::VERSION . '. Update the kit.');
            return $done($out);
        }
        $health = $type === 'health';
        $confirmed = !$health || !empty($in['regulatedConfirmation']['confirmedBy'] ?? null);
        $general = $type === 'general';
        $tpl = array_flip(self::templateKinds($type));
        $capOr = fn(string $c) => $kitKnown ? isset($caps[$c]) : null;
        $quote = 'custom quote';

        $intake = [];
        foreach (self::INTAKE_KINDS as $k) {
            $auto = "activity:$k:automatic"; $manual = "activity:$k:manual"; $inT = isset($tpl[$k]); $label = self::LABEL[$k];
            if ($k === 'purchase' && $type === 'restaurant') {
                $has = $capOr('orders');
                $intake[$auto] = $has === false ? self::entry($auto, 'provider_work', 'This kit has no order flow.', ['providerTask' => "Add an order flow or connect the client's ordering system.", 'price' => $quote, 'inTemplate' => $inT])
                    : self::entry($auto, 'owner_setup', 'Paid online orders earn automatically; alcohol and tobacco never earn.', ['setup' => 'Switch loyalty on in the admin panel.', 'inTemplate' => $inT, 'prerequisites' => $has === null ? ['A kit with the order flow (Node or PHP restaurant kit)'] : []]);
            } else {
                $intake[$auto] = self::entry($auto, 'provider_work', "Automatic recording of $label needs a connection to the client's own system.", ['providerTask' => "Connect the client's " . ($k === 'purchase' ? 'sales or ordering' : $k) . " system so $label are recorded automatically, once each.", 'price' => $quote, 'inTemplate' => $inT]);
            }
            $m = $capOr('manual_activity');
            $intake[$manual] = $m === true
                ? self::entry($manual, 'owner_setup', "Staff record $label by hand in the admin panel; each reference earns once.", ['setup' => 'Switch loyalty on and choose which activities count.', 'inTemplate' => $inT])
                : self::entry($manual, 'provider_work', $m === null ? "Staff recording of $label depends on the kit version." : "This kit version cannot record $label by hand yet.", ['providerTask' => 'Install a kit version with staff activity recording.', 'price' => null, 'inTemplate' => $inT]);
        }
        $anyIntake = false;
        foreach ($intake as $e) if (in_array($e['status'], ['owner_setup', 'ready'], true)) $anyIntake = true;
        $healthOff = fn(string $f) => self::entry($f, 'not_offered', "Health programs stay off until the client's own adviser has confirmed in writing.", ['prerequisites' => ['Recorded adviser confirmation (who, role, date, scope)']]);
        $gate = function (string $f, callable $base) use ($health, $confirmed, $general, $anyIntake, $quote, $healthOff): array {
            if ($health && !$confirmed) return $healthOff($f);
            if ($general) return self::entry($f, 'provider_work', 'Any other business: rules are set and quoted per business.', ['providerTask' => 'Agree the program rules with the client and record them in a blueprint.', 'price' => $quote]);
            if (!$anyIntake) return self::entry($f, 'provider_work', 'Nothing can be recorded for this business yet, so nothing can earn.', ['providerTask' => 'Make at least one activity recordable (staff recording or a connection).', 'price' => null]);
            return $base();
        };
        foreach (self::features() as $f) {
            if (str_starts_with($f, 'activity:')) {
                $out[] = $health && !$confirmed ? self::entry($f, 'not_offered', "Health programs stay off until the client's own adviser has confirmed in writing.") : ($intake[$f] ?? self::unknown($f, 'unknown activity'));
                continue;
            }
            switch ($f) {
                case 'customers': $out[] = self::entry($f, 'ready', 'Customer records are built from accounts and orders, with consent and erasure.'); break;
                case 'points': case 'stamps':
                    $out[] = $gate($f, fn() => self::entry($f, 'owner_setup', $f === 'points' ? 'Points from the activities this business records.' : 'A stamp card next to points.', ['setup' => 'Switch loyalty on in the admin panel.'])); break;
                case 'tiers':
                    $out[] = $gate($f, fn() => self::entry($f, 'owner_setup', 'Up to 4 levels by spend, visits or points; off until the owner switches them on.', ['setup' => 'Admin panel → Member tiers.'])); break;
                case 'tier_boost': case 'tier_rewards': case 'tier_thank_you':
                    $has = $capOr('tier_benefits');
                    $out[] = $gate($f, fn() => $has === true ? self::entry($f, 'owner_setup', 'A separate switch per benefit.', ['setup' => 'Admin panel → Member tiers → benefits.', 'prerequisites' => ['Tiers switched on']])
                        : self::entry($f, 'provider_work', $has === null ? 'Tier benefits depend on the kit version.' : 'This kit version has tiers as a status only.', ['providerTask' => 'Install a kit version with tier benefits.']));
                    break;
                case 'referrals':
                    $out[] = $gate($f, fn() => self::entry($f, 'owner_setup', $type === 'restaurant' || $type === 'nonprofit' ? 'Off by default for this business type; the owner may switch it on.' : 'Off until the owner switches it on, even when the program file suggests it.', ['setup' => 'Admin panel → Refer a friend.'])); break;
                case 'newsletters':
                    $out[] = !empty($in['newsletterVerified'])
                        ? self::entry($f, 'ready', "A real test message with the owner's own mail provider succeeded.")
                        : self::entry($f, 'owner_setup', "Never labelled ready before a real test message with the owner's own provider (decision D4).", ['setup' => 'Admin panel → Mail service: connect the provider and send a test; then Newsletter e-mails.', 'prerequisites' => ['Working mail service', 'Sender name and postal address']]);
                    break;
                case 'member_page':
                    $parts = array_map($capOr, ['member_page_tiers', 'member_page_referrals', 'member_page_newsletter']);
                    $all = !in_array(false, $parts, true) && !in_array(null, $parts, true);
                    $out[] = $all ? self::entry($f, 'owner_setup', 'Members see points, stamps, tier, referral code and the newsletter switch once loyalty is on.', ['setup' => 'Switch loyalty on.'])
                        : self::entry($f, 'provider_work', in_array(null, $parts, true) ? 'What members see depends on the kit.' : "This kit's member page does not show every feature yet.", ['providerTask' => 'Install a kit whose member page shows tier, referral code and newsletter switch.']);
                    break;
                default: $out[] = self::unknown($f, 'unknown feature');
            }
        }
        $extra = [];
        foreach ($in['programs'] ?? [] as $p) foreach ($p['rules'] ?? [] as $r) {
            if (($r['status'] ?? '') !== 'active' || !in_array($r['kind'], self::INTAKE_KINDS, true)) continue;
            $k = $r['kind'];
            $ok = in_array($intake["activity:$k:automatic"]['status'], ['owner_setup', 'ready'], true) || in_array($intake["activity:$k:manual"]['status'], ['owner_setup', 'ready'], true);
            if (!$ok) $extra[] = ['feature' => "activity:$k", 'task' => "Program \"{$p['key']}\" rule \"{$r['id']}\" earns on " . self::LABEL[$k] . ', which this kit cannot record yet.', 'price' => null];
        }
        $res = $done($out);
        foreach ($extra as $x) { $dup = false; foreach ($res['providerTasks'] as $y) if ($y['task'] === $x['task']) $dup = true; if (!$dup) $res['providerTasks'][] = $x; }
        return $res;
    }

    public static function statusOf(array $c, string $feature): string
    {
        foreach ($c['entries'] as $e) if ($e['feature'] === $feature) return $e['status'];
        return 'provider_work';
    }

    public static function offered(array $c, string $feature): bool { return in_array(self::statusOf($c, $feature), ['ready', 'owner_setup'], true); }
}
