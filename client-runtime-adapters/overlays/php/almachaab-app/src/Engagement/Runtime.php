<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\{Config, Db, Settings};

/**
 * The customer value engine inside the PHP kit. Same tables, same decisions as the Node kit; unlike the Node kit it lives in the kit's
 * own SQLite file (PHP has no Prisma to drop its tables). Port of src/lib/engagement-runtime.ts and engagement-config.ts.
 */
final class Runtime
{
    public const POINTS_PROGRAM = 'prog-points';
    public const STAMPS_PROGRAM = 'prog-stamps';
    public const TERMS_VERSION = 'terms-1';
    public const CODE_PREFIX = 'ALMA';
    public const VOUCHER_MINUTES = 30 * 24 * 60;
    public const LOYALTY_DEFAULTS = ['enabled' => false, 'pointsPerEuro' => 1, 'stampGoal' => 8, 'welcomeBonus' => 0];
    private const DEFAULT_KEYWORDS = [
        'alus', 'alaus', 'alų', 'vynas', 'vyno', 'vyną', 'degtinė', 'degtinės', 'viskis', 'viskio', 'konjakas', 'likeris', 'romas', 'džinas', 'tekila', 'šampanas', 'prosecco', 'cava', 'sidras',
        'alkoholis', 'alkoholinis', 'alkoholiniai', 'cigaretės', 'cigaras', 'tabakas', 'šiša', 'arakas',
        'wine', 'beer', 'whisky', 'whiskey', 'vodka', 'rum', 'gin', 'tequila', 'cider', 'champagne', 'liqueur', 'spirits', 'tobacco', 'cigarette', 'cigar', 'hookah', 'shisha', 'arak', 'arrack', 'lager',
    ];

    private static ?Store $engine = null;
    private static ?ContactStore $contacts = null;
    private static ?CampaignStore $campaigns = null;
    private static ?TierStore $tiers = null;
    private static ?ReferralStore $referrals = null;
    private static ?ManualActivityStore $manual = null;
    private static bool $booting = false;
    private static bool $ready = false;

    public static function reset(): void { self::$engine = null; self::$contacts = null; self::$campaigns = null; self::$tiers = null; self::$referrals = null; self::$manual = null; self::$ready = false; self::$booting = false; }

    /** The store. Stores that settle their own approval subjects (manual activities) are attached first, so a decision always reaches them. */
    public static function engine(): Store { self::boot(); self::$manual ??= new ManualActivityStore(self::$engine); self::$tiers ??= new TierStore(self::$engine); self::$referrals ??= new ReferralStore(self::$engine); return self::$engine; }
    public static function contacts(): ContactStore { self::boot(); return self::$contacts; }
    public static function campaigns(): CampaignStore { self::boot(); return self::$campaigns ??= new CampaignStore(self::$engine, self::$contacts); }
    public static function tiers(): TierStore { self::boot(); return self::$tiers ??= new TierStore(self::$engine); }
    public static function referrals(): ReferralStore { self::boot(); return self::$referrals ??= new ReferralStore(self::$engine); }
    public static function manual(): ManualActivityStore { self::boot(); return self::$manual ??= new ManualActivityStore(self::$engine); }

    private static function open(): void
    {
        if (self::$engine) return;
        self::$engine = new Store((string) Config::get('business_id', 'kit'));
        self::$engine->migrate();
        self::$contacts = new ContactStore(self::$engine);
    }

    private static function boot(): void
    {
        self::open();
        if (self::$ready || self::$booting) return;
        self::$booting = true;
        try {
            self::bootConfigFile();
            self::syncPrograms();
            self::bootMigration();
            self::$ready = true;
        } finally { self::$booting = false; }
    }

    public static function loyaltySettings(): array
    {
        $saved = Settings::get('loyalty');
        return array_merge(self::LOYALTY_DEFAULTS, is_array($saved) ? $saved : []);
    }

    public static function importedConfig(): ?array
    {
        $c = Settings::get('engagement:config');
        return is_array($c) && $c ? $c : null;
    }

