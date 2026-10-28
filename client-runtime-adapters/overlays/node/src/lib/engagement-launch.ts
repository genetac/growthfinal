import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { POINTS_PROGRAM, STAMPS_PROGRAM, kitCoverage, loyaltySettings, runtime } from "./engagement-runtime";
import { marketingReadiness } from "./marketing-email";
import { listClientOutbox } from "./client-outbox";
import { simulateActivity, type Activity } from "./engagement/packages/engagement-core/src/index";

/**
 * Owner controls for launching and running the customer value programs (plan Phase 10): a launch checklist, a health
 * view, a sample transaction simulator and the owner's own cost estimate for outstanding points. Read-only except the
 * estimate, which only the owner sets. The PHP kit has the same functions (Engagement/Launch.php).
 */

export class LaunchError extends Error {}

export interface OwnerEstimates { costPerPointCents: number | null; costPerStampCents: number | null; by: string | null; at: string | null }
const NO_ESTIMATES: OwnerEstimates = { costPerPointCents: null, costPerStampCents: null, by: null, at: null };

export async function ownerEstimates(): Promise<OwnerEstimates> {
  return { ...NO_ESTIMATES, ...((await getSetting<Partial<OwnerEstimates>>("engagement:owner-estimates")) || {}) };
}

/** What one point and one stamp cost the business to honour, in cents. The owner's own figure; empty clears it. */
export async function setOwnerEstimates(patch: { costPerPointCents?: unknown; costPerStampCents?: unknown }, by: string, role: "owner" | "staff"): Promise<OwnerEstimates> {
  if (role !== "owner") throw new LaunchError("Tik savininkas gali įvesti šį įvertinimą.");
  const cur = await ownerEstimates();
  const read = (v: unknown, now: number | null) => {
    if (v === undefined) return now;
    if (v === null || v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100_000) throw new LaunchError("Įveskite sveiką centų skaičių nuo 0 iki 100000.");
    return n;
  };
  const next: OwnerEstimates = { costPerPointCents: read(patch.costPerPointCents, cur.costPerPointCents), costPerStampCents: read(patch.costPerStampCents, cur.costPerStampCents), by, at: new Date().toISOString() };
  await setSetting("engagement:owner-estimates", next);
  return next;
}

/** Outstanding points and stamps, with the owner's estimate when there is one. Marked as an estimate everywhere it is shown. */
export async function liabilityEstimate() {
  const { engine } = await runtime();
  const e = await ownerEstimates();
  const now = new Date().toISOString();
  return {
    points: engine.liabilityReport(POINTS_PROGRAM, now, e.costPerPointCents ?? undefined),
    stamps: engine.liabilityReport(STAMPS_PROGRAM, now, e.costPerStampCents ?? undefined),
    estimates: e,
    note: "Įvertinimas, ne apskaitos įrašas: taškai neturi piniginės vertės; suma = neišnaudoti taškai × jūsų nurodyta vieno taško kaina.",
  };
}

const SIM_NOTES: Record<string, string> = {
  nothing_eligible: "Šis pirkinys taškų neuždirba: visa suma yra prekės, kurios taškų neuždirba (pvz., alkoholis ar tabakas).",
  no_rule_for_kind: "Šiai veiklai nėra taisyklės: ji nieko neuždirba.",
  tier_unknown: "Tokio lygio nėra; skaičiuojama be lygio.",
  boost_off: "Lygio priedas išjungtas, todėl lygis taškų neprideda.",
};

/** What one activity would earn now, without recording anything. Amounts in euros; the excluded part never earns. */
export async function simulate(input: { kind?: unknown; amountEuro?: unknown; excludedEuro?: unknown; tier?: unknown }) {
  const kinds = ["purchase", "booking", "visit", "job", "membership"] as const;
  const kind = kinds.find((k) => k === input.kind);
  if (!kind) throw new LaunchError("Pasirinkite veiklą: pirkinys, vizitas, apsilankymas, darbas ar narystė.");
  const euros = (v: unknown) => { const n = Number(v ?? 0); if (!Number.isFinite(n) || n < 0 || n > 100_000) throw new LaunchError("Sumą įveskite eurais nuo 0 iki 100000."); return Math.round(n * 100); };
  const amountMinor = euros(input.amountEuro), excludedMinor = euros(input.excludedEuro);
  if (excludedMinor > amountMinor) throw new LaunchError("Neįskaičiuojama dalis negali būti didesnė už sumą.");
  const { engine } = await runtime();
  const cfg = await loyaltySettings();
  const points = engine.config(POINTS_PROGRAM), stamps = engine.config(STAMPS_PROGRAM);
  const activity: Activity = { id: "simulation", kind, source: "simulator", at: new Date().toISOString(), amountMinor, eligibleAmountMinor: kind === "purchase" ? amountMinor - excludedMinor : amountMinor };
  const tier = typeof input.tier === "string" && input.tier ? input.tier : null;
  const r = simulateActivity({ points: { rules: points.rules, ladder: points.ladder ?? null }, stamps: { rules: stamps.rules }, activity, tier });
  return {
    enabled: cfg.enabled,
    points: r.points?.total ?? 0, boost: r.points?.boost ?? 0, stamps: r.stamps?.total ?? 0,
    lines: [...(r.points?.matches ?? []).map((m) => `Taškai pagal taisyklę ${m.ruleId}: ${m.amount}`), ...(r.points && r.points.boost > 0 ? [`Lygio priedas: +${r.points.boost}`] : []), ...(r.stamps?.matches ?? []).map((m) => `Antspaudai pagal taisyklę ${m.ruleId}: ${m.amount}`)],
    notes: r.notes.map((n) => SIM_NOTES[n] ?? n).concat(cfg.enabled ? [] : ["Programa dar išjungta: šiuo metu niekas nebūtų įrašyta."]),
    tiers: (points.ladder?.tiers ?? []).map((t) => ({ key: t.key, name: t.name })),
  };
}

