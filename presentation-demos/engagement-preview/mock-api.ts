/**
 * In-browser stand-in for the kit's loyalty / customers / win-back API, used
 * only by the static preview. It runs the kit's real pure logic
 * (engagement.ts, customers.ts) over an in-memory store, so rules, presets,
 * points, stamps, idempotent references and segments behave as on the server.
 * Nothing is persisted or sent.
 */
import { normalizeEngagementConfig, presetConfig, computeAward, activitySourceRef, isActivityKind, isBusinessType, BUSINESS_TYPES, ACTIVITY_KINDS, businessTypeLabel, kindLabel, presetNote, segmentLabel, type ActivityKind, type EngagementConfig, type Lang } from "@/lib/engagement";
import { buildCustomers, filterCustomers, keyResolver, customerKey } from "@/lib/customers";

type Activity = { id: string; customerKey: string; name: string; email: string; phone: string; userId: string | null; kind: ActivityKind; sourceRef: string; amount: number; occurredAt: string; note: string; consent: boolean };
type Tx = { id: string; type: string; points: number; note: string; createdAt: string; userId: string; source: string | null };
const day = 86_400_000, ago = (d: number) => new Date(Date.now() - d * day).toISOString();
let seq = 0;
const id = (p: string) => `${p}${++seq}`;

const users = [
  { id: "u1", email: "rasa@example.invalid", name: "Rasa" },
  { id: "u2", email: "egle@example.invalid", name: "Eglė" },
  { id: "u3", email: "ieva@example.invalid", name: "Ieva" },
];
let config: EngagementConfig = normalizeEngagementConfig({ ...presetConfig("beauty", "lt"), enabled: true, programName: "Studio Club", pointsLabel: "žvaigždutės", stampLabel: "vizitas", voucherPrefix: "STUDIO" });
const profiles = new Map<string, { points: number; lifetime: number; stamps: number; total: number }>();
const ledger: Tx[] = [];
const activities: Activity[] = [];
const rewards = [
  { id: "r1", name: "Nemokama plaukų kaukė", description: "Prie bet kurio vizito", pointsCost: 30, active: true },
  { id: "r2", name: "−10 € nuo kito vizito", description: "", pointsCost: 100, active: true },
];
const vouchers: { code: string; status: string }[] = [{ code: "STUDIO-6337-1AFA", status: "issued" }];