    /** Programs as the owner configured them: a signed imported blueprint if there is one, otherwise the loyalty settings. */
    public static function desiredPrograms(): array
    {
        $imported = self::importedConfig();
        $find = function (string $key) use ($imported) { foreach ($imported['programs'] ?? [] as $p) if (($p['key'] ?? null) === $key) return $p; return null; };
        $cfg = self::loyaltySettings();
        $bp = Program::blueprintFor('restaurant', ['mode' => 'solo']);
        $points = $find('points') ?? $bp['programs'][0];
        $stamps = $find('stamps') ?? $bp['programs'][1];
        if (!$find('points')) {
            $r = Units::rateFromDecimal((float) $cfg['pointsPerEuro']);
            $points['rules'] = $cfg['pointsPerEuro'] > 0 ? [['id' => 'purchase-spend', 'version' => 1, 'status' => 'active', 'kind' => 'purchase', 'when' => [], 'award' => ['type' => 'rate', 'amount' => $r['points'], 'perMinor' => $r['perMinor']], 'maxPerActivity' => 100000]] : [];
            $points['approvals'] = Program::approvalsFromEuro($points, ['mode' => $points['approvals']['mode']]);
            $points['enrolment']['termsVersion'] = self::TERMS_VERSION;
        }
        if (!$find('stamps')) {
            $stamps['rewards'] = [['key' => 'full-card', 'name' => self::DEFAULT_STAMP_REWARD, 'cost' => max(1, (int) $cfg['stampGoal']), 'stock' => null, 'perMemberLimit' => null, 'fulfilment' => 'counter', 'approvalAbove' => null]];
            $stamps['approvals'] = Program::approvalsFromEuro($stamps, ['mode' => $stamps['approvals']['mode']]);
            $stamps['enrolment']['termsVersion'] = self::TERMS_VERSION;
        }
        // Decision D7: tiers and referrals run only as the owner switched them on here; an imported ladder or referral policy is a
        // suggestion in the admin panel. A feature the coverage map does not offer for this business stays off.
        $cov = Coverage::forInput(self::coverageBase());
        $tierSet = self::tierSettings();
        $ben = $tierSet['benefits'] ?? [];
        $tierSet['benefits'] = ['boost' => !empty($ben['boost']) && Coverage::offered($cov, 'tier_boost'), 'tierRewards' => !empty($ben['tierRewards']) && Coverage::offered($cov, 'tier_rewards'), 'thankYou' => !empty($ben['thankYou']) && Coverage::offered($cov, 'tier_thank_you')];
        $points['ladder'] = $tierSet['enabled'] && Coverage::offered($cov, 'tiers') ? self::ladderFrom($tierSet) : null;
        $refSet = self::referralSettings();
        $points['referral'] = $refSet['enabled'] && Coverage::offered($cov, 'referrals') ? self::referralPolicyFrom($refSet) : null;
        // The business's own wording for the full-card reward wins over the imported or default name; the price does not change.
        $own = self::rewardWording()['stampRewardName'];
        if ($own) $stamps['rewards'] = array_map(fn($r) => $r['key'] === 'full-card' ? ['name' => $own] + $r : $r, $stamps['rewards']);
        return ['points' => $points, 'stamps' => $stamps];
    }

    // ---- tiers (VALUE-TIERS-3) and referrals (VALUE-REFER-4), set by the owner; thresholds in euros, visits or points ----

    public const TIER_DEFAULTS = ['enabled' => false, 'basis' => 'spend', 'windowDays' => 365, 'downgrade' => 'period_end', 'periodMonths' => 12, 'tiers' => [['name' => 'Sidabrinis', 'threshold' => 100], ['name' => 'Auksinis', 'threshold' => 300]], 'benefits' => ['boost' => false, 'tierRewards' => false, 'thankYou' => false], 'setBy' => null, 'setAt' => null];
    public const REFERRAL_DEFAULTS = ['enabled' => false, 'referrerAward' => 50, 'refereeAward' => 20, 'minEuro' => 10, 'lapseDays' => 60, 'releasable' => ['same_email', 'same_phone', 'same_household'], 'setBy' => null, 'setAt' => null];
    private const BASIS = ['spend' => 'spend_minor', 'visits' => 'visits', 'points' => 'value_earned'];

    public static function tierSettings(): array { $v = Settings::get('engagement:tiers'); return array_merge(self::TIER_DEFAULTS, is_array($v) ? $v : []); }
    public static function referralSettings(): array { $v = Settings::get('engagement:referral'); return array_merge(self::REFERRAL_DEFAULTS, is_array($v) ? $v : []); }

    public static function ladderFrom(array $s): array
    {
        $tiers = [];
        foreach (array_values($s['tiers']) as $i => $t) {
            $row = ['key' => 'tier-' . ($i + 1), 'name' => trim((string) $t['name']), 'rank' => $i + 1, 'threshold' => (int) round($s['basis'] === 'spend' ? (float) $t['threshold'] * 100 : (float) $t['threshold'])];
            if (!empty($t['boostPct'])) $row['boostPct'] = (int) $t['boostPct'];
            if (!empty($t['thankYou'])) $row['thankYou'] = (int) $t['thankYou'];
            $tiers[] = $row;
        }
        $l = ['basis' => self::BASIS[$s['basis']] ?? 'spend_minor', 'windowDays' => $s['windowDays'] === null ? null : (int) $s['windowDays'], 'downgrade' => $s['downgrade'], 'periodMonths' => (int) $s['periodMonths'], 'tiers' => $tiers];
        $b = $s['benefits'] ?? null;
        if ($b && (!empty($b['boost']) || !empty($b['tierRewards']) || !empty($b['thankYou']))) $l['benefits'] = ['boost' => !empty($b['boost']), 'tierRewards' => !empty($b['tierRewards']), 'thankYou' => !empty($b['thankYou'])];
        return $l;
    }

