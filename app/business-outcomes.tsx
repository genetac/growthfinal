"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Receipt = {
  id: string;
  eventType: string;
  status: "active" | "voided";
  quantity: number;
  amount: number | null;
  currency: string;
  sourceSystem: string;
  provenance: string;
  service: string;
  channel: string;
  association: string;
  relatedActionId: string;
  relatedExperimentId: string;
  occurredAt: string;
  note: string;
  voidReason: string;
};

type Summary = {
  receiptCount: number;
  counts: Record<string, number>;
  revenue: number | null;
  grossProfit: number | null;
  currency: string;
  rates: Record<string, number | null>;
};

type Payload = {
  business: { id: string; name: string; category: string; city: string; country: string };
  items: Receipt[];
  actions: Array<{ id: string; objective: string; actionType: string; status: string }>;
  experiments: Array<{ id: string; actionId: string; hypothesis: string; status: string; outcomeWindowStart: string; outcomeWindowEnd: string }>;
  summary30d: Summary;
  lifetime: Summary;
  boundary: string;
  error?: string;
};

const EVENTS = [
  ["lead.received", "Lead received"],
  ["lead.qualified", "Lead qualified"],
  ["call.received", "Call received"],
  ["form.submitted", "Form submitted"],
  ["booking.created", "Booking created"],
  ["booking.completed", "Booking completed"],
  ["sale.recorded", "Sale recorded"],
  ["revenue.recorded", "Revenue recorded"],
  ["gross_profit.recorded", "Gross profit recorded"],
] as const;

function localDateTimeInput(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function money(value: number | null, currency: string) {
  if (value === null) return "—";
  if (currency === "mixed" || !currency) return `${value.toFixed(2)}${currency === "mixed" ? " · mixed currency" : ""}`;
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value); }
  catch { return `${value.toFixed(2)} ${currency}`; }
}

function percentage(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `${Math.round(value * 1000) / 10}%`;
}