function award(userId: string, kind: ActivityKind, source: string, amount: number, label: string) {
  const { points, stamps } = computeAward(config, kind, amount);
  if (points <= 0 && stamps <= 0) return null;
  if (ledger.some((t) => t.userId === userId && t.source === source && (t.type === "earn" || t.type === "stamp"))) return null;
  const p = profiles.get(userId) || { points: 0, lifetime: 0, stamps: 0, total: 0 };
  const at = new Date().toISOString();
  if (points > 0) ledger.unshift({ id: id("t"), type: "earn", points, note: label, createdAt: at, userId, source });
  if (stamps > 0) ledger.unshift({ id: id("t"), type: "stamp", points: 0, note: `${config.stampLabel}: ${label}`, createdAt: at, userId, source });
  profiles.set(userId, { points: p.points + points, lifetime: p.lifetime + points, stamps: (p.stamps + stamps) % config.stampGoal, total: p.total + stamps });
  return { points, stamps };
}
function record(b: Record<string, unknown>) {
  const lt = config.language === "lt";
  if (!isActivityKind(b.kind)) throw Error(lt ? "Nežinomas veiklos tipas." : "Unknown activity type.");
  const email = String(b.email || "").trim().toLowerCase(), phone = String(b.phone || "").trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw Error(lt ? "Įveskite teisingą el. pašto adresą." : "Enter a valid e-mail address.");
  const key = customerKey({ email, phone });
  if (key === "p:" || key.length < 5) throw Error(lt ? "Įveskite kliento el. paštą arba telefono numerį." : "Enter the customer's e-mail or phone number.");
  const amount = Number(b.amount || 0);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) throw Error(lt ? "Suma turi būti nuo 0 iki 1 000 000." : "Invalid amount.");
  const ref = String(b.reference || "").trim();
  const sourceRef = ref ? activitySourceRef(b.kind, ref) : `${b.kind}:manual:${id("m")}`;
  const existing = activities.find((a) => a.sourceRef === sourceRef);
  const user = users.find((u) => u.email === email) || null;
  const a: Activity = existing || { id: id("a"), customerKey: key, name: String(b.name || "").trim(), email, phone, userId: user?.id || null, kind: b.kind, sourceRef, amount, occurredAt: b.occurredAt ? String(b.occurredAt) : new Date().toISOString(), note: String(b.note || "").trim(), consent: b.consent === true };
  if (!existing) activities.unshift(a);
  const got = a.userId ? award(a.userId, a.kind, a.sourceRef, a.amount, a.note || kindLabel(a.kind, config.language)) : null;
  return { activity: a, duplicate: !!existing, award: got };
}
// Seed: the same sample salon used in the kit run.
for (const [kind, email, name, amount, ref, d, phone] of [
  ["booking", "rasa@example.invalid", "Rasa", 45, "APT-1001", 0, ""], ["purchase", "rasa@example.invalid", "Rasa", 22.5, "R-77", 0, ""],
  ["booking", "egle@example.invalid", "Eglė", 60, "APT-1002", 20, ""], ["booking", "egle@example.invalid", "Eglė", 60, "APT-1003", 50, ""], ["booking", "egle@example.invalid", "Eglė", 55, "APT-1004", 95, ""], ["referral", "egle@example.invalid", "Eglė", 0, "REF-3", 10, ""],
  ["purchase", "tomas@example.invalid", "Tomas", 18, "R-80", 3, ""], ["booking", "ieva@example.invalid", "Ieva", 40, "APT-0950", 48, ""], ["booking", "", "Jonas", 30, "APT-0900", 70, "860000001"],
] as const) record({ kind, email, name, amount, reference: ref, occurredAt: ago(d), phone, consent: !!email && name !== "Rasa" });

const catalog = (lang: Lang) => ({ businessTypes: BUSINESS_TYPES.map((t) => ({ id: t, label: businessTypeLabel(t, lang), note: presetNote(t, lang) })), activityKinds: ACTIVITY_KINDS.map((k) => ({ id: k, label: kindLabel(k, lang) })) });
const userOf = (uid: string) => users.find((u) => u.id === uid)!;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function labels() {
  return { segments: Object.fromEntries((["new", "returning", "regular", "at-risk", "lapsed"] as const).map((s) => [s, segmentLabel(s, config.language)])), kinds: Object.fromEntries(ACTIVITY_KINDS.map((k) => [k, kindLabel(k, config.language)])) };
}
function customers() {
  const points = Object.fromEntries([...profiles].map(([u, p]) => [u, p.points]));
  return buildCustomers([], points, Date.now(), activities, config.segments);
}
function save(patch: Record<string, unknown>) {
  const part = (k: string) => (patch[k] && typeof patch[k] === "object" ? (patch[k] as object) : {});
  config = normalizeEngagementConfig({ ...config, ...patch, rules: { ...config.rules, ...part("rules") }, segments: { ...config.segments, ...part("segments") }, winback: { ...config.winback, ...part("winback") }, schema: 2 });
  return config;
}
function dormant(days: number) {
  return users.map((u) => {
    const last = activities.filter((a) => a.userId === u.id).map((a) => a.occurredAt).sort().pop() || null;
    const silent = last ? Math.floor((Date.now() - Date.parse(last)) / day) : 999;
    return { userId: u.id, name: u.name, email: u.email, lastOrderAt: null, lastActivityAt: last, daysSilent: silent, hasPush: u.id === "u3", points: profiles.get(u.id)?.points || 0 };
  }).filter((c) => c.daysSilent >= days).sort((a, b) => b.daysSilent - a.daysSilent);
}