    public static function tierSettingsProblems(array $s): array
    {
        $out = [];
        if (!isset(self::BASIS[$s['basis']])) $out[] = 'Pasirinkite, pagal ką skaičiuojami lygiai.';
        if ($s['windowDays'] !== null && (!is_int($s['windowDays']) || $s['windowDays'] < 30 || $s['windowDays'] > 730)) $out[] = 'Laikotarpis turi būti 30–730 dienų arba „visas laikas“.';
        if (!is_int($s['periodMonths']) || $s['periodMonths'] < 1 || $s['periodMonths'] > 24) $out[] = 'Lygio peržiūros laikotarpis turi būti 1–24 mėn.';
        if (!in_array($s['downgrade'], ['period_end', 'immediate'], true)) $out[] = 'Netinkama lygio sumažinimo taisyklė.';
        if ($s['enabled'] && (count($s['tiers']) < 1 || count($s['tiers']) > Tiers::KIT_MAX_TIERS)) $out[] = 'Galima turėti 1–' . Tiers::KIT_MAX_TIERS . ' lygius.';
        foreach (array_values($s['tiers']) as $i => $t) {
            $n = trim((string) ($t['name'] ?? ''));
            if (mb_strlen($n) < 2 || mb_strlen($n) > 40) $out[] = ($i + 1) . ' lygio pavadinimas turi būti 2–40 simbolių.';
            if (!is_numeric($t['threshold'] ?? null) || (float) $t['threshold'] <= 0) $out[] = ($i + 1) . ' lygio riba turi būti didesnė už 0.';
            if (array_key_exists('boostPct', $t) && (!is_int($t['boostPct']) || $t['boostPct'] < 0 || $t['boostPct'] > 100)) $out[] = ($i + 1) . ' lygio papildomi taškai turi būti 0–100 %.';
            if (array_key_exists('thankYou', $t) && (!is_int($t['thankYou']) || $t['thankYou'] < 0 || $t['thankYou'] > 100000)) $out[] = ($i + 1) . ' lygio padėka turi būti 0–100000 taškų.';
        }
        if (!$out) foreach (Program::validateLadder(self::ladderFrom($s)) as $m) $out[] = str_contains($m, 'must need more') ? 'Kiekvienas kitas lygis turi reikalauti daugiau nei ankstesnis.' : $m;
        return $out;
    }

    public static function saveTierSettings(array $in, string $by, string $role): array
    {
        if ($role !== 'owner') throw new EngagementError('owner_only', 'Tik savininkas gali keisti lygius.');
        $cur = self::tierSettings();
        $next = [
            'enabled' => is_bool($in['enabled'] ?? null) ? $in['enabled'] : $cur['enabled'],
            'basis' => (string) ($in['basis'] ?? $cur['basis']),
            'windowDays' => array_key_exists('windowDays', $in) ? ($in['windowDays'] === null ? null : (is_numeric($in['windowDays']) ? (int) $in['windowDays'] : -1)) : $cur['windowDays'],
            'downgrade' => (string) ($in['downgrade'] ?? $cur['downgrade']),
            'periodMonths' => array_key_exists('periodMonths', $in) ? (is_numeric($in['periodMonths']) ? (int) $in['periodMonths'] : -1) : $cur['periodMonths'],
            'tiers' => is_array($in['tiers'] ?? null) ? array_map(function ($t) {
                $row = ['name' => (string) ($t['name'] ?? ''), 'threshold' => is_numeric($t['threshold'] ?? null) ? $t['threshold'] + 0 : 0];
                foreach (['boostPct', 'thankYou'] as $k) if (isset($t[$k]) && $t[$k] !== '') $row[$k] = is_numeric($t[$k]) && (float) $t[$k] == (int) $t[$k] ? (int) $t[$k] : -1;
                return $row;
            }, array_values($in['tiers'])) : $cur['tiers'],
            'benefits' => array_merge(self::TIER_DEFAULTS['benefits'], $cur['benefits'] ?? [], array_filter(is_array($in['benefits'] ?? null) ? array_intersect_key($in['benefits'], ['boost' => 1, 'tierRewards' => 1, 'thankYou' => 1]) : [], 'is_bool')),
            'setBy' => $by, 'setAt' => Units::now(),
        ];
        if ($bad = self::tierSettingsProblems($next)) throw new EngagementError('invalid_tiers', implode(' ', $bad));
        $cov = self::kitCoverage();
        if ($next['enabled'] && !Coverage::offered($cov, 'tiers')) throw new EngagementError('not_offered', 'Lygiai šiam verslui dar neprieinami: žr. „Ko reikia iš paslaugų teikėjo“.');
        foreach (['boost' => 'tier_boost', 'tierRewards' => 'tier_rewards', 'thankYou' => 'tier_thank_you'] as $k => $f) if ($next['benefits'][$k] && !Coverage::offered($cov, $f)) throw new EngagementError('not_offered', 'Ši lygio nauda šiam verslui neprieinama: žr. „Ko reikia iš paslaugų teikėjo“.');
        Settings::set('engagement:tiers', $next);
        Settings::reset();
        self::refreshPrograms();
        return $next;
    }

