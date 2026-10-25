"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type State = {
  engineVersion: string;
  business: { id: string; name: string; website?: string | null; category?: string | null; city?: string | null; country?: string | null };
  progress: { completed: number; total: number; percent: number; complete: boolean; nextStepId: string | null };
  steps: Array<{ id: string; title: string; detail: string; complete: boolean }>;
  connections: {
    searchConsole: { status: string; property: string; label: string; lastError: string } | null;
    businessProfile: { status: string; location: string; label: string; lastError: string } | null;
    googleAnalytics: { status: string; property: string; label: string; lastError: string } | null;
  };
  economics: { currency: string; profile: Record<string, unknown>; ready: boolean } | null;
  strategy: { opportunityCount: number; nextBestActionId: string; missingEvidence: unknown[] } | null;
  nextAction: { id: string; actionType: string; objective: string; reason: string; confidence: number; risk: number; status: string } | null;
  policy: { autonomyLevel: number; currency: string; maxMonthlySpend: number | null } | null;
  approval: { decision: string; actor: string; updatedAt: string } | null;
  boundary: string;
};

type Property = { property: string; permissionLevel: string };
type Ga4Property = { property: string; displayName: string; account: string; accountDisplayName: string };
type GbpLocation = { name: string; title: string; address?: string };

const numberValue = (value: string) => value.trim() === "" ? null : Number(value);