export type CheckItem = { key: string; ok: boolean; required: boolean; label: string; detail: string };

/** What the owner checks before launch, and what needs a look while the programs run. */
export async function launchChecklist() {
  const { engine } = await runtime();
  const cfg = await loyaltySettings();
  const imported = await getSetting<{ importedAt?: string; source?: { version?: number } }>("engagement:config");
  const rewards = await db.reward.count({ where: { active: true, pointsCost: { gt: 0 } } });
  const coverage = await kitCoverage();
  const approvals = engine.pendingApprovals();
  const attention = engine.openAttention();
  const mail = await marketingReadiness();
  const lastTest = await getSetting<{ ok: boolean; at: string; target: string }>("engagement:mail-last-test");
  const backup = await getSetting<{ at: string; file?: string }>("engagement:last-backup");
  const estimates = await ownerEstimates();
  const outbox = (await listClientOutbox()).filter((j) => j.state === "failed" || j.effects.some((e) => ["failed", "uncertain"].includes(String(e.state))));
  const refused = attention.filter((a) => a.kind === "config_file_refused");
  const items: CheckItem[] = [
    { key: "program_source", ok: Boolean(imported?.importedAt), required: false, label: "Programos nustatymai", detail: imported?.importedAt ? `Iš pasirašyto failo (versija ${imported.source?.version ?? "?"}), importuota ${imported.importedAt}.` : "Naudojami šios svetainės nustatymai (be Growth OS failo)." },
    { key: "rewards", ok: rewards > 0, required: true, label: "Prizai už taškus", detail: rewards > 0 ? `Aktyvių prizų: ${rewards}.` : "Nėra nė vieno aktyvaus prizo: nariai neturės už ką keisti taškų." },
    { key: "provider_work", ok: coverage.providerTasks.length === 0, required: false, label: "Ko reikia iš paslaugų teikėjo", detail: coverage.providerTasks.length ? `${coverage.providerTasks.length} užduot.: ${coverage.providerTasks.slice(0, 3).map((t) => t.task).join(" · ")}` : "Nieko." },
    { key: "estimate", ok: estimates.costPerPointCents !== null, required: false, label: "Vieno taško kaina (įvertinimas)", detail: estimates.costPerPointCents !== null ? `${estimates.costPerPointCents} ct už tašką.` : "Neįvesta: neišnaudotų taškų vertė nebus įvertinta." },
    { key: "newsletters", ok: mail.ready || !mail.enabled, required: false, label: "Naujienlaiškiai", detail: mail.enabled ? (mail.ready ? "Įjungti ir paruošti." : "Įjungti, bet neparuošti: žr. sąrašą „Prieš pirmą naujienlaiškį“.") : (mail.ready ? "Paruošti, bet išjungti." : "Neparuošti (neprivaloma).") },
    { key: "enabled", ok: cfg.enabled, required: false, label: "Lojalumo programa įjungta", detail: cfg.enabled ? "Įjungta." : "Išjungta: nariai negali prisijungti ir taškai nekaupiami." },
  ];
  const health: CheckItem[] = [
    { key: "approvals", ok: approvals.length === 0, required: false, label: "Laukia patvirtinimo", detail: approvals.length ? `${approvals.length} prašym.` : "Nieko." },
    { key: "attention", ok: attention.length === 0, required: false, label: "Reikia žmogaus sprendimo", detail: attention.length ? `${attention.length} įraš.` : "Nieko." },
    { key: "imports", ok: refused.length === 0, required: false, label: "Programos failo importas", detail: refused.length ? `Atmesta: ${String(refused[0].detail.reason ?? "")}` : "Klaidų nėra." },
    { key: "deliveries", ok: outbox.length === 0, required: false, label: "Užsakymų laiškai ir pranešimai", detail: outbox.length ? `${outbox.length} nepavyko arba neaišku: žr. /delivery-review.html.` : "Klaidų nėra." },
    { key: "mail_test", ok: Boolean(lastTest?.ok), required: false, label: "Paskutinis bandomasis laiškas", detail: lastTest ? `${lastTest.ok ? "Pavyko" : "Nepavyko"} ${lastTest.at} (${lastTest.target}).` : "Dar nesiųstas." },
    { key: "backup", ok: Boolean(backup?.at), required: false, label: "Atsarginė kopija", detail: backup?.at ? `Paskutinė ${backup.at}.` : "Neužregistruota: žr. kliento veikimo instrukciją." },
  ];
  return { ready: items.filter((i) => i.required).every((i) => i.ok), items, health };
}
