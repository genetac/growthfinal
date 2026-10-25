"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Candidate = {
  actionId: string; opportunityId: string; title: string; category: string; actionType: string; objective: string;
  priorityScore: number; confidence: number; risk: number; effort: number; status: string; verified: boolean;
  expectedValue: { low: number | null; high: number | null; currency: string; period: string; basis: string };
  cost: { amount: number | null; currency: string; basis: string };
  dependencies: string[];
};
type Decision = Candidate & { decision: "ACT" | "DEFER" | "IGNORE"; reason: string; utilityScore: number; goalFit: number; horizonFit: number; capacityFit: number; costAmount: number | null; costCurrency: string; effortHours: number | null };
type Result = {
  scenarioHash: string;
  input: { goal: string; horizonDays: number; budgetAmount: number | null; budgetCurrency: string; availableHours: number | null; maxActions: number | null };
  act: Decision[]; defer: Decision[]; ignore: Decision[]; decisions: Decision[];
  totals: { actionCount: number; budgetUsed: number | null; budgetRemaining: number | null; budgetCurrency: string; hoursUsed: number | null; hoursRemaining: number | null; quantifiedSelectedCount: number; quantifiedDeferredCount: number };
  doNothing: { statement: string; unresolvedQuantifiedActionScenarios: Array<{ actionId: string; title: string; low: number | null; high: number | null; currency: string; period: string; basis: string }> };
  boundary: string;
};
type Payload = {
  business: { id: string; name: string; category: string; city: string; country: string };
  strategyCompilerRun: { id: string; updatedAt: string; opportunityCount: number } | null;
  candidates: Candidate[];
  verifiedActionIds: string[];
  economics: { currency: string; currentWeeklyLeads: number | null; weeklyLeadCapacity: number | null; monthlyMarketingBudget: number | null; growthObjective: string; targetLeadToSaleRate: number | null } | null;
  outcomes30d: { counts: Record<string, number>; revenue: number | null; grossProfit: number | null; currency: string; leadToSaleRate: number | null };
  history: Array<{ id: string; goal: string; createdAt: string; result: Result | null }>;
  boundary: string;
  error?: string;
};

type Override = { costAmount: string; costCurrency: string; effortHours: string; ignore: boolean; ignoreReason: string };

function money(value: number | null, currency: string) {
  if (value === null) return "—";
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value); } catch { return `${value.toFixed(2)} ${currency}`; }
}
function scenarioMoney(item: Candidate["expectedValue"]) {
  if (item.high === null) return "Unquantified";
  return `${money(item.low ?? 0, item.currency)}–${money(item.high, item.currency)} · ${item.period}`;
}

