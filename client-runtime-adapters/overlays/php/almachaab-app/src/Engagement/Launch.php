<?php
declare(strict_types=1);

namespace Alma\Engagement;

use Alma\{Db, HttpError, MarketingEmail, Outbox, Settings};

/**
 * Owner controls for launching and running the customer value programs (plan Phase 10): a launch checklist, a health
 * view, a sample transaction simulator and the owner's own cost estimate for outstanding points. Read-only except the
 * estimate, which only the owner sets. Same behaviour as the Node kit's lib/engagement-launch.ts.
 */
final class Launch
{
    public const NO_ESTIMATES = ['costPerPointCents' => null, 'costPerStampCents' => null, 'by' => null, 'at' => null];

    public static function ownerEstimates(): array
    {
        $s = Settings::get('engagement:owner-estimates');
        return array_merge(self::NO_ESTIMATES, is_array($s) ? $s : []);
    }

    /** What one point and one stamp cost the business to honour, in cents. The owner's own figure; empty clears it. */
    public static function setOwnerEstimates(array $patch, string $by, string $role): array
    {
        if ($role !== 'owner') throw new HttpError(403, 'Tik savininkas gali įvesti šį įvertinimą.');
        $cur = self::ownerEstimates();
        $read = function (string $k) use ($patch, $cur) {
            if (!array_key_exists($k, $patch)) return $cur[$k];
            $v = $patch[$k];
            if ($v === null || $v === '') return null;
            if (!is_numeric($v) || (float) $v != (int) $v || (int) $v < 0 || (int) $v > 100000) throw new HttpError(400, 'Įveskite sveiką centų skaičių nuo 0 iki 100000.');
            return (int) $v;
        };
        $next = ['costPerPointCents' => $read('costPerPointCents'), 'costPerStampCents' => $read('costPerStampCents'), 'by' => $by, 'at' => Units::now()];
        Settings::set('engagement:owner-estimates', $next);
        Settings::reset();
        return $next;
    }

    public static function liability(string $now): array
    {
        $e = self::ownerEstimates();
        $engine = Runtime::engine();
        return ['points' => $engine->liabilityReport(Runtime::POINTS_PROGRAM, $now, $e['costPerPointCents']), 'stamps' => $engine->liabilityReport(Runtime::STAMPS_PROGRAM, $now, $e['costPerStampCents'])];
    }

    private const SIM_NOTES = [
        'nothing_eligible' => 'Šis pirkinys taškų neuždirba: visa suma yra prekės, kurios taškų neuždirba (pvz., alkoholis ar tabakas).',
        'no_rule_for_kind' => 'Šiai veiklai nėra taisyklės: ji nieko neuždirba.',
        'tier_unknown' => 'Tokio lygio nėra; skaičiuojama be lygio.',
        'boost_off' => 'Lygio priedas išjungtas, todėl lygis taškų neprideda.',
    ];

    /** What one activity would earn now, without recording anything. Amounts in euros; the excluded part never earns. */
    public static function simulate(array $in): array
    {
        $kind = in_array($in['kind'] ?? null, ['purchase', 'booking', 'visit', 'job', 'membership'], true) ? $in['kind'] : throw new HttpError(400, 'Pasirinkite veiklą: pirkinys, vizitas, apsilankymas, darbas ar narystė.');
        $euros = function ($v): int {
            $v ??= 0;
            if (!is_numeric($v) || (float) $v < 0 || (float) $v > 100000) throw new HttpError(400, 'Sumą įveskite eurais nuo 0 iki 100000.');
            return (int) round((float) $v * 100);
        };
        $amount = $euros($in['amountEuro'] ?? 0); $excluded = $euros($in['excludedEuro'] ?? 0);
        if ($excluded > $amount) throw new HttpError(400, 'Neįskaičiuojama dalis negali būti didesnė už sumą.');
        $engine = Runtime::engine();
        $cfg = Runtime::loyaltySettings();
        $points = $engine->config(Runtime::POINTS_PROGRAM); $stamps = $engine->config(Runtime::STAMPS_PROGRAM);
        $activity = ['id' => 'simulation', 'kind' => $kind, 'source' => 'simulator', 'at' => Units::now(), 'amountMinor' => $amount, 'eligibleAmountMinor' => $kind === 'purchase' ? $amount - $excluded : $amount];
        $tier = is_string($in['tier'] ?? null) && $in['tier'] !== '' ? $in['tier'] : null;
        $r = Simulate::activity(['points' => ['rules' => $points['rules'], 'ladder' => $points['ladder'] ?? null], 'stamps' => ['rules' => $stamps['rules']], 'activity' => $activity, 'tier' => $tier]);
        $lines = [];
        foreach ($r['points']['matches'] ?? [] as $m) $lines[] = "Taškai pagal taisyklę {$m['ruleId']}: {$m['amount']}";
        if (($r['points']['boost'] ?? 0) > 0) $lines[] = 'Lygio priedas: +' . $r['points']['boost'];
        foreach ($r['stamps']['matches'] ?? [] as $m) $lines[] = "Antspaudai pagal taisyklę {$m['ruleId']}: {$m['amount']}";
        $notes = array_map(fn($n) => self::SIM_NOTES[$n] ?? $n, $r['notes']);
        if (!$cfg['enabled']) $notes[] = 'Programa dar išjungta: šiuo metu niekas nebūtų įrašyta.';
        return [
            'enabled' => (bool) $cfg['enabled'], 'points' => $r['points']['total'] ?? 0, 'boost' => $r['points']['boost'] ?? 0, 'stamps' => $r['stamps']['total'] ?? 0,
            'lines' => $lines, 'notes' => $notes, 'tiers' => array_map(fn($t) => ['key' => $t['key'], 'name' => $t['name']], $points['ladder']['tiers'] ?? []),
        ];
    }