    public static function referralPolicyFrom(array $s): array
    {
        return ['qualifyingKind' => 'purchase', 'minAmountMinor' => (int) round((float) $s['minEuro'] * 100), 'referrerAward' => (int) $s['referrerAward'], 'refereeAward' => (int) $s['refereeAward'], 'lapseDays' => $s['lapseDays'] === null ? null : (int) $s['lapseDays'], 'releasable' => array_values($s['releasable'] ?? self::REFERRAL_DEFAULTS['releasable'])];
    }

    public static function referralSettingsProblems(array $s): array
    {
        $out = [];
        foreach ([[$s['referrerAward'], 'Kviečiančiojo'], [$s['refereeAward'], 'Pakviestojo']] as [$v, $label]) if (!is_int($v) || $v < 0 || $v > 100000) $out[] = "$label taškai turi būti sveikas skaičius 0–100000.";
        if ((int) $s['referrerAward'] + (int) $s['refereeAward'] <= 0) $out[] = 'Bent viena pusė turi ką nors gauti.';
        if (!is_numeric($s['minEuro']) || $s['minEuro'] < 0 || $s['minEuro'] > 10000) $out[] = 'Mažiausia pirmo užsakymo suma turi būti 0–10000 €.';
        if ($s['lapseDays'] !== null && (!is_int($s['lapseDays']) || $s['lapseDays'] < 7 || $s['lapseDays'] > 365)) $out[] = 'Pirmą užsakymą reikia atlikti per 7–365 dienas.';
        return $out;
    }

    public static function saveReferralSettings(array $in, string $by, string $role): array
    {
        if ($role !== 'owner') throw new EngagementError('owner_only', 'Tik savininkas gali keisti rekomendacijų programą.');
        $cur = self::referralSettings();
        $int = fn($k) => array_key_exists($k, $in) ? (is_numeric($in[$k]) && (float) $in[$k] == (int) $in[$k] ? (int) $in[$k] : -1) : $cur[$k];
        $next = [
            'enabled' => is_bool($in['enabled'] ?? null) ? $in['enabled'] : $cur['enabled'],
            'referrerAward' => $int('referrerAward'), 'refereeAward' => $int('refereeAward'),
            'minEuro' => array_key_exists('minEuro', $in) ? (is_numeric($in['minEuro']) ? $in['minEuro'] + 0 : -1) : $cur['minEuro'],
            'lapseDays' => array_key_exists('lapseDays', $in) ? ($in['lapseDays'] === null ? null : $int('lapseDays')) : $cur['lapseDays'],
            'releasable' => is_array($in['releasable'] ?? null) ? array_values(array_unique(array_intersect(array_map('strval', $in['releasable']), Referrals::RELEASABLE_FLAGS))) : ($cur['releasable'] ?? self::REFERRAL_DEFAULTS['releasable']),
            'setBy' => $by, 'setAt' => Units::now(),
        ];
        if ($bad = self::referralSettingsProblems($next)) throw new EngagementError('invalid_referral', implode(' ', $bad));
        if ($next['enabled'] && !Coverage::offered(self::kitCoverage(), 'referrals')) throw new EngagementError('not_offered', 'Rekomendacijos šiam verslui neprieinamos: žr. „Ko reikia iš paslaugų teikėjo“.');
        Settings::set('engagement:referral', $next);
        Settings::reset();
        self::refreshPrograms();
        return $next;
    }

    /** Tier-only rewards: catalogue reward id → tier key. Owner only. */
    public static function rewardTiers(): array { $v = Settings::get('engagement:reward-tiers'); return is_array($v) ? $v : []; }
    public static function setRewardTier(string $rewardId, ?string $tier, string $role): array
    {
        if ($role !== 'owner') throw new EngagementError('owner_only', 'Tik savininkas gali keisti, kuriems lygiams skirtas prizas.');
        $keys = array_column(self::engine()->config(self::POINTS_PROGRAM)['ladder']['tiers'] ?? [], 'key');
        if ($tier !== null && !in_array($tier, $keys, true)) throw new EngagementError('unknown_tier', 'Tokio lygio nėra.');
        $map = self::rewardTiers();
        if ($tier === null) unset($map[$rewardId]); else $map[$rewardId] = $tier;
        Settings::set('engagement:reward-tiers', $map);
        Settings::reset();
        return $map;
    }

    /** What this kit build can do (copied in by the kit builder from client-runtime-adapters/kit-capabilities.json). */
    public static function kitCapabilities(): array
    {
        $f = __DIR__ . '/kit-capabilities.json';
        $j = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
        return is_array($j['capabilities'] ?? null) ? $j['capabilities'] : [];
    }

    private static function coverageBase(): array
    {
        $imp = self::importedConfig();
        return ['businessType' => $imp['businessType'] ?? 'restaurant', 'capabilities' => self::kitCapabilities(), 'regulatedConfirmation' => $imp['regulatedConfirmation'] ?? null,
            'fileCoverageVersion' => $imp['coverage']['version'] ?? null, 'providerTasks' => $imp['coverage']['providerTasks'] ?? []];
    }