export function BusinessOutcomesWorkspace({ businessId }: { businessId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({
    eventType: "lead.received",
    occurredAt: localDateTimeInput(),
    quantity: "1",
    amount: "",
    currency: "EUR",
    service: "",
    channel: "",
    journeyReference: "",
    subjectReference: "",
    association: "unattributed",
    relatedActionId: "",
    relatedExperimentId: "",
    note: "",
  });

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/business-outcomes?businessId=${encodeURIComponent(businessId)}&includeVoided=true`, { cache: "no-store" });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "Business outcomes could not be loaded.");
      setData(payload);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Business outcomes could not be loaded."); }
  }, [businessId]);

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  const moneyRequired = form.eventType === "revenue.recorded" || form.eventType === "gross_profit.recorded";
  const canSubmit = useMemo(() => !busy && Boolean(form.eventType) && (!moneyRequired || form.amount !== ""), [busy, form.eventType, form.amount, moneyRequired]);

  const record = async () => {
    setBusy("record"); setError(""); setNotice("");
    try {
      const body = {
        businessId,
        operation: "record",
        receipt: {
          eventType: form.eventType,
          occurredAt: new Date(form.occurredAt).toISOString(),
          quantity: Number(form.quantity || 1),
          amount: form.amount === "" ? null : Number(form.amount),
          currency: form.currency,
          service: form.service,
          channel: form.channel,
          journeyReference: form.journeyReference,
          subjectReference: form.subjectReference,
          association: form.association,
          relatedActionId: form.association === "observed-after" ? form.relatedActionId : "",
          relatedExperimentId: form.association === "experiment-window" ? form.relatedExperimentId : "",
          note: form.note,
        },
      };
      const response = await fetch("/api/business-outcomes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Outcome receipt could not be recorded.");
      setNotice("Outcome receipt recorded. Growth OS rebuilt the 30-day/lifetime outcome projection without claiming causality.");
      setForm((old) => ({ ...old, occurredAt: localDateTimeInput(), quantity: "1", amount: "", journeyReference: "", subjectReference: "", note: "" }));
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Outcome receipt could not be recorded."); }
    finally { setBusy(""); }
  };

  const voidReceipt = async (receipt: Receipt) => {
    const reason = window.prompt(`Why should ${receipt.eventType} receipt ${receipt.id} be voided?`);
    if (!reason) return;
    setBusy(receipt.id); setError(""); setNotice("");
    try {
      const response = await fetch("/api/business-outcomes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, operation: "void", receiptId: receipt.id, reason }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Receipt could not be voided.");
      setNotice("Receipt voided. It remains in audit history but is excluded from active outcome summaries.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Receipt could not be voided."); }
    finally { setBusy(""); }
  };

  if (!data) return <main style={{ padding: 18, maxWidth: 900, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}><h1>Business outcomes</h1><p>{error || "Loading…"}</p></main>;
  const recent = data.summary30d;
  return <main style={{ padding: 16, maxWidth: 900, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
    <p><a href={`/clients/${encodeURIComponent(businessId)}/onboarding`}>← Managed-client launch</a> · <a href={`/clients/${encodeURIComponent(businessId)}/allocation`}>Scenario Simulator</a></p>
    <header><small>Growth OS v9.54 · first-party business outcomes</small><h1>{data.business.name}</h1><h2>Leads → bookings → sales</h2><p>Record operational outcomes without storing raw customer PII in the canonical receipt layer.</p></header>
    {error && <p style={{ border: "1px solid #c44", padding: 12, borderRadius: 10 }}>{error}</p>}
    {notice && <p style={{ border: "1px solid #5a5", padding: 12, borderRadius: 10 }}>{notice}</p>}

    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, margin: "18px 0" }}>
      {[
        ["Leads", recent.counts?.["lead.received"] || 0],
        ["Qualified", recent.counts?.["lead.qualified"] || 0],
        ["Bookings", recent.counts?.["booking.created"] || 0],
        ["Completed", recent.counts?.["booking.completed"] || 0],
        ["Sales", recent.counts?.["sale.recorded"] || 0],
        ["Revenue", money(recent.revenue, recent.currency)],
        ["Gross profit", money(recent.grossProfit, recent.currency)],
      ].map(([label, value]) => <article key={String(label)} style={{ border: "1px solid #7775", borderRadius: 12, padding: 12 }}><small>{label}</small><div style={{ fontSize: 24, fontWeight: 700 }}>{String(value)}</div></article>)}
    </section>
    <p>30d lead → qualified {percentage(recent.rates?.leadQualification)} · lead → booking {percentage(recent.rates?.leadToBooking)} · lead → sale {percentage(recent.rates?.leadToSale)} · booking completion {percentage(recent.rates?.bookingCompletion)}</p>

    <section style={{ border: "1px solid #7775", borderRadius: 12, padding: 16, marginTop: 18 }}>
      <h2>Record outcome</h2>
      <p><strong>Privacy boundary:</strong> use an internal CRM/booking reference if you need journey matching. Do not type a customer name, email, phone number or address. References are hashed before storage.</p>
      <label>Outcome<select value={form.eventType} onChange={(e) => setForm((old) => ({ ...old, eventType: e.target.value }))} style={{ display: "block", width: "100%", padding: 10, marginTop: 4 }}>{EVENTS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, marginTop: 10 }}>
        <label>Occurred at<input type="datetime-local" value={form.occurredAt} onChange={(e) => setForm((old) => ({ ...old, occurredAt: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Quantity<input inputMode="numeric" value={form.quantity} onChange={(e) => setForm((old) => ({ ...old, quantity: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>{moneyRequired ? "Amount *" : "Amount (optional)"}<input inputMode="decimal" value={form.amount} onChange={(e) => setForm((old) => ({ ...old, amount: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Currency<input value={form.currency} maxLength={3} onChange={(e) => setForm((old) => ({ ...old, currency: e.target.value.toUpperCase() }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Service / offer<input value={form.service} onChange={(e) => setForm((old) => ({ ...old, service: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Channel<input placeholder="phone, form, booking, walk-in…" value={form.channel} onChange={(e) => setForm((old) => ({ ...old, channel: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Journey reference (hashed)<input value={form.journeyReference} onChange={(e) => setForm((old) => ({ ...old, journeyReference: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Subject reference (hashed)<input value={form.subjectReference} onChange={(e) => setForm((old) => ({ ...old, subjectReference: e.target.value }))} style={{ display: "block", width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
      </div>
      <label style={{ display: "block", marginTop: 10 }}>Association<select value={form.association} onChange={(e) => setForm((old) => ({ ...old, association: e.target.value, relatedActionId: "", relatedExperimentId: "" }))} style={{ display: "block", width: "100%", padding: 10 }}><option value="unattributed">Unattributed</option><option value="observed-after">Observed after a Growth Action</option><option value="experiment-window">Inside a formal experiment window</option></select></label>
      {form.association === "observed-after" && <label style={{ display: "block", marginTop: 10 }}>Growth Action<select value={form.relatedActionId} onChange={(e) => setForm((old) => ({ ...old, relatedActionId: e.target.value }))} style={{ display: "block", width: "100%", padding: 10 }}><option value="">Choose exact action</option>{data.actions.map((action) => <option key={action.id} value={action.id}>{action.objective} · {action.actionType}</option>)}</select></label>}
      {form.association === "experiment-window" && <label style={{ display: "block", marginTop: 10 }}>Experiment<select value={form.relatedExperimentId} onChange={(e) => setForm((old) => ({ ...old, relatedExperimentId: e.target.value }))} style={{ display: "block", width: "100%", padding: 10 }}><option value="">Choose exact experiment</option>{data.experiments.map((experiment) => <option key={experiment.id} value={experiment.id}>{experiment.hypothesis}</option>)}</select></label>}
      <label style={{ display: "block", marginTop: 10 }}>Operational note (no customer PII)<textarea value={form.note} onChange={(e) => setForm((old) => ({ ...old, note: e.target.value }))} rows={3} style={{ display: "block", width: "100%", padding: 10, boxSizing: "border-box" }} /></label>
      <button disabled={!canSubmit} onClick={() => void record()} style={{ marginTop: 12, padding: "10px 14px" }}>{busy === "record" ? "Recording…" : "Record outcome receipt"}</button>
    </section>

    <section style={{ marginTop: 20 }}><h2>Receipt ledger</h2>{data.items.length === 0 ? <p>No outcome receipts yet.</p> : data.items.map((receipt) => <article key={receipt.id} style={{ border: "1px solid #7775", borderRadius: 12, padding: 14, marginTop: 10, opacity: receipt.status === "voided" ? .6 : 1 }}>
      <strong>{receipt.eventType}</strong> · {receipt.quantity}{receipt.amount !== null ? ` · ${money(receipt.amount, receipt.currency)}` : ""}<br />
      <small>{new Date(receipt.occurredAt).toLocaleString()} · {receipt.sourceSystem} · {receipt.provenance}{receipt.service ? ` · ${receipt.service}` : ""}{receipt.channel ? ` · ${receipt.channel}` : ""}</small>
      <p style={{ marginBottom: 6 }}>Association: {receipt.association}{receipt.relatedActionId ? ` · action ${receipt.relatedActionId}` : ""}{receipt.relatedExperimentId ? ` · experiment ${receipt.relatedExperimentId}` : ""}</p>
      {receipt.note && <p>{receipt.note}</p>}
      {receipt.status === "voided" ? <p><strong>Voided:</strong> {receipt.voidReason}</p> : <button disabled={!!busy} onClick={() => void voidReceipt(receipt)}>{busy === receipt.id ? "Voiding…" : "Void incorrect receipt"}</button>}
    </article>)}</section>
    <p style={{ margin: "24px 0", opacity: .72 }}>{data.boundary}</p>
  </main>;
}