    /** What the owner checks before launch, and what needs a look while the programs run. */
    public static function checklist(): array
    {
        $engine = Runtime::engine();
        $cfg = Runtime::loyaltySettings();
        $imported = Runtime::importedConfig();
        $rewards = (int) Db::value('SELECT COUNT(*) FROM "Reward" WHERE active = 1 AND pointsCost > 0');
        $coverage = Runtime::kitCoverage();
        $approvals = $engine->pendingApprovals();
        $attention = $engine->openAttention();
        $mail = MarketingEmail::readiness();
        $lastTest = Settings::get('engagement:mail-last-test');
        $backup = Settings::get('engagement:last-backup');
        $estimates = self::ownerEstimates();
        $outbox = array_filter(Outbox::listing(), fn($j) => ($j['state'] ?? '') === 'failed' || count(array_filter($j['effects'] ?? [], fn($e) => in_array($e['state'] ?? '', ['failed', 'uncertain'], true))) > 0);
        $refused = array_values(array_filter($attention, fn($a) => $a['kind'] === 'config_file_refused'));
        $tasks = $coverage['providerTasks'];
        $item = fn(string $key, bool $ok, bool $required, string $label, string $detail) => compact('key', 'ok', 'required', 'label', 'detail');
        $items = [
            $item('program_source', (bool) $imported, false, 'Programos nustatymai', $imported ? 'Iš pasirašyto failo (versija ' . ($imported['source']['version'] ?? '?') . '), importuota ' . $imported['importedAt'] . '.' : 'Naudojami šios svetainės nustatymai (be Growth OS failo).'),
            $item('rewards', $rewards > 0, true, 'Prizai už taškus', $rewards > 0 ? "Aktyvių prizų: $rewards." : 'Nėra nė vieno aktyvaus prizo: nariai neturės už ką keisti taškų.'),
            $item('provider_work', count($tasks) === 0, false, 'Ko reikia iš paslaugų teikėjo', $tasks ? count($tasks) . ' užduot.: ' . implode(' · ', array_map(fn($t) => $t['task'], array_slice($tasks, 0, 3))) : 'Nieko.'),
            $item('estimate', $estimates['costPerPointCents'] !== null, false, 'Vieno taško kaina (įvertinimas)', $estimates['costPerPointCents'] !== null ? $estimates['costPerPointCents'] . ' ct už tašką.' : 'Neįvesta: neišnaudotų taškų vertė nebus įvertinta.'),
            $item('newsletters', $mail['ready'] || !$mail['enabled'], false, 'Naujienlaiškiai', $mail['enabled'] ? ($mail['ready'] ? 'Įjungti ir paruošti.' : 'Įjungti, bet neparuošti: žr. sąrašą „Prieš pirmą naujienlaiškį“.') : ($mail['ready'] ? 'Paruošti, bet išjungti.' : 'Neparuošti (neprivaloma).')),
            $item('enabled', (bool) $cfg['enabled'], false, 'Lojalumo programa įjungta', $cfg['enabled'] ? 'Įjungta.' : 'Išjungta: nariai negali prisijungti ir taškai nekaupiami.'),
        ];
        $health = [
            $item('approvals', count($approvals) === 0, false, 'Laukia patvirtinimo', $approvals ? count($approvals) . ' prašym.' : 'Nieko.'),
            $item('attention', count($attention) === 0, false, 'Reikia žmogaus sprendimo', $attention ? count($attention) . ' įraš.' : 'Nieko.'),
            $item('imports', count($refused) === 0, false, 'Programos failo importas', $refused ? 'Atmesta: ' . (string) ($refused[0]['detail']['reason'] ?? '') : 'Klaidų nėra.'),
            $item('deliveries', count($outbox) === 0, false, 'Užsakymų laiškai ir pranešimai', $outbox ? count($outbox) . ' nepavyko arba neaišku: žr. /delivery-review.html.' : 'Klaidų nėra.'),
            $item('mail_test', is_array($lastTest) && !empty($lastTest['ok']), false, 'Paskutinis bandomasis laiškas', is_array($lastTest) ? (!empty($lastTest['ok']) ? 'Pavyko ' : 'Nepavyko ') . $lastTest['at'] . ' (' . $lastTest['target'] . ').' : 'Dar nesiųstas.'),
            $item('backup', is_array($backup) && !empty($backup['at']), false, 'Atsarginė kopija', is_array($backup) && !empty($backup['at']) ? 'Paskutinė ' . $backup['at'] . '.' : 'Neužregistruota: žr. kliento veikimo instrukciją.'),
        ];
        $ready = true;
        foreach ($items as $i) if ($i['required'] && !$i['ok']) $ready = false;
        return ['ready' => $ready, 'items' => $items, 'health' => $health];
    }
}
