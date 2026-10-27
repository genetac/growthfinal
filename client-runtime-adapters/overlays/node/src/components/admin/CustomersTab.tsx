"use client";
/**
 * CRM for any business: every customer who ordered, booked, visited, had a job
 * done or renewed a membership — with or without an account — merged by
 * e-mail / phone, with activity counts, spend, last activity, consent,
 * loyalty points and a segment based on the business type's thresholds.
 * Staff can record an activity here (a salon visit, a gym check-in, a
 * completed job, an in-store purchase); it also earns loyalty when the
 * customer has an account.
 */
import { useCallback, useEffect, useState } from "react";
import { api, Field, Card } from "./ui";
import { SEGMENT_LT, type Customer, type CustomerSegment } from "@/lib/customers";
import { ACTIVITY_KINDS, type ActivityKind } from "@/lib/engagement";
import "./engagement.css";

const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const day = (iso: string) => (iso ? new Date(iso).toLocaleDateString("lt-LT") : "—");
const ago = (d: number) => (d === 0 ? "šiandien" : d === 1 ? "vakar" : `prieš ${d} d.`);

type Labels = { segments: Record<CustomerSegment, string>; kinds: Record<ActivityKind, string> };
const FALLBACK: Labels = { segments: SEGMENT_LT, kinds: { purchase: "Pirkimas", booking: "Rezervacija", visit: "Apsilankymas", job: "Atliktas darbas", membership: "Narystė", referral: "Rekomendacija" } };
type ProfileOrder = { id: string; number: string; type: string; status: string; statusLabel: string; total: number; createdAt: string; resDate: string; resTime: string; guests: number; pickupTime: string };
type ProfileActivity = { id: string; kind: ActivityKind; kindLabel: string; amount: number; occurredAt: string; note: string };