export async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
  const method = (init?.method || "GET").toUpperCase();
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  await new Promise((r) => setTimeout(r, 120));
  try {
    if (url.pathname === "/api/admin/loyalty") {
      if (method === "GET") return json({ config, ...catalog(config.language), rewards, stats: { profileCount: profiles.size, openVouchers: vouchers.filter((v) => v.status === "issued").length }, recent: ledger.slice(0, 25).map((t) => ({ ...t, profile: { user: userOf(t.userId) } })), owner: true });
      if (method === "PUT") {
        if (body.applyPreset !== undefined) {
          if (!isBusinessType(body.applyPreset)) return json({ error: "Unknown business type." }, 400);
          const lang: Lang = body.language === "en" ? "en" : body.language === "lt" ? "lt" : config.language;
          save(presetConfig(body.applyPreset, lang, { enabled: config.enabled, programName: config.programName, pointsLabel: config.pointsLabel, stampLabel: config.stampLabel, welcomeBonus: config.welcomeBonus, voucherPrefix: config.voucherPrefix, winback: config.winback }) as unknown as Record<string, unknown>);
        } else save(body.value || {});
        return json({ ok: true, config, ...catalog(config.language) });
      }
      if (body.action === "saveReward") {
        const row = { id: body.id || id("r"), name: String(body.name || "").slice(0, 120), description: String(body.description || ""), pointsCost: Math.max(0, Math.floor(Number(body.pointsCost) || 0)), active: body.active !== false };
        const i = rewards.findIndex((r) => r.id === row.id);
        if (i >= 0) rewards[i] = row; else rewards.push(row);
        return json({ ok: true, reward: row });
      }
      if (body.action === "deleteReward") { const i = rewards.findIndex((r) => r.id === body.id); if (i >= 0) rewards.splice(i, 1); return json({ ok: true }); }
      if (body.action === "useVoucher") { const v = vouchers.find((x) => x.code === String(body.code || "").toUpperCase() && x.status === "issued"); if (!v) return json({ error: config.language === "en" ? "Voucher not found or already used." : "Kuponas nerastas arba jau panaudotas." }, 400); v.status = "used"; return json({ ok: true }); }
    }
    if (url.pathname === "/api/admin/customers") {
      if (method === "POST") return body.action === "recordActivity" ? json({ ok: true, ...record(body) }) : json({ error: "unknown-action" }, 400);
      const list = customers(), resolve = keyResolver(activities), key = url.searchParams.get("key");
      if (key) {
        const customer = list.find((c) => c.key === key);
        if (!customer) return json({ error: "Klientas nerastas." }, 404);
        return json({ customer, orders: [], activities: activities.filter((a) => resolve(a) === key).map((a) => ({ id: a.id, kind: a.kind, kindLabel: kindLabel(a.kind, config.language), amount: a.amount, occurredAt: a.occurredAt, note: a.note })), labels: labels() });
      }
      return json({ customers: filterCustomers(list, url.searchParams.get("q") || "", url.searchParams.get("segment") || "all"), labels: labels(), segments: config.segments, totals: { all: list.length, withEmail: list.filter((c) => c.email).length, consent: list.filter((c) => c.consent && c.email).length, dormant: list.filter((c) => c.segment === "at-risk" || c.segment === "lapsed").length } });
    }
    if (url.pathname === "/api/admin/crm/winback") {
      const days = Number(url.searchParams.get("days")) || Number(body.days) || config.segments.atRiskDays;
      const list = dormant(days);
      if (method === "GET") return json({ days, count: list.length, pushCount: list.filter((c) => c.hasPush).length, customers: list, lastRun: null });
      if (!config.enabled) return json({ error: "Lojalumo / CRM pilotas dar neįjungtas." }, 500);
      return json({ ok: true, targeted: list.length, pushSent: 0, emailsSent: 0, recipients: [], note: "preview" });
    }
    return json({ error: "Not available in this preview." }, 404);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Error" }, 400);
  }
}