export function ManagedClientOnboarding({ businessId }: { businessId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [properties, setProperties] = useState<Property[]>([]);
  const [ga4Properties, setGa4Properties] = useState<Ga4Property[]>([]);
  const [locations, setLocations] = useState<GbpLocation[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const response = await fetch(`/api/managed-client-onboarding?businessId=${encodeURIComponent(businessId)}`, { cache: "no-store" });
    const payload = await response.json() as State & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Onboarding could not be loaded.");
    setState(payload);
    const profile = payload.economics?.profile || {};
    setForm((current) => Object.keys(current).length ? current : {
      currency: String(profile.currency || payload.economics?.currency || "EUR"),
      growthObjective: String(profile.growthObjective || ""),
      averageTransactionValue: profile.averageTransactionValue == null ? "" : String(profile.averageTransactionValue),
      grossProfitPerSale: profile.grossProfitPerSale == null ? "" : String(profile.grossProfitPerSale),
      leadToSaleRate: profile.leadToSaleRate == null ? "" : String(Number(profile.leadToSaleRate) * 100),
      visitorToLeadRate: profile.visitorToLeadRate == null ? "" : String(Number(profile.visitorToLeadRate) * 100),
      phoneCallCloseRate: profile.phoneCallCloseRate == null ? "" : String(Number(profile.phoneCallCloseRate) * 100),
      bookingCloseRate: profile.bookingCloseRate == null ? "" : String(Number(profile.bookingCloseRate) * 100),
      currentWeeklyLeads: profile.currentWeeklyLeads == null ? "" : String(profile.currentWeeklyLeads),
      weeklyLeadCapacity: profile.weeklyLeadCapacity == null ? "" : String(profile.weeklyLeadCapacity),
      monthlyMarketingBudget: profile.monthlyMarketingBudget == null ? "" : String(profile.monthlyMarketingBudget),
      priorityServices: Array.isArray(profile.priorityServices) ? profile.priorityServices.join(", ") : "",
      highestMarginServices: Array.isArray(profile.highestMarginServices) ? profile.highestMarginServices.join(", ") : "",
      seasonality: String(profile.seasonality || ""),
    });
  }, [businessId]);

  useEffect(() => { queueMicrotask(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Load failed.")); }); }, [load]);

  const operation = async (name: string, extra: Record<string, unknown> = {}) => {
    setBusy(name); setError(""); setNotice("");
    try {
      const response = await fetch("/api/managed-client-onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, operation: name, ...extra }) });
      const payload = await response.json() as { onboarding?: State; error?: string };
      if (!response.ok || !payload.onboarding) throw new Error(payload.error || "Operation failed.");
      setState(payload.onboarding);
      setNotice("Saved. The launch path was recalculated from durable records.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Operation failed."); }
    finally { setBusy(""); }
  };

  const loadProperties = async () => {
    setBusy("properties"); setError("");
    try {
      const response = await fetch(`/api/connections/google-search-console/properties?businessId=${encodeURIComponent(businessId)}`);
      const payload = await response.json() as { properties?: Property[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Properties could not be loaded.");
      setProperties(payload.properties || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Properties could not be loaded."); }
    finally { setBusy(""); }
  };
  const selectProperty = async (property: string) => {
    setBusy("select-property"); setError("");
    try {
      const response = await fetch("/api/connections/google-search-console/properties", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, property }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Property could not be selected.");
      setProperties([]); await load(); setNotice("Search Console property selected. Sync first-party measurements next.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Property selection failed."); }
    finally { setBusy(""); }
  };
  const loadGa4Properties = async () => {
    setBusy("ga4-properties"); setError("");
    try {
      const response = await fetch(`/api/connections/google-analytics/properties?businessId=${encodeURIComponent(businessId)}`);
      const payload = await response.json() as { properties?: Ga4Property[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "GA4 properties could not be loaded.");
      setGa4Properties(payload.properties || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "GA4 properties could not be loaded."); }
    finally { setBusy(""); }
  };
  const selectGa4Property = async (property: string) => {
    setBusy("select-ga4-property"); setError("");
    try {
      const response = await fetch("/api/connections/google-analytics/properties", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, property }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "GA4 property could not be selected.");
      setGa4Properties([]); await load(); setNotice("GA4 property selected. Sync first-party analytics measurements next.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "GA4 property selection failed."); }
    finally { setBusy(""); }
  };
  const loadLocations = async () => {
    setBusy("locations"); setError("");
    try {
      const response = await fetch(`/api/connections/google-business-profile/locations?businessId=${encodeURIComponent(businessId)}`);
      const payload = await response.json() as { locations?: GbpLocation[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Locations could not be loaded.");
      setLocations(payload.locations || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Locations could not be loaded."); }
    finally { setBusy(""); }
  };
  const selectLocation = async (locationName: string) => {
    setBusy("select-location"); setError("");
    try {
      const response = await fetch("/api/connections/google-business-profile/locations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, locationName }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Location could not be selected.");
      setLocations([]); await load(); setNotice("Business Profile location selected. Sync first-party measurements next.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Location selection failed."); }
    finally { setBusy(""); }
  };

  const economicsPayload = useMemo(() => ({
    currency: form.currency || "EUR",
    growthObjective: form.growthObjective || "",
    averageTransactionValue: numberValue(form.averageTransactionValue || ""),
    grossProfitPerSale: numberValue(form.grossProfitPerSale || ""),
    leadToSaleRate: numberValue(form.leadToSaleRate || ""),
    visitorToLeadRate: numberValue(form.visitorToLeadRate || ""),
    phoneCallCloseRate: numberValue(form.phoneCallCloseRate || ""),
    bookingCloseRate: numberValue(form.bookingCloseRate || ""),
    currentWeeklyLeads: numberValue(form.currentWeeklyLeads || ""),
    weeklyLeadCapacity: numberValue(form.weeklyLeadCapacity || ""),
    monthlyMarketingBudget: numberValue(form.monthlyMarketingBudget || ""),
    priorityServices: form.priorityServices || "",
    highestMarginServices: form.highestMarginServices || "",
    seasonality: form.seasonality || "",
  }), [form]);

  if (!state) return <main style={{ padding: 20, maxWidth: 760, margin: "0 auto" }}><h1>Managed client onboarding</h1><p>{error || "Loading…"}</p></main>;
  const gsc = state.connections.searchConsole;
  const ga4 = state.connections.googleAnalytics;
  const gbp = state.connections.businessProfile;
  return <main style={{ padding: 16, maxWidth: 820, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
    <a href="/prospects">← Prospect queue</a>
    <header style={{ margin: "18px 0" }}><small>Growth OS v{state.engineVersion} · managed-client launch</small><h1 style={{ margin: "5px 0" }}>{state.business.name}</h1><p>{state.progress.completed}/{state.progress.total} verified steps · {state.progress.percent}%</p><progress value={state.progress.completed} max={state.progress.total} style={{ width: "100%", height: 16 }} /></header>
    {error && <p style={{ padding: 12, border: "1px solid #c33", borderRadius: 10 }}>{error}</p>}
    {notice && <p style={{ padding: 12, border: "1px solid #5a5", borderRadius: 10 }}>{notice}</p>}
    <section style={{ display: "grid", gap: 10 }}>{state.steps.map((step) => <article key={step.id} style={{ padding: 14, border: `1px solid ${step.complete ? "#6a6" : state.progress.nextStepId === step.id ? "#aa7" : "#7775"}`, borderRadius: 12 }}><strong>{step.complete ? "✓" : "○"} {step.title}</strong><p style={{ marginBottom: 0 }}>{step.detail}</p></article>)}</section>

    <section style={{ marginTop: 24, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>1. First-party Google measurement</h2>
      <h3>Search Console</h3>
      {!gsc || ["disconnected", "error"].includes(gsc.status) ? <a href={`/api/connections/google-search-console/start?businessId=${encodeURIComponent(businessId)}`}><button>Connect Search Console</button></a> : null}
      {gsc?.status === "needs_property" ? <button disabled={!!busy} onClick={() => void loadProperties()}>{busy === "properties" ? "Loading…" : "Choose Search Console property"}</button> : null}
      {gsc?.status === "connected" ? <><p><strong>{gsc.label || gsc.property}</strong></p><button disabled={!!busy} onClick={() => void operation("sync-search-console")}>{busy === "sync-search-console" ? "Syncing…" : "Sync Search Console evidence"}</button></> : null}
      {properties.map((item) => <button key={item.property} style={{ display: "block", width: "100%", marginTop: 8, textAlign: "left" }} onClick={() => void selectProperty(item.property)}>{item.property} · {item.permissionLevel}</button>)}
      <h3>Google Analytics 4</h3>
      {!ga4 || ["disconnected", "error"].includes(ga4.status) ? <a href={`/api/connections/google-analytics/start?businessId=${encodeURIComponent(businessId)}`}><button>Connect GA4</button></a> : null}
      {ga4?.status === "needs_property" ? <button disabled={!!busy} onClick={() => void loadGa4Properties()}>{busy === "ga4-properties" ? "Loading…" : "Choose GA4 property"}</button> : null}
      {ga4?.status === "connected" ? <><p><strong>{ga4.label || ga4.property}</strong></p><button disabled={!!busy} onClick={() => void operation("sync-ga4")}>{busy === "sync-ga4" ? "Syncing…" : "Sync GA4 evidence"}</button></> : null}
      {ga4Properties.map((item) => <button key={item.property} style={{ display: "block", width: "100%", marginTop: 8, textAlign: "left" }} onClick={() => void selectGa4Property(item.property)}>{item.displayName} · {item.accountDisplayName || item.account}</button>)}
      <h3>Google Business Profile</h3>
      {!gbp || ["disconnected", "error"].includes(gbp.status) ? <a href={`/api/connections/google-business-profile/start?businessId=${encodeURIComponent(businessId)}`}><button>Connect Business Profile</button></a> : null}
      {gbp?.status === "needs_location" ? <button disabled={!!busy} onClick={() => void loadLocations()}>{busy === "locations" ? "Loading…" : "Choose Business Profile location"}</button> : null}
      {gbp?.status === "connected" ? <><p><strong>{gbp.label || gbp.location}</strong></p><button disabled={!!busy} onClick={() => void operation("sync-business-profile")}>{busy === "sync-business-profile" ? "Syncing…" : "Sync GBP Performance evidence"}</button></> : null}
      {locations.map((item) => <button key={item.name} style={{ display: "block", width: "100%", marginTop: 8, textAlign: "left" }} onClick={() => void selectLocation(item.name)}>{item.title}{item.address ? ` · ${item.address}` : ""}</button>)}
    </section>

    <section style={{ marginTop: 16, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>2. Owner economics + capacity</h2><p>Use what the owner actually knows. Leave unknown values blank.</p>
      {[["growthObjective","Growth objective"],["averageTransactionValue","Average transaction value"],["grossProfitPerSale","Gross profit per sale"],["leadToSaleRate","Lead → sale %"],["visitorToLeadRate","Visitor → lead %"],["phoneCallCloseRate","Phone close %"],["bookingCloseRate","Booking close %"],["currentWeeklyLeads","Current weekly leads"],["weeklyLeadCapacity","Weekly lead capacity"],["monthlyMarketingBudget","Monthly marketing budget"],["priorityServices","Priority services (comma-separated)"],["highestMarginServices","Highest-margin services"],["seasonality","Seasonality"]].map(([key,label]) => <label key={key} style={{ display: "block", margin: "10px 0" }}><span style={{ display: "block", fontWeight: 600 }}>{label}</span><input inputMode={key.includes("Rate") || ["averageTransactionValue","grossProfitPerSale","currentWeeklyLeads","weeklyLeadCapacity","monthlyMarketingBudget"].includes(key) ? "decimal" : "text"} value={form[key] || ""} onChange={(e) => setForm((old) => ({ ...old, [key]: e.target.value }))} style={{ width: "100%", padding: 10, boxSizing: "border-box" }} /></label>)}
      <button disabled={!!busy || !form.growthObjective} onClick={() => void operation("save-economics", { profile: economicsPayload })}>{busy === "save-economics" ? "Saving…" : "Save owner economics"}</button>
    </section>

    <section style={{ marginTop: 16, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>3. Compile the first growth decision</h2>
      <button disabled={!!busy} onClick={() => void operation("compile-strategy")}>{busy === "compile-strategy" ? "Compiling…" : "Compile Next Best Action"}</button>
      {state.nextAction && <article style={{ marginTop: 12 }}><small>NEXT BEST ACTION</small><h3>{state.nextAction.objective}</h3><p>{state.nextAction.reason}</p><p>Confidence {Math.round(state.nextAction.confidence)} · risk {Math.round(state.nextAction.risk * 100)}%</p></article>}
    </section>

    <section style={{ marginTop: 16, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>4. Policy + approval</h2>
      {!state.policy ? <button disabled={!!busy} onClick={() => void operation("initialize-policy")}>{busy === "initialize-policy" ? "Saving…" : "Initialize Approval Autopilot policy"}</button> : <p>Autonomy Level {state.policy.autonomyLevel}. External effects still require approval.</p>}
      {state.nextAction && state.policy && state.approval?.decision !== "approved" ? <button disabled={!!busy} onClick={() => { if (window.confirm("Approve the current immutable Growth Action contract? This is execution permission for this action, not a blanket approval.")) void operation("approve-first-action"); }}>{busy === "approve-first-action" ? "Approving…" : "Approve first Growth Action"}</button> : null}
      {state.approval?.decision === "approved" && <p><strong>✓ Current Growth Action approved.</strong> Execution still follows connector, budget, risk and workflow gates.</p>}
    </section>
    <section style={{ marginTop: 16, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>5. Governed website execution</h2>
      <p>When the current Next Best Action requires a website change, bind it to an exact WordPress page/post and exact approved fields before execution. Generic recommendations are not directly writable.</p>
      <p><a href={`/clients/${encodeURIComponent(businessId)}/website-execution`}>Open WordPress execution workspace →</a></p>
    </section>
    <section style={{ marginTop: 16, padding: 16, border: "1px solid #7775", borderRadius: 12 }}><h2>6. Business outcome receipts</h2>
      <p>Record first-party or owner-confirmed leads, bookings, sales, revenue and gross profit. Growth OS keeps these observational and never converts “recorded after” into a causal claim.</p>
      <p><a href={`/clients/${encodeURIComponent(businessId)}/outcomes`}>Open Leads → Bookings → Sales workspace →</a></p>
      <p><a href={`/clients/${encodeURIComponent(businessId)}/allocation`}>Open Scenario Simulator + Resource Allocation →</a></p>
    </section>
    <p style={{ margin: "22px 0", opacity: .75 }}>{state.boundary}</p>
    <p><a href="/launch-readiness">Check production launch readiness →</a></p>
  </main>;
}