/** Profile of the customer behind an order (or a key from the list). */
export function CustomerCard({ order, ckey, compact = false }: { order?: { id: string }; ckey?: string; compact?: boolean }) {
  const query = order ? `order=${encodeURIComponent(order.id)}` : `key=${encodeURIComponent(ckey || "")}`;
  const [data, setData] = useState<{ customer: Customer; orders: ProfileOrder[]; activities?: ProfileActivity[]; labels?: Labels } | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(!compact);
  useEffect(() => {
    let alive = true;
    api<{ customer: Customer; orders: ProfileOrder[]; activities?: ProfileActivity[]; labels?: Labels }>(`/api/admin/customers?${query}`)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setErr(e instanceof Error ? e.message : "Klaida"));
    return () => {
      alive = false;
    };
  }, [query]);
  if (err) return <p className="adm-hint">{err}</p>;
  if (!data) return <p className="adm-hint">Kraunama kliento kortelė…</p>;
  const c = data.customer, labels = data.labels || FALLBACK;
  const kinds = ACTIVITY_KINDS.filter((k) => (c.activity?.[k] || 0) > 0);
  const history = [
    ...data.orders.map((o) => ({ id: o.id, at: o.createdAt, label: o.type === "reservation" ? `#${o.number} · Rezervacija ${o.resDate} ${o.resTime} · ${o.guests} sv.` : `#${o.number} · Užsakymas ${o.pickupTime}`, status: o, amount: o.total })),
    ...(data.activities || []).map((a) => ({ id: a.id, at: a.occurredAt, label: `${a.kindLabel}${a.note ? ` · ${a.note}` : ""}`, status: null as ProfileOrder | null, amount: a.amount })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <div className="crm-card">
      <div className="crm-card-head">
        <div>
          <strong>{c.name || c.email || c.phone}</strong>
          <span className={`crm-seg seg-${c.segment}`}>{labels.segments[c.segment]}</span>
        </div>
        <div className="crm-contact">
          {c.phone && <a href={`tel:${c.phone}`}>☎ {c.phone}</a>}
          {c.email ? <a href={`mailto:${c.email}`}>✉ {c.email}</a> : <span className="adm-hint">El. pašto nėra</span>}
        </div>
      </div>
      <div className="crm-metrics">
        <div><b>{c.orders}</b><span>veiklos iš viso</span></div>
        {kinds.map((k) => (
          <div key={k}><b>{c.activity[k]}</b><span>{labels.kinds[k]}</span></div>
        ))}
        <div><b>{eur(c.spent)}</b><span>iš viso</span></div>
        <div><b>{c.avgCheck ? eur(c.avgCheck) : "—"}</b><span>vidutiniškai</span></div>
        <div><b>{ago(c.daysSince)}</b><span>paskutinė ({day(c.lastAt)})</span></div>
      </div>
      <div className="crm-flags">
        <span className={c.consent && c.email ? "ok" : "no"}>{c.consent && c.email ? "✓ Sutiko gauti pasiūlymus el. paštu" : "✕ Reklaminių laiškų siųsti negalima"}</span>
        <span>{c.points !== null ? `♡ Lojalumo taškai: ${c.points}` : c.userId ? "♡ Paskyra be lojalumo profilio" : "Be paskyros"}</span>
        {c.cancelled > 0 && <span className="no">Atšaukta: {c.cancelled}</span>}
        <span>Pirmas kartas: {day(c.firstAt)}</span>
      </div>
      {compact && (
        <button className="crm-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Slėpti istoriją ▴" : `Visa kliento istorija (${history.length}) ▾`}
        </button>
      )}
      {open && (
        <div className="crm-orders">
          {history.map((h) => (
            <div key={h.id}>
              <span>{day(h.at)}</span>
              <span>{h.label}</span>
              {h.status ? <span className={`badge st-${h.status.status}`}>{h.status.statusLabel}</span> : <span />}
              <b>{h.amount > 0 ? eur(h.amount) : ""}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function csv(list: Customer[], labels: Labels) {
  const head = ["Vardas", "Telefonas", "El. paštas", "Sutikimas", "Veiklos iš viso", ...ACTIVITY_KINDS.map((k) => labels.kinds[k]), "Iš viso €", "Vidutiniškai €", "Pirmas", "Paskutinis", "Dienų nuo paskutinio", "Segmentas", "Lojalumo taškai"];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = list.map((c) => [c.name, c.phone, c.email, c.consent && c.email ? "taip" : "ne", c.orders, ...ACTIVITY_KINDS.map((k) => c.activity?.[k] || 0), c.spent, c.avgCheck, day(c.firstAt), day(c.lastAt), c.daysSince, labels.segments[c.segment], c.points ?? ""].map(esc).join(";"));
  return "﻿" + [head.map(esc).join(";"), ...rows].join("\r\n");
}

/** Staff record a visit, booking, job, membership, referral or in-store purchase. */
function RecordActivity({ labels, onSaved }: { labels: Labels; onSaved: () => void }) {
  const empty = { kind: "visit" as ActivityKind, name: "", email: "", phone: "", amount: "", reference: "", note: "", consent: false };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const r = await api<{ duplicate: boolean; award: { points: number; stamps: number } | null }>("/api/admin/customers", { method: "POST", body: JSON.stringify({ action: "recordActivity", ...f, amount: Number(f.amount.replace(",", ".")) || 0 }) });
      setMsg(r.duplicate ? "Ši veikla su tokia nuoroda jau užregistruota — nieko nepakeista." : `✓ Užregistruota${r.award ? ` · +${r.award.points} taškų${r.award.stamps ? `, +${r.award.stamps} spaudas` : ""}` : ""}.`);
      setF({ ...empty, kind: f.kind });
      onSaved();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Klaida");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Registruoti kliento veiklą">
      <form className="crm-record" onSubmit={submit}>
        <Field label="Veikla">
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ActivityKind })}>
            {ACTIVITY_KINDS.map((k) => (
              <option key={k} value={k}>{labels.kinds[k]}</option>
            ))}
          </select>
        </Field>
        <Field label="Vardas">
          <input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="El. paštas" hint="Jei klientas turi paskyrą — taškai priskiriami automatiškai.">
          <input type="email" value={f.email} maxLength={200} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Telefonas">
          <input type="tel" value={f.phone} maxLength={40} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label="Suma, €" hint="Nebūtina. Naudojama taškams už sumą.">
          <input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.,]/g, "") })} />
        </Field>
        <Field label="Nuoroda" hint="Pvz. kvito ar vizito Nr. Ta pati nuoroda neužregistruojama du kartus.">
          <input value={f.reference} maxLength={120} onChange={(e) => setF({ ...f, reference: e.target.value })} />
        </Field>
        <Field label="Pastaba">
          <input value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <label className="crm-consent">
          <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} /> Klientas sutiko gauti pasiūlymus el. paštu
        </label>
        <button className="primary" disabled={busy || (!f.email.trim() && !f.phone.trim())}>{busy ? "Saugoma…" : "Registruoti"}</button>
        {msg && <div className="adm-note" role="status">{msg}</div>}
      </form>
    </Card>
  );
}