    /** Coverage for this kit: what the business can use here, what the owner sets up, and what needs the service provider. */
    public static function kitCoverage(): array
    {
        $e = self::engine();
        return Coverage::forInput(self::coverageBase() + ['programs' => [$e->config(self::POINTS_PROGRAM), $e->config(self::STAMPS_PROGRAM)], 'newsletterVerified' => \Alma\MailServices::newsletterVerified()['verified']]);
    }

    /** The imported program file's ladder and referral policy, as settings the owner can review and switch on (D7). */
    public static function importedSuggestions(): array
    {
        $p = null;
        foreach (self::importedConfig()['programs'] ?? [] as $x) if (($x['key'] ?? '') === 'points') $p = $x;
        $l = $p['ladder'] ?? null;
        $tiers = null;
        if ($l && $l['tiers']) {
            $ts = $l['tiers']; usort($ts, fn($a, $b) => $a['rank'] <=> $b['rank']);
            $back = ['spend_minor' => 'spend', 'visits' => 'visits', 'value_earned' => 'points'];
            $tiers = ['enabled' => true, 'basis' => $back[$l['basis']], 'windowDays' => $l['windowDays'], 'downgrade' => $l['downgrade'], 'periodMonths' => $l['periodMonths'],
                'tiers' => array_map(fn($t) => ['name' => $t['name'], 'threshold' => $l['basis'] === 'spend_minor' ? $t['threshold'] / 100 : $t['threshold']] + (!empty($t['boostPct']) ? ['boostPct' => $t['boostPct']] : []) + (!empty($t['thankYou']) ? ['thankYou' => $t['thankYou']] : []), array_slice($ts, 0, Tiers::KIT_MAX_TIERS)),
                'benefits' => ['boost' => !empty($l['benefits']['boost']), 'tierRewards' => !empty($l['benefits']['tierRewards']), 'thankYou' => !empty($l['benefits']['thankYou'])]];
        }
        $r = $p['referral'] ?? null;
        $referral = $r ? ['enabled' => true, 'referrerAward' => $r['referrerAward'], 'refereeAward' => $r['refereeAward'], 'minEuro' => $r['minAmountMinor'] / 100, 'lapseDays' => $r['lapseDays'], 'releasable' => $r['releasable'] ?? self::REFERRAL_DEFAULTS['releasable']] : null;
        return ['tiers' => $tiers, 'referral' => $referral];
    }

    // ---- reward wording: names from the program file or the defaults; the owner or staff can rename them ----

    public const DEFAULT_STAMP_REWARD = 'Dovana už pilną kortelę';
    private const NEVER_REWARD_WORDS = ['grynieji', 'grynaisiais', 'pinigai', 'pinigų', 'cash', 'loterija', 'loterijos', 'lottery', 'burtai', 'traukimas', 'raffle', 'jackpot', 'kokteilis', 'cocktail', 'kaljanas'];

    public static function rewardWording(): array
    {
        $w = Settings::get('engagement:wording');
        return (is_array($w) ? $w : []) + ['stampRewardName' => null, 'by' => null, 'at' => null];
    }

    /** Why a reward name cannot be used, or null. */
    public static function rewardNameProblem(string $name): ?string
    {
        $n = trim($name);
        if (mb_strlen($n) < 2 || mb_strlen($n) > 80) return 'Prizo pavadinimas turi būti 2–80 simbolių.';
        $rs = self::restrictedSettings();
        $rs['keywords'] = [...$rs['keywords'], ...self::NEVER_REWARD_WORDS];
        return self::looksRestricted($n, '', $rs) ? 'Alkoholis, tabakas, pinigai ir loterijos negali būti prizais.' : null;
    }

    public static function setStampRewardName(?string $name, string $by): void
    {
        if ($name !== null && ($bad = self::rewardNameProblem($name))) throw new EngagementError('invalid_reward_name', $bad);
        Settings::set('engagement:wording', ['stampRewardName' => $name === null ? null : trim($name), 'by' => $by, 'at' => Units::now()]);
        Settings::reset();
        self::refreshPrograms();
    }