export function ResourceAllocationWorkspace({ businessId }: { businessId: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [form, setForm] = useState({ goal: "balanced", goalNote: "", horizonDays: "30", budgetAmount: "", budgetCurrency: "EUR", availableHours: "", maxActions: "5" });

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/resource-allocation?businessId=${encodeURIComponent(businessId)}`, { cache: "no-store" });
      const payload = await response.json() as Payload;
      if (!response.ok) throw new Error(payload.error || "Allocation workspace could not be loaded.");
      setData(payload);
      if (payload.economics?.currency) setForm((old) => ({ ...old, budgetCurrency: payload.economics!.currency, budgetAmount: old.budgetAmount || (payload.economics!.monthlyMarketingBudget ?? "").toString() }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Allocation workspace could not be loaded."); }
  }, [businessId]);
  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  const ensureOverride = useCallback((candidate: Candidate) => overrides[candidate.actionId] || { costAmount: candidate.cost.amount === null ? "" : String(candidate.cost.amount), costCurrency: candidate.cost.currency || form.budgetCurrency, effortHours: "", ignore: false, ignoreReason: "" }, [form.budgetCurrency, overrides]);
  const setOverride = (candidate: Candidate, patch: Partial<Override>) => setOverrides((old) => ({ ...old, [candidate.actionId]: { ...ensureOverride(candidate), ...patch } }));
  const requiresBudget = form.budgetAmount.trim() !== "";
  const requiresHours = form.availableHours.trim() !== "";
  const missingInputs = useMemo(() => (data?.candidates || []).filter((candidate) => !candidate.verified && candidate.status !== "blocked" && !ensureOverride(candidate).ignore && ((requiresBudget && ensureOverride(candidate).costAmount === "") || (requiresHours && ensureOverride(candidate).effortHours === ""))).length, [data, ensureOverride, requiresBudget, requiresHours]);

  const run = async () => {
    setBusy(true); setError(""); setNotice("");
    try {
      const scenarioOverrides = Object.fromEntries((data?.candidates || []).map((candidate) => {
        const value = ensureOverride(candidate);
        return [candidate.actionId, {
          costAmount: value.costAmount === "" ? null : Number(value.costAmount),
          costCurrency: value.costCurrency,
          effortHours: value.effortHours === "" ? null : Number(value.effortHours),
          ignore: value.ignore,
          ignoreReason: value.ignoreReason,
        }];
      }));
      const response = await fetch("/api/resource-allocation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, scenario: {
        goal: form.goal, goalNote: form.goalNote, horizonDays: Number(form.horizonDays || 30),
        budgetAmount: form.budgetAmount === "" ? null : Number(form.budgetAmount), budgetCurrency: form.budgetCurrency,
        availableHours: form.availableHours === "" ? null : Number(form.availableHours), maxActions: form.maxActions === "" ? null : Number(form.maxActions),
        overrides: scenarioOverrides,
      } }) });
      const payload = await response.json() as { result?: Result; error?: string; duplicate?: boolean };
      if (!response.ok || !payload.result) throw new Error(payload.error || "Scenario could not be compiled.");
      setResult(payload.result);
      setNotice(payload.duplicate ? "This exact scenario already existed; Growth OS returned the prior deterministic result." : "Scenario compiled and stored. ACT/DEFER/IGNORE are planning decisions only; they do not approve or execute Growth Actions.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Scenario could not be compiled."); }
    finally { setBusy(false); }
  };

  if (!data) return <main style={{ padding: 18, maxWidth: 1050, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}><h1>Resource allocation</h1><p>{error || "Loading…"}</p></main>;
  return <main style={{ padding: 16, maxWidth: 1050, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
    <p><a href={`/clients/${encodeURIComponent(businessId)}/onboarding`}>← Managed-client launch</a> · <a href={`/clients/${encodeURIComponent(businessId)}/outcomes`}>Business outcomes</a></p>
    <header><small>Growth OS v9.55 · deterministic scenario allocator</small><h1>{data.business.name}</h1><h2>What should we do with the resources we actually have?</h2><p>Allocate current canonical Growth Actions under an explicit goal, horizon, budget, hours and dependency envelope. This page does not approve or execute anything.</p></header>
    {error && <p style={{ border: "1px solid #c44", padding: 12, borderRadius: 10 }}>{error}</p>}
    {notice && <p style={{ border: "1px solid #5a5", padding: 12, borderRadius: 10 }}>{notice}</p>}
    {!data.strategyCompilerRun && <p style={{ border: "1px solid #d90", padding: 12, borderRadius: 10 }}>No canonical strategy compiler run exists yet. Return to onboarding and compile Next Best Action first.</p>}

    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10, margin: "16px 0" }}>
      <article style={{ border: "1px solid #7775", padding: 12, borderRadius: 12 }}><small>Owner monthly budget</small><div style={{ fontWeight: 700 }}>{money(data.economics?.monthlyMarketingBudget ?? null, data.economics?.currency || "EUR")}</div></article>
      <article style={{ border: "1px solid #7775", padding: 12, borderRadius: 12 }}><small>Weekly lead capacity</small><div style={{ fontWeight: 700 }}>{data.economics?.currentWeeklyLeads ?? "—"} / {data.economics?.weeklyLeadCapacity ?? "—"}</div></article>
      <article style={{ border: "1px solid #7775", padding: 12, borderRadius: 12 }}><small>30d lead → sale</small><div style={{ fontWeight: 700 }}>{data.outcomes30d.leadToSaleRate === null ? "—" : `${Math.round(data.outcomes30d.leadToSaleRate * 1000) / 10}%`}</div></article>
      <article style={{ border: "1px solid #7775", padding: 12, borderRadius: 12 }}><small>Current actions</small><div style={{ fontWeight: 700 }}>{data.candidates.filter((x) => !x.verified).length}</div></article>
    </section>

    <section style={{ border: "1px solid #7775", borderRadius: 12, padding: 16 }}><h2>Scenario</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10 }}>
        <label>Goal<select value={form.goal} onChange={(e) => setForm((old) => ({ ...old, goal: e.target.value }))} style={{ width: "100%", padding: 10 }}><option value="balanced">Balanced growth</option><option value="near-term-leads">Near-term leads</option><option value="bookings">Bookings</option><option value="profitability">Profitability</option><option value="visibility">Visibility</option><option value="conversion">Conversion</option><option value="technical">Technical reliability</option><option value="retention">Retention</option></select></label>
        <label>Horizon days<input inputMode="numeric" value={form.horizonDays} onChange={(e) => setForm((old) => ({ ...old, horizonDays: e.target.value }))} style={{ width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Budget (blank = unconstrained)<input inputMode="decimal" value={form.budgetAmount} onChange={(e) => setForm((old) => ({ ...old, budgetAmount: e.target.value }))} style={{ width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Currency<input value={form.budgetCurrency} maxLength={8} onChange={(e) => setForm((old) => ({ ...old, budgetCurrency: e.target.value.toUpperCase() }))} style={{ width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Available hours (blank = unconstrained)<input inputMode="decimal" value={form.availableHours} onChange={(e) => setForm((old) => ({ ...old, availableHours: e.target.value }))} style={{ width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
        <label>Maximum actions<input inputMode="numeric" value={form.maxActions} onChange={(e) => setForm((old) => ({ ...old, maxActions: e.target.value }))} style={{ width: "100%", padding: 9, boxSizing: "border-box" }} /></label>
      </div>
      <label style={{ display: "block", marginTop: 10 }}>Goal note<textarea rows={2} value={form.goalNote} onChange={(e) => setForm((old) => ({ ...old, goalNote: e.target.value }))} placeholder="Optional operator context; it is stored but does not secretly change deterministic weights." style={{ width: "100%", padding: 10, boxSizing: "border-box" }} /></label>
      {missingInputs > 0 && <p><strong>{missingInputs} action(s)</strong> have unknown constrained cost/hours. They will DEFER unless you enter scenario-local estimates below.</p>}
    </section>

    <section style={{ marginTop: 20 }}><h2>Current Growth Actions</h2>{data.candidates.length === 0 ? <p>No actions in the latest compiler run.</p> : data.candidates.map((candidate) => {
      const o = ensureOverride(candidate);
      return <article key={candidate.actionId} style={{ border: "1px solid #7775", borderRadius: 12, padding: 14, marginTop: 10, opacity: candidate.verified ? .55 : 1 }}>
        <strong>{candidate.title}</strong> · priority {candidate.priorityScore.toFixed(1)} · {candidate.category}<br /><small>{candidate.actionType} · confidence {candidate.confidence.toFixed(1)} · risk {candidate.risk.toFixed(2)}{candidate.verified ? " · VERIFIED COMPLETE" : ""}</small>
        <p>{scenarioMoney(candidate.expectedValue)}</p>
        {!candidate.verified && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 }}>
          <label>Scenario cost<input inputMode="decimal" value={o.costAmount} placeholder="unknown" onChange={(e) => setOverride(candidate, { costAmount: e.target.value })} style={{ width: "100%", padding: 8, boxSizing: "border-box" }} /></label>
          <label>Cost currency<input value={o.costCurrency} onChange={(e) => setOverride(candidate, { costCurrency: e.target.value.toUpperCase() })} style={{ width: "100%", padding: 8, boxSizing: "border-box" }} /></label>
          <label>Effort hours<input inputMode="decimal" value={o.effortHours} placeholder="enter only if time-constrained" onChange={(e) => setOverride(candidate, { effortHours: e.target.value })} style={{ width: "100%", padding: 8, boxSizing: "border-box" }} /></label>
          <label style={{ alignSelf: "end" }}><input type="checkbox" checked={o.ignore} onChange={(e) => setOverride(candidate, { ignore: e.target.checked })} /> Ignore in this scenario</label>
        </div>}
        {o.ignore && !candidate.verified && <input value={o.ignoreReason} onChange={(e) => setOverride(candidate, { ignoreReason: e.target.value })} placeholder="Why are you explicitly ignoring it?" style={{ width: "100%", padding: 8, marginTop: 8, boxSizing: "border-box" }} />}
      </article>;
    })}</section>
    <button disabled={busy || !data.strategyCompilerRun} onClick={() => void run()} style={{ marginTop: 16, padding: "12px 16px", fontWeight: 700 }}>{busy ? "Compiling…" : "Compile resource allocation"}</button>

    {result && <section style={{ marginTop: 24 }}><h2>Scenario result</h2><p><strong>{result.act.length} ACT</strong> · {result.defer.length} DEFER · {result.ignore.length} IGNORE</p><p>Budget used: {result.totals.budgetUsed === null ? "unconstrained" : money(result.totals.budgetUsed, result.totals.budgetCurrency)} · remaining {result.totals.budgetRemaining === null ? "—" : money(result.totals.budgetRemaining, result.totals.budgetCurrency)} · hours used {result.totals.hoursUsed ?? "unconstrained"} · remaining {result.totals.hoursRemaining ?? "—"}</p>
      {result.decisions.map((item) => <article key={item.actionId} style={{ border: "1px solid #7775", borderRadius: 12, padding: 14, marginTop: 10 }}><strong>{item.decision} · {item.title}</strong><br /><small>Utility {item.utilityScore.toFixed(1)} · priority {item.priorityScore.toFixed(1)} · goal fit {item.goalFit.toFixed(2)} · horizon fit {item.horizonFit.toFixed(2)} · capacity fit {item.capacityFit.toFixed(2)}</small><p>{item.reason}</p><p>Cost {item.costAmount === null ? "unknown" : money(item.costAmount, item.costCurrency)} · hours {item.effortHours ?? "unknown/unconstrained"} · EV {scenarioMoney(item.expectedValue)}</p></article>)}
      <article style={{ border: "1px solid #7775", borderRadius: 12, padding: 14, marginTop: 14 }}><h3>What if we do nothing?</h3><p>{result.doNothing.statement}</p>{result.doNothing.unresolvedQuantifiedActionScenarios.map((item) => <p key={item.actionId}><strong>{item.title}</strong>: {money(item.low ?? 0, item.currency)}–{money(item.high, item.currency)} · {item.period}. <small>{item.basis}</small></p>)}</article>
      <p style={{ opacity: .72 }}>{result.boundary}</p>
    </section>}

    {data.history.length > 0 && <section style={{ marginTop: 24 }}><h2>Recent scenarios</h2>{data.history.map((item) => <p key={item.id}><strong>{item.goal}</strong> · {new Date(item.createdAt).toLocaleString()} · {item.result?.act.length ?? 0} ACT / {item.result?.defer.length ?? 0} DEFER</p>)}</section>}
  </main>;
}