export function CustomersTab() {
  const [q, setQ] = useState("");
  const [segment, setSegment] = useState("all");
  const [data, setData] = useState<{ customers: Customer[]; labels?: Labels; segments?: { regularCount: number; atRiskDays: number; lapsedDays: number }; totals: { all: number; withEmail: number; consent: number; dormant: number } } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api(`/api/admin/customers?segment=${segment}&q=${encodeURIComponent(q)}`));
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Klaida");
    }
  }, [q, segment]);
  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const labels = data?.labels || FALLBACK;
  const s = data?.segments;
  const SEGMENTS: [string, string][] = [
    ["all", "Visi"],
    ["regular", `${labels.segments.regular}${s ? ` (${s.regularCount}+)` : ""}`],
    ["returning", labels.segments.returning],
    ["new", labels.segments.new],
    ["at-risk", `${labels.segments["at-risk"]}${s ? ` (${s.atRiskDays}+ d.)` : ""}`],
    ["lapsed", `${labels.segments.lapsed}${s ? ` (${s.lapsedDays}+ d.)` : ""}`],
    ["consent", "Sutiko gauti laiškus"],
  ];
  function download() {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([csv(data.customers, labels)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `klientai-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const t = data?.totals;
  return (
    <div className="adm-tab">
      <div className="adm-stats">
        <div className="adm-stat"><b>{t?.all ?? "—"}</b><span>Klientų iš viso</span></div>
        <div className="adm-stat"><b>{t?.withEmail ?? "—"}</b><span>Su el. paštu</span></div>
        <div className="adm-stat"><b>{t?.consent ?? "—"}</b><span>Sutiko gauti laiškus</span></div>
        <div className="adm-stat"><b>{t?.dormant ?? "—"}</b><span>Seniai matyti</span></div>
      </div>
      <p className="adm-hint">
        Klientai sudaromi automatiškai iš užsakymų, rezervacijų ir čia užregistruotų veiklų (pagal el. paštą arba telefoną). Reklaminius laiškus galima siųsti tik tiems, kurie pažymėjo sutikimą.
      </p>
      <RecordActivity labels={labels} onSaved={load} />
      <div className="crm-toolbar">
        <input className="crm-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paieška: vardas, telefonas, el. paštas…" aria-label="Paieška" />
        <button onClick={download} disabled={!data?.customers.length}>⭳ Atsisiųsti CSV</button>
      </div>
      <div className="adm-chiprow">
        {SEGMENTS.map(([id, label]) => (
          <button key={id} className={`chip ${segment === id ? "active" : ""}`} aria-pressed={segment === id} onClick={() => setSegment(id)}>
            {label}
          </button>
        ))}
      </div>
      {err && <div className="adm-note">{err}</div>}
      {!data ? (
        <p className="adm-hint">Kraunama…</p>
      ) : data.customers.length === 0 ? (
        <p className="adm-hint">Klientų nėra.</p>
      ) : (
        <div className="crm-table" role="table">
          <div className="crm-row crm-row-head" role="row">
            <span>Klientas</span>
            <span>Kontaktai</span>
            <span>Veiklos</span>
            <span>Iš viso</span>
            <span>Paskutinė</span>
            <span>Laiškai</span>
          </div>
          {data.customers.map((c) => (
            <button key={c.key} className="crm-row" role="row" onClick={() => setSelected(c.key)}>
              <span>
                <strong>{c.name || c.email || c.phone}</strong>
                <small className={`crm-seg seg-${c.segment}`}>{labels.segments[c.segment]}</small>
              </span>
              <span>
                <small>{c.phone || "—"}</small>
                <small>{c.email || "—"}</small>
              </span>
              <span>{c.orders} <small>{labels.kinds[c.lastKind]}</small></span>
              <span>{eur(c.spent)}</span>
              <span>{ago(c.daysSince)}</span>
              <span>{c.consent && c.email ? "✓" : "—"}</span>
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div className="adm-dialog-backdrop" onClick={() => setSelected(null)}>
          <div className="adm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="adm-dialog-head">
              <h4>Kliento kortelė</h4>
              <button onClick={() => setSelected(null)} aria-label="Uždaryti">×</button>
            </div>
            <CustomerCard ckey={selected} />
          </div>
        </div>
      )}
    </div>
  );
}