    /** Rewards in the imported program file become entries of the kit's reward catalogue (id cfg-<key>); a later file updates one only if nobody renamed it here. */
    private static function syncImportedRewards(array $points): void
    {
        $imported = self::importedConfig();
        $has = false;
        foreach ($imported['programs'] ?? [] as $p) if (($p['key'] ?? null) === 'points') $has = true;
        if (!$has) return;
        $seen = Settings::get('engagement:imported-rewards');
        $seen = is_array($seen) ? $seen : [];
        $next = $seen;
        foreach ($points['rewards'] as $r) {
            if (self::rewardNameProblem($r['name'])) continue;
            $id = 'cfg-' . $r['key'];
            $row = Db::one('SELECT * FROM Reward WHERE id = ?', [$id]);
            if (!$row) Db::insert('Reward', ['id' => $id, 'name' => $r['name'], 'description' => '', 'pointsCost' => $r['cost'], 'active' => 1, 'sortOrder' => (int) Db::value('SELECT COUNT(*) FROM Reward'), 'createdAt' => Db::now()]);
            elseif (isset($seen[$r['key']]) && $row['name'] === $seen[$r['key']]['name'] && (int) $row['pointsCost'] === (int) $seen[$r['key']]['cost']) Db::exec('UPDATE Reward SET name = ?, pointsCost = ? WHERE id = ?', [$r['name'], $r['cost'], $id]);
            $next[$r['key']] = ['name' => $r['name'], 'cost' => $r['cost']];
        }
        Settings::set('engagement:imported-rewards', $next);
        Settings::reset();
    }

    public static function segmentThresholds(): array
    {
        return self::importedConfig()['segments'] ?? Program::blueprintFor('restaurant')['segments'];
    }

    public static function syncPrograms(): void
    {
        $engine = self::$engine;
        $now = Units::now();
        $want = self::desiredPrograms();
        foreach ([[self::POINTS_PROGRAM, $want['points']], [self::STAMPS_PROGRAM, $want['stamps']]] as [$id, $cfg]) {
            $bad = Program::validate($cfg);
            if ($bad) throw new EngagementError('invalid_program', 'Lojalumo programos nustatymai netinkami: ' . implode('; ', $bad));
            try { $engine->config($id); $engine->updateProgram($id, $cfg, $now); } catch (EngagementError $e) { if ($e->errorCode !== 'unknown_program') throw $e; $engine->addProgram($id, $cfg, $now); }
            foreach ($cfg['rewards'] as $r) $engine->upsertReward($id, ['key' => $r['key'], 'name' => $r['name'], 'cost' => $r['cost'], 'status' => $cfg['status'] === 'active' ? 'active' : 'draft', 'stock' => $r['stock'], 'perMemberLimit' => $r['perMemberLimit'], 'approvalAbove' => $r['approvalAbove'], 'fulfilment' => $r['fulfilment']]);
        }
        self::syncImportedRewards($want['points']);
    }

    public static function refreshPrograms(): void { self::open(); self::syncPrograms(); }

    /** What the member page shows as the earning rate and the stamp goal: read from the running programs. */
    public static function displayRates(): array
    {
        $engine = self::engine();
        $rate = null;
        foreach ($engine->config(self::POINTS_PROGRAM)['rules'] as $r) if ($r['status'] === 'active' && $r['award']['type'] === 'rate') { $rate = $r; break; }
        $card = null;
        foreach ($engine->config(self::STAMPS_PROGRAM)['rewards'] as $r) if ($r['key'] === 'full-card') $card = $r;
        $ppe = $rate ? $rate['award']['amount'] * 100 / $rate['award']['perMinor'] : 0;
        return ['pointsPerEuro' => floor($ppe) == $ppe ? (int) $ppe : $ppe, 'stampGoal' => $card['cost'] ?? 8, 'stampRewardName' => $card['name'] ?? self::DEFAULT_STAMP_REWARD];
    }

    // ---- signed configuration (the kit stays offline; the file is carried in) ----------------------

    public static function publicKey(): string { return trim((string) (Config::get('engagement_config_public_key') ?: getenv('ENGAGEMENT_CONFIG_PUBLIC_KEY') ?: '')); }

    /** → ['replay' => bool, 'config' => array]. Throws EngagementError('config_refused', message) with the reasons in getPrevious-free form. */
    public static function importConfig(string $envelopeJson, string $by, bool $refresh = true): array
    {
        self::open();
        $key = self::publicKey();
        if ($key === '') throw new EngagementError('config_refused', 'This site has no verification key configured (engagement_config_public_key), so it cannot accept a configuration file.');
        try { $raw = ConfigEnvelope::b64urlDecode($key); } catch (\Throwable) { $raw = ''; }
        if (strlen($raw) !== 32) throw new EngagementError('config_refused', 'The verification key is not a valid Ed25519 public key.');
        $v = ConfigEnvelope::verify($envelopeJson, $raw);
        if (!$v['ok']) throw new EngagementError('config_refused', $v['failure'] === 'invalid_config' ? 'The configuration file is signed but not valid: ' . implode('; ', $v['errors']) : 'The configuration file could not be verified. It was not imported.');
        $p = $v['payload'];
        $current = self::importedConfig();
        if ($current) {
            if ($current['payloadSha256'] === $v['sha256']) return ['replay' => true, 'config' => $current];
            if ($current['source']['blueprintId'] !== $p['source']['blueprintId']) throw new EngagementError('config_refused', 'This file belongs to a different business than the configuration already in use.');
            if ($p['source']['version'] <= $current['source']['version']) throw new EngagementError('config_refused', "Version {$p['source']['version']} is not newer than the version in use ({$current['source']['version']}).");
        }
        $config = ['programs' => $p['programs'], 'segments' => $p['segments'], 'restrictedKeywords' => $p['restrictedKeywords'] ?? [], 'regulatedConfirmation' => $p['regulatedConfirmation'] ?? null, 'businessType' => $p['businessType'], 'source' => $p['source'], 'coverage' => $p['coverage'] ?? null, 'payloadSha256' => $v['sha256'], 'importedAt' => Units::now(), 'importedBy' => $by];
        Settings::set('engagement:config', $config);
        Settings::reset();
        if ($refresh) self::syncPrograms();
        return ['replay' => false, 'config' => $config];
    }

    private static function bootConfigFile(): void
    {
        foreach ([dirname(Config::get('db_path')) . '/engagement-config.json', ALMA_APP_DIR . '/engagement-config.json'] as $file) {
            if (!is_file($file)) continue;
            try { self::importConfig((string) file_get_contents($file), 'kit-file', false); }
            catch (EngagementError $e) { self::$engine->attention('config_file_refused', 'file:' . basename($file), ['reason' => mb_substr($e->getMessage(), 0, 200)], Units::now()); }
            return;
        }
    }

    // ---- first boot: contacts from users and orders, then the old loyalty tables onto the ledger ----

    public static function backfillContactsFromKit(?int $sinceMs = null): array
    {
        self::open();
        $engine = self::$engine; $contacts = self::$contacts;
        $users = array_map(fn($u) => ['id' => $u['id'], 'email' => $u['email'], 'name' => $u['name'], 'phone' => $u['phone'], 'createdAt' => Db::iso($u['createdAt'])], Db::all('SELECT id, email, name, phone, createdAt FROM "User"'));
        $rows = Db::all('SELECT id, customerName, email, phone, userId, createdAt, marketingConsent FROM "Order"' . ($sinceMs ? ' WHERE createdAt >= ' . (int) $sinceMs : '') . ' ORDER BY createdAt ASC');
        $orders = array_map(fn($o) => ['id' => $o['id'], 'customerName' => $o['customerName'], 'email' => $o['email'], 'phone' => $o['phone'], 'userId' => $o['userId'], 'createdAt' => Db::iso($o['createdAt'])], $rows);
        $res = $contacts->backfill(['users' => $users, 'orders' => $orders], Units::now());
        // Consent that already existed: the checkout box and marketing-push subscriptions.
        $seeded = $engine->tx(function () use ($rows, $contacts) {
            $n = 0;
            foreach ($rows as $o) {
                if (!$o['email']) continue;
                $c = $contacts->forLink('order', $o['id']);
                if (!$c) continue;
                $at = Db::iso($o['createdAt']);
                $all = array_values(array_filter($contacts->consents($c['id']), fn($r) => $r['purpose'] === 'marketing_email'));
                $current = $all ? $all[count($all) - 1] : null;
                $want = Db::bool($o['marketingConsent']) ? 'granted' : 'withdrawn';
                if (!$current && $want === 'granted') { $contacts->recordConsent($c['id'], 'marketing_email', 'granted', ['version' => 'order-checkbox', 'source' => 'checkout', 'at' => $at]); $n++; }
                elseif ($current && $current['state'] !== $want && Units::ms($current['at']) < Units::ms($at)) { $contacts->recordConsent($c['id'], 'marketing_email', $want, ['version' => 'order-checkbox', 'source' => 'checkout', 'at' => $at]); $n++; }
            }
            return $n;
        });
        $push = 0;
        foreach (Db::all("SELECT userId, createdAt FROM PushSubscription WHERE audience = 'customer' AND userId IS NOT NULL") as $s) {
            $c = $contacts->forUser((string) $s['userId']);
            if ($c && !array_filter($contacts->consents($c['id']), fn($r) => $r['purpose'] === 'push')) { $contacts->recordConsent($c['id'], 'push', 'granted', ['version' => 'legacy-subscription', 'source' => 'push-subscription', 'at' => Db::iso($s['createdAt'])]); $push++; }
        }
        return $res + ['consentRecordsFromOrders' => $seeded, 'consentRecordsFromPush' => $push];
    }

    private static function bootMigration(): void
    {
        $engine = self::$engine; $contacts = self::$contacts;
        if ($engine->getMeta('boot-migration')) return;
        $now = Units::now();
        $contactReport = self::backfillContactsFromKit();
        $migration = null; $backup = null;
        if (Db::one("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'LoyaltyProfile'")) {
            // The PHP kit keeps the ledger in the same SQLite file as everything else, so the file is copied before the old
            // loyalty rows are carried over. Restore = stop the site, put this copy back as the database file.
            if ((int) Db::value('SELECT COUNT(*) FROM "LoyaltyProfile"') > 0) {
                $backup = dirname((string) Config::get('db_path')) . '/backup-before-engagement-' . gmdate('Ymd-His') . '.db';
                if (!is_file($backup)) Db::pdo()->exec('VACUUM INTO ' . Db::pdo()->quote($backup));
            }
            $subjectOf = function (string $userId) use ($contacts, $now) {
                $known = $contacts->forUser($userId);
                if ($known) return $known['id'];
                $made = $contacts->ensure(['name' => '', 'userId' => $userId, 'createdFrom' => 'user', 'now' => $now]);
                return $made['contact']['id'] ?? $userId;
            };
            $migration = LegacyMigration::run($engine, ['pointsProgramId' => self::POINTS_PROGRAM, 'stampsProgramId' => self::STAMPS_PROGRAM, 'now' => $now, 'subjectOf' => $subjectOf]);
            foreach ($migration['mismatches'] as $m) $engine->attention('migration_mismatch', "profile:{$m['profileId']}", ['stored' => $m['storedPoints'], 'logSum' => $m['logSum']], $now);
        }
        $engine->setMeta('boot-migration', Units::json(['at' => $now, 'contacts' => $contactReport, 'migration' => $migration, 'backup' => $backup ? basename($backup) : null]), $now);
    }

    public static function bootReport(): ?array
    {
        $raw = self::engine()->getMeta('boot-migration');
        return $raw ? json_decode($raw, true) : null;
    }

    // ---- what may earn: alcohol and tobacco never do, so the kit hands the engine an eligible amount ----

    public static function restrictedSettings(): array
    {
        $saved = Settings::get('engagement:restricted');
        $saved = is_array($saved) ? $saved : [];
        $imported = self::importedConfig();
        return [
            'itemIds' => $saved['itemIds'] ?? [], 'categoryIds' => $saved['categoryIds'] ?? [], 'allowItemIds' => $saved['allowItemIds'] ?? [],
            'keywords' => array_values(array_unique([...self::DEFAULT_KEYWORDS, ...($saved['keywords'] ?? []), ...($imported['restrictedKeywords'] ?? [])])),
        ];
    }

    private static function words(string $s): array
    {
        return array_values(array_filter(preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower(class_exists('Normalizer') ? (\Normalizer::normalize($s) ?: $s) : $s)) ?: []));
    }

    public static function looksRestricted(string $name, string $category, array $s): bool
    {
        $w = array_flip([...self::words($name), ...self::words($category)]);
        foreach ($s['keywords'] as $k) if (isset($w[mb_strtolower($k)])) return true;
        return false;
    }

    /** The part of an order that may earn, in minor units. Unreadable items earn nothing. */
    public static function eligibleFor(array $order): array
    {
        $total = max(0, (int) round(((float) ($order['total'] ?? 0)) * 100));
        $items = json_decode((string) ($order['itemsJson'] ?? '[]'), true);
        if (!is_array($items)) return ['eligibleMinor' => 0, 'totalMinor' => $total, 'restrictedSeen' => false, 'readable' => false];
        if (!$items) return ['eligibleMinor' => $total, 'totalMinor' => $total, 'restrictedSeen' => false, 'readable' => true];
        $rs = self::restrictedSettings();
        $ids = array_values(array_filter(array_map(fn($i) => (string) ($i['id'] ?? ''), $items)));
        $menu = [];
        if ($ids) foreach (Db::all('SELECT m.id, m.name, m.categoryId, c.name AS cat FROM MenuItem m LEFT JOIN Category c ON c.id = m.categoryId WHERE m.id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids) as $m) $menu[$m['id']] = $m;
        $eligible = 0; $seen = false;
        foreach ($items as $it) {
            $line = max(0, (int) round(((float) ($it['price'] ?? 0)) * 100)) * max(0, (int) floor((float) ($it['qty'] ?? 0)));
            $m = isset($it['id']) ? ($menu[(string) $it['id']] ?? null) : null;
            $name = $m['name'] ?? (string) ($it['name'] ?? '');
            $cat = $m['cat'] ?? '';
            $allowed = $m ? in_array($m['id'], $rs['allowItemIds'], true) : false;
            $restricted = !$allowed && (($m && (in_array($m['id'], $rs['itemIds'], true) || in_array($m['categoryId'], $rs['categoryIds'], true))) || self::looksRestricted($name, $cat, $rs));
            if ($restricted) $seen = true; else $eligible += $line;
        }
        return ['eligibleMinor' => min($eligible, $total), 'totalMinor' => $total, 'restrictedSeen' => $seen, 'readable' => true];
    }

    public static function activityFromOrder(array $order): array
    {
        $e = self::eligibleFor($order);
        $atMs = Db::ms($order['paidAt'] ?? null) ?? Db::ms($order['createdAt'] ?? null) ?? Db::now();
        return ['id' => $order['id'], 'kind' => ($order['type'] ?? '') === 'reservation' ? 'booking' : 'purchase', 'source' => 'orders', 'at' => Db::iso($atMs),
            'amountMinor' => $e['totalMinor'], 'eligibleAmountMinor' => $e['eligibleMinor'], 'currency' => 'EUR', 'channel' => 'online'] + ($e['restrictedSeen'] ? ['tags' => ['restricted']] : []);
    }
}
