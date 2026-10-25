"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { InternalAIJobRecipeId, MobileOperatorSnapshot, MobileOperatorTab, PreparedBlueprintAssetPack } from "@/lib/types";
import { listMobileOutbox, networkLikelyUnavailable, queueMobileOutbox, removeMobileOutbox, type MobileOutboxRecord } from "./mobile-offline-outbox";

const knownTabs: Array<{ id: MobileOperatorTab; label: string }> = [
  { id: "research", label: "Control" }, { id: "sources", label: "Sources" }, { id: "keywords", label: "Keywords" }, { id: "authority", label: "Authority" }, { id: "plan", label: "Plan" }, { id: "today", label: "Today" }, { id: "evidence", label: "Evidence" }, { id: "ai-drafts", label: "AI" }, { id: "approvals", label: "Approvals" }, { id: "business", label: "Business" },
];
const tabs = knownTabs.filter((item) => ["research", "sources", "plan", "ai-drafts", "business"].includes(item.id));

const SCOUT_EXTENSION_ID = "lndpjngnchkejpgabamdeofpjphafolm";
type ScoutIntelligenceProfileV4C = { mode: "hybrid" | "device-ai"; hostedOrigin: string; legacyDirectAiEnabled: boolean; legacyCredentialsPresent: boolean; legacyCredentialCount: number; activeBusiness?: { businessId?: string; name?: string } | null; boundary: string };
type Ga4PropertyOption = { property: string; displayName: string; account: string; accountDisplayName: string };
type ScoutChromeRuntime = {
  lastError?: { message?: string };
  sendMessage?: (
    extensionId: string,
    message: Record<string, unknown>,
    callback: (response: unknown) => void,
  ) => void;
};
type ScoutWindow = Window & { chrome?: { runtime?: ScoutChromeRuntime } };

function responseRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function responseError(value: unknown, fallback: string) {
  const message = responseRecord(value).error;
  return typeof message === "string" && message.trim() ? message : fallback;
}

function scoutMessageV4C<T = unknown>(message: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      const runtime = (window as ScoutWindow).chrome?.runtime;
      if (!runtime?.sendMessage) return reject(new Error("Scout extension bridge is not available in this browser tab."));
      runtime.sendMessage(SCOUT_EXTENSION_ID, message, (response: unknown) => {
        const lastError = runtime.lastError;
        if (lastError) return reject(new Error(lastError.message || "Scout extension did not respond."));
        if (responseRecord(response).ok !== true) return reject(new Error(responseError(response, "Scout bridge request failed.")));
        resolve(response as T);
      });
    } catch (error) { reject(error); }
  });
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
  const payload = await response.json() as unknown;
  if (!response.ok) throw new Error(responseError(payload, "Request failed."));
  return payload as T;
}

function parseJsonObject(value: string) { try { const parsed = JSON.parse(value || "{}"); return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {}; } catch { return {}; } }
function compactNumber(value: number | null | undefined) { return Number.isFinite(Number(value)) ? new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Number(value)) : "—"; }

async function formFetch<T>(url: string, form: FormData): Promise<T> {
  const response = await fetch(url, { method: "POST", body: form, cache: "no-store" });
  const payload = await response.json() as unknown;
  if (!response.ok) throw new Error(responseError(payload, "Request failed."));
  return payload as T;
}

async function shareOnPhone(input: { title: string; text: string; url?: string }) {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    await navigator.share({ title: input.title, text: input.text, ...(input.url ? { url: input.url } : {}) });
    return "shared" as const;
  }
  const fallback = [input.text, input.url || ""].filter(Boolean).join("\n\n");
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(fallback);
    return "copied" as const;
  }
  throw new Error("Sharing is not available in this browser.");
}

async function showPhoneNotification(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (localStorage.getItem("growth-os-mobile-notifications") !== "enabled") return false;
  if (Notification.permission !== "granted") return false;
  const registration = await navigator.serviceWorker?.getRegistration("/mobile");
  if (registration?.showNotification) {
    await registration.showNotification(title, { body, icon: "/icons/growth-os-192.png", badge: "/icons/growth-os-192.png", data: { url: "/mobile" }, tag: "growth-os-completion" });
  } else {
    new Notification(title, { body, icon: "/icons/growth-os-192.png" });
  }
  return true;
}

export function MobileOperatorWorkspace() {
  const [data, setData] = useState<MobileOperatorSnapshot | null>(null);
  const [tab, setTab] = useState<MobileOperatorTab>("today");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [scoutProfile, setScoutProfile] = useState<ScoutIntelligenceProfileV4C | null>(null);
  const [scoutReachable, setScoutReachable] = useState<boolean | null>(null);
  const [researchObservation, setResearchObservation] = useState({ blockKey: "competitors", observation: "", sourceUrl: "" });
  const [researchAttachment, setResearchAttachment] = useState<File | null>(null);
  const [pendingOutbox, setPendingOutbox] = useState(0);
  const [syncingOutbox, setSyncingOutbox] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [assetPack, setAssetPack] = useState<PreparedBlueprintAssetPack | null>(null);
  const [blueprintResult, setBlueprintResult] = useState({ actionId: "", observation: "", sourceUrl: "" });
  const [ga4Properties, setGa4Properties] = useState<Ga4PropertyOption[]>([]);

  const load = useCallback(async (businessId?: string, preferredTab?: MobileOperatorTab) => {
    setError("");
    try {
      const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
      const next = await jsonFetch<MobileOperatorSnapshot>(`/api/mobile-operator${query}`);
      setData(next); setTab(preferredTab || next.lastMobileTab || "today");
      if (next.activeBusiness && typeof window !== "undefined") {
        try {
          const runtime = (window as ScoutWindow).chrome?.runtime;
          runtime?.sendMessage?.("lndpjngnchkejpgabamdeofpjphafolm", { type: "growth-os-set-active-business-v4b", businessId: next.activeBusiness.id, name: next.activeBusiness.name }, () => void runtime.lastError);
        } catch {}
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Mobile workspace could not load."); }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get("tab") as MobileOperatorTab | null;
    const safeTab = knownTabs.some((item) => item.id === requestedTab) ? requestedTab || undefined : undefined;
    queueMicrotask(() => { void load(params.get("businessId") || undefined, safeTab); });
  }, [load]);

  const refreshScout = useCallback(async () => {
    try {
      const response = await scoutMessageV4C<{ ok: true; profile: ScoutIntelligenceProfileV4C }>({ type: "growth-os-get-scout-intelligence-v4c" });
      setScoutProfile(response.profile); setScoutReachable(true);
    } catch { setScoutProfile(null); setScoutReachable(false); }
  }, []);

  useEffect(() => { queueMicrotask(() => { void refreshScout(); }); }, [refreshScout, data?.activeBusinessId]);

  useEffect(() => {
    queueMicrotask(() => setNotificationsEnabled(typeof window !== "undefined" && "Notification" in window && localStorage.getItem("growth-os-mobile-notifications") === "enabled" && Notification.permission === "granted"));
  }, []);

  const refreshOutboxCount = useCallback(async () => {
    try { setPendingOutbox((await listMobileOutbox()).length); } catch { setPendingOutbox(0); }
  }, []);

  const sendQueuedRecord = useCallback(async (record: MobileOutboxRecord) => {
    if (record.kind === "research-evidence") {
      const form = new FormData();
      for (const [key, value] of Object.entries(record.payload)) form.set(key, value);
      if (record.attachment?.blob) form.set("attachment", record.attachment.blob, record.attachment.fileName);
      await formFetch("/api/mobile-operator/research-evidence", form);
      return;
    }
    await jsonFetch("/api/mobile-operator/blueprint-action", { method: "POST", body: JSON.stringify(record.payload) });
  }, []);

  const flushOutbox = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    setSyncingOutbox(true);
    let synced = 0;
    try {
      const records = await listMobileOutbox();
      for (const record of records) {
        try {
          await sendQueuedRecord(record);
          await removeMobileOutbox(record.id);
          synced += 1;
        } catch (cause) {
          if (networkLikelyUnavailable(cause)) break;
          setError(cause instanceof Error ? `Pending phone item needs attention: ${cause.message}` : "A pending phone item could not sync.");
          break;
        }
      }
      await refreshOutboxCount();
      if (synced && data?.activeBusinessId) {
        await load(data.activeBusinessId, tab);
        await showPhoneNotification("Growth OS synced", `${synced} pending phone item${synced === 1 ? "" : "s"} synchronized.`);
      }
    } finally { setSyncingOutbox(false); }
  }, [data?.activeBusinessId, load, refreshOutboxCount, sendQueuedRecord, tab]);

  useEffect(() => {
    queueMicrotask(() => { void refreshOutboxCount().then(() => { if (navigator.onLine) void flushOutbox(); }); });
    const online = () => void flushOutbox();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [flushOutbox, refreshOutboxCount]);

  const enableNotifications = async () => {
    if (!("Notification" in window)) { setError("Notifications are not supported by this phone browser."); return; }
    const permission = await Notification.requestPermission();
    const enabled = permission === "granted";
    localStorage.setItem("growth-os-mobile-notifications", enabled ? "enabled" : "disabled");
    setNotificationsEnabled(enabled);
    if (!enabled) setError("Notification permission was not granted. Growth OS will continue working without notifications.");
  };

  const shareGrowthText = async (title: string, text: string, url?: string) => {
    setShareStatus("");
    try {
      const result = await shareOnPhone({ title, text, url });
      setShareStatus(result === "shared" ? "Shared from phone." : "Copied to clipboard.");
      window.setTimeout(() => setShareStatus(""), 2500);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not share this item."); }
  };

  const openScoutSurface = async (surface: "maps" | "scout") => {
    setBusy(`scout:${surface}`); setError("");
    try {
      await scoutMessageV4C({ type: surface === "maps" ? "growth-os-open-google-maps-v4c" : "growth-os-open-scout-v4c" });
      await refreshScout();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Scout bridge action failed."); }
    finally { setBusy(""); }
  };

  const chooseBusiness = async (businessId: string) => { setBusy("business"); try { const next = await jsonFetch<MobileOperatorSnapshot>("/api/mobile-operator", { method: "PATCH", body: JSON.stringify({ businessId, tab }) }); setData(next); setError(""); } catch (cause) { setError(cause instanceof Error ? cause.message : "Business could not be selected."); } finally { setBusy(""); } };
  const chooseTab = async (nextTab: MobileOperatorTab) => { setTab(nextTab); void jsonFetch("/api/mobile-operator", { method: "PATCH", body: JSON.stringify({ tab: nextTab }) }).catch(() => {}); };
  const prepare = async (commitmentId: string, recipeId: InternalAIJobRecipeId) => {
    if (!data?.activeBusinessId) return;
    const key = `${commitmentId}:${recipeId}`; setBusy(key); setError("");
    try { await jsonFetch("/api/mobile-operator/ai-draft", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, commitmentId, recipeId, verificationMode: "recipe-default" }) }); await load(data.activeBusinessId); setTab("ai-drafts"); await showPhoneNotification("AI draft ready", "Growth OS finished the requested evidence-bound AI draft."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "AI draft could not be prepared."); }
    finally { setBusy(""); }
  };

  const runZeroBudgetAI = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("zero-budget-ai"); setError("");
    try {
      const response = await jsonFetch<{ snapshot: MobileOperatorSnapshot }>("/api/mobile-operator/zero-budget-ai", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId }) });
      setData(response.snapshot); setTab("plan");
      await showPhoneNotification("Zero-Budget plan enriched", `AI enrichment finished for ${data.activeBusiness?.name || "the business"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Zero-Budget AI enrichment could not complete."); }
    finally { setBusy(""); }
  };

  const runSeoGeoMasterReview = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("seo-geo-master-review"); setError("");
    try {
      const response = await jsonFetch<{ snapshot: MobileOperatorSnapshot }>("/api/mobile-operator/seo-geo-review", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId }) });
      setData(response.snapshot); setTab("plan");
      await showPhoneNotification("SEO/GEO Master Review ready", `DeepSeek/AI reviewed the current evidence-bound master plan for ${data.activeBusiness?.name || "the business"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "SEO/GEO Master Review could not complete."); }
    finally { setBusy(""); }
  };

  const runProviderEvidence = async (profile: "credit-saver" | "complete") => {
    if (!data?.activeBusinessId) return;
    setBusy(`provider:${profile}`); setError("");
    try {
      await jsonFetch("/api/provider-evidence", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, profile, budgetLimitUsd: profile === "credit-saver" ? 0.5 : 2 }) });
      await load(data.activeBusinessId, "sources");
      setTab("sources");
      await showPhoneNotification("Visibility research complete", `${profile === "credit-saver" ? "Credit-saver" : "Complete"} source research finished for ${data.activeBusiness?.name || "the business"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Provider research could not complete."); }
    finally { setBusy(""); }
  };

  const loadGa4Properties = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("ga4-properties"); setError("");
    try {
      const response = await jsonFetch<{ properties: Ga4PropertyOption[] }>(`/api/connections/google-analytics/properties?businessId=${encodeURIComponent(data.activeBusinessId)}`);
      setGa4Properties(response.properties || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "GA4 properties could not be loaded."); }
    finally { setBusy(""); }
  };

  const selectGa4Property = async (property: string) => {
    if (!data?.activeBusinessId) return;
    setBusy("ga4-select"); setError("");
    try {
      await jsonFetch("/api/connections/google-analytics/properties", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, property }) });
      setGa4Properties([]); await load(data.activeBusinessId, "sources");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "GA4 property could not be selected."); }
    finally { setBusy(""); }
  };

  const syncGa4 = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("ga4-sync"); setError("");
    try {
      await jsonFetch("/api/measurements/sync", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, providerId: "ga4" }) });
      await load(data.activeBusinessId, "sources");
      await showPhoneNotification("GA4 evidence synced", `Fresh GA4 measurements are available for ${data.activeBusiness?.name || "the business"}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "GA4 evidence could not be synchronized."); }
    finally { setBusy(""); }
  };

  const startResearch = async (operation: "start" | "restart" = "start") => {
    if (!data?.activeBusinessId) return;
    setBusy("research-sprint"); setError("");
    try {
      const next = await jsonFetch<MobileOperatorSnapshot>("/api/mobile-operator/research", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, operation }) });
      setData(next); setTab("research");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Research sprint could not be started."); }
    finally { setBusy(""); }
  };

  const saveResearchEvidence = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("research-evidence"); setError("");
    const payload = { businessId: data.activeBusinessId, ...researchObservation };
    try {
      if (navigator.onLine === false) throw new TypeError("Failed to fetch: phone is offline");
      const form = new FormData();
      for (const [key, value] of Object.entries(payload)) form.set(key, value);
      if (researchAttachment) form.set("attachment", researchAttachment);
      await formFetch("/api/mobile-operator/research-evidence", form);
      setResearchObservation((current) => ({ ...current, observation: "", sourceUrl: "" }));
      setResearchAttachment(null);
      await load(data.activeBusinessId, "research");
      setTab("research");
    } catch (cause) {
      if (networkLikelyUnavailable(cause)) {
        await queueMobileOutbox({
          kind: "research-evidence",
          businessId: data.activeBusinessId,
          payload,
          attachment: researchAttachment ? { blob: researchAttachment, fileName: researchAttachment.name, contentType: researchAttachment.type || "application/octet-stream" } : null,
        });
        setResearchObservation((current) => ({ ...current, observation: "", sourceUrl: "" }));
        setResearchAttachment(null);
        await refreshOutboxCount();
        setError("Offline: evidence saved safely on this phone and will sync automatically when the connection returns.");
      } else setError(cause instanceof Error ? cause.message : "Research evidence could not be recorded.");
    } finally { setBusy(""); }
  };

  const blueprintOperation = async (actionId: string, operation: "prepare" | "applied" | "reopen" | "still-missing" | "rescan-requested" | "observe-complete", extra: Record<string, string> = {}) => {
    if (!data?.activeBusinessId) return;
    const key = `blueprint:${operation}:${actionId}`; setBusy(key); setError("");
    const payload = { businessId: data.activeBusinessId, actionId, operation, ...extra };
    try {
      if (navigator.onLine === false) throw new TypeError("Failed to fetch: phone is offline");
      const next = await jsonFetch<MobileOperatorSnapshot>("/api/mobile-operator/blueprint-action", { method: "POST", body: JSON.stringify(payload) });
      setData(next); setTab("research");
      if (operation === "observe-complete" || operation === "still-missing") setBlueprintResult({ actionId: "", observation: "", sourceUrl: "" });
    } catch (cause) {
      if (networkLikelyUnavailable(cause)) {
        await queueMobileOutbox({ kind: "blueprint-action", businessId: data.activeBusinessId, payload });
        await refreshOutboxCount();
        setError("Offline: this manual action was queued on the phone and will sync automatically.");
        if (operation === "observe-complete" || operation === "still-missing") setBlueprintResult({ actionId: "", observation: "", sourceUrl: "" });
      } else setError(cause instanceof Error ? cause.message : "Blueprint manual state could not be recorded.");
    } finally { setBusy(""); }
  };

  const openAssetPack = async (actionId: string) => {
    if (!data?.activeBusinessId) return;
    setBusy(`asset:${actionId}`); setError("");
    try {
      const response = await jsonFetch<{ assetPack: PreparedBlueprintAssetPack }>(`/api/mobile-operator/blueprint-asset?businessId=${encodeURIComponent(data.activeBusinessId)}&actionId=${encodeURIComponent(actionId)}`);
      setAssetPack(response.assetPack);
      await blueprintOperation(actionId, "prepare");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Blueprint asset pack could not be prepared."); }
    finally { setBusy(""); }
  };

  const rescanBlueprintAction = async (actionId: string) => {
    await blueprintOperation(actionId, "rescan-requested");
    setBlueprintResult((current) => ({ ...current, actionId }));
    await openScoutSurface("scout");
  };

  const compileProgramAction = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("program-action"); setError("");
    try {
      await jsonFetch("/api/program-actions", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId }) });
      await load(data.activeBusinessId, "approvals");
      setTab("approvals");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Program-scoped GrowthAction could not be compiled."); }
    finally { setBusy(""); }
  };

  const checkpointClosedLoop = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("phase8-certification"); setError("");
    try {
      await jsonFetch("/api/real-client-certification", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, operation: "checkpoint" }) });
      await load(data.activeBusinessId, tab);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Real-client closed-loop checkpoint could not be recorded."); }
    finally { setBusy(""); }
  };

  const armProductionClient = async () => {
    if (!data?.activeBusinessId) return;
    setBusy("phase9-activation"); setError("");
    try {
      await jsonFetch("/api/real-client-activation", { method: "POST", body: JSON.stringify({ businessId: data.activeBusinessId, operation: "arm" }) });
      await load(data.activeBusinessId, "today");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Real-client production activation could not be armed."); }
    finally { setBusy(""); }
  };

  const currentWindows = useMemo(() => data?.executionPlan?.windows || [], [data]);
  const nowItems = currentWindows.find((window) => window.key === "now")?.items || [];
  const nextItems = currentWindows.find((window) => window.key === "next-7-days")?.items || [];
  const blockedItems = currentWindows.find((window) => window.key === "blocked")?.items || [];
  const businessMeasurements = useMemo(() => data?.providerMeasurements || [], [data]);
  const measuredByProvider = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of businessMeasurements) counts.set(row.providerId, (counts.get(row.providerId) || 0) + 1);
    return [...counts.entries()].sort((a,b) => b[1]-a[1]);
  }, [businessMeasurements]);
  const keywords = data?.growthBlueprint?.keywords || [];
  const authorityOpportunities = data?.growthBlueprint?.authorityOpportunities || [];
  const planActions = data?.growthBlueprint?.nextActions || [];
  const zeroBudget = data?.zeroBudgetPlan || null;
  const masterPlan = data?.seoGeoMasterPlan || null;
  const analysisSummary = data?.analysisArtifacts || null;
  const publicDiscoveryLanguage = (data?.evidence || []).filter((row) => row.field === "search.observedMarketLanguage");
  const publicDiscoveryCompetitors = (data?.evidence || []).filter((row) => row.field === "search.competitorCandidate" || row.field === "search.competitorPageSignals");
  const publicDiscoveryAuthority = (data?.evidence || []).filter((row) => row.field === "authority.publicResearchCandidate");
  const ga4Connection = data?.providerConnections.find((row) => row.providerId === "ga4") || null;

  if (!data) return <main className="mobile-operator-shell"><div className="mobile-loading">Loading Mobile Operator Mode…</div></main>;
  const activeBusinessName = data.activeBusiness?.name || "Business";
  const seoGeoMasterReview = data.seoGeoMasterReview;

  return <main className="mobile-operator-shell">
    <header className="mobile-operator-header">
      <div><span className="mobile-kicker">Growth OS · Phone operator</span><h1>{data.activeBusiness?.name || "Choose a business"}</h1><p>{data.activeBusiness ? `${data.activeBusiness.category} · ${data.activeBusiness.city}` : "Pin one managed business to begin."}</p></div>
      <a className="mobile-desktop-link" href="/app">Full OS</a>
    </header>
    <div className="mobile-scout-actions" aria-label="Scout quick navigation">
      <button onClick={() => void openScoutSurface("maps")} disabled={busy === "scout:maps"}>{busy === "scout:maps" ? "Opening…" : "← Maps"}</button>
      <button onClick={() => void openScoutSurface("scout")} disabled={busy === "scout:scout"}>{busy === "scout:scout" ? "Opening…" : "Open Scout"}</button>
      <span className={scoutReachable ? "ready" : scoutReachable === false ? "blocked" : ""}>{scoutReachable ? (scoutProfile?.legacyDirectAiEnabled ? "Scout · device AI ready" : "Scout · connected") : scoutReachable === false ? "Scout not reachable" : "Checking Scout…"}</span>
    </div>

    {error ? <div className="mobile-error" role="alert">{error}</div> : null}
    {shareStatus ? <div className="mobile-success-line" role="status">{shareStatus}</div> : null}
    {pendingOutbox ? <div className="mobile-sync-line" role="status"><span><strong>{pendingOutbox}</strong> phone item{pendingOutbox === 1 ? "" : "s"} waiting to sync.</span><button onClick={() => void flushOutbox()} disabled={syncingOutbox || (typeof navigator !== "undefined" && navigator.onLine === false)}>{syncingOutbox ? "Syncing…" : "Sync now"}</button></div> : null}

    {!data.activeBusiness ? <section className="mobile-card"><h2>Select active business</h2><div className="mobile-business-list">{data.businesses.map((business) => <button key={business.id} onClick={() => void chooseBusiness(business.id)} disabled={busy === "business"}><b>{business.name}</b><span>{business.category} · {business.city}</span></button>)}</div></section> : null}

    {data.activeBusiness ? <>
      <section className="mobile-status-strip">
        <div><strong>{data.executionPlan?.summary.now ?? 0}</strong><span>Now</span></div><div><strong>{data.executionPlan?.summary.next7Days ?? 0}</strong><span>Next 7d</span></div><div><strong>{data.executionPlan?.summary.blocked ?? 0}</strong><span>Blocked</span></div><div><strong>{data.aiReceipts.filter((r) => r.status === "succeeded").length}</strong><span>AI drafts</span></div>
      </section>

      {tab === "research" ? <section className="mobile-stack">
        {data.growthControl ? <article className="mobile-card mobile-control-center">
          <header><div><span className="mobile-kicker">Canonical action control</span><h2>Evidence → Strategy Compiler → one GrowthAction → re-scan</h2></div><span className="mobile-pill ready">{data.growthControl.summary.evidenceCoveragePercent}% evidence</span></header>
          <div className="mobile-control-stages">{data.growthControl.stages.map((stage) => <div key={stage.key} className={`mobile-control-stage ${stage.status}`}><div><strong>{stage.label}</strong><small>{stage.detail}</small></div><span className={`mobile-pill ${stage.status === "complete" ? "ready" : stage.status === "blocked" ? "blocked" : ""}`}>{stage.status}</span></div>)}</div>
          <div className="mobile-next-command"><small>ONE NEXT STEP</small><strong>{data.growthControl.next.title}</strong><p>{data.growthControl.next.detail}</p><div className="mobile-inline-actions">
            {data.growthControl.next.kind === "scan" ? <button onClick={() => void openScoutSurface("scout")}>Open Scout scan</button> : null}
            {data.growthControl.next.kind === "ai-review" ? <><button onClick={() => void openScoutSurface("scout")}>Open Final AI Review</button><button onClick={() => void chooseTab("ai-drafts")}>AI workspace</button></> : null}
            {data.growthControl.next.kind === "prepare" && data.growthControl.next.actionId ? <button onClick={() => void openAssetPack(data.growthControl!.next.actionId)} disabled={busy.startsWith("asset:")}>Prepare asset pack</button> : null}
            {data.growthControl.next.kind === "apply" && data.growthControl.next.actionId ? <button onClick={() => void blueprintOperation(data.growthControl!.next.actionId, "applied")} disabled={busy.startsWith("blueprint:")}>Mark applied → needs re-scan</button> : null}
            {data.growthControl.next.kind === "rescan" && data.growthControl.next.actionId ? <button onClick={() => void rescanBlueprintAction(data.growthControl!.next.actionId)} disabled={busy.startsWith("blueprint:")}>Re-scan with Scout</button> : null}
          </div></div>
          <div className="mobile-control-summary"><div><strong>{data.growthControl.summary.setupLayersComplete}/{data.growthControl.summary.setupLayersTotal}</strong><span>setup layers</span></div><div><strong>{data.growthControl.summary.preparedActions}</strong><span>prepared</span></div><div><strong>{data.growthControl.summary.awaitingObservation}</strong><span>awaiting re-scan</span></div><div><strong>{data.growthControl.summary.observedComplete}</strong><span>observed complete</span></div></div>
          <p className="mobile-boundary">{data.growthControl.boundary}</p>
        </article> : null}

        {data.growthControl ? <article className="mobile-card">
          <header><div><span className="mobile-kicker">Canonical GrowthAction ledger</span><h2>One authoritative action path</h2></div><span>{data.growthControl.queue.length}</span></header>
          <p className="mobile-boundary">In canonical mode only GrowthActions from the latest Strategy Compiler run appear here. Prepared = an implementation pack exists. Applied = you changed the external system manually. Observed complete = the public result was re-opened and source-bound evidence was recorded. None of these replaces independent Program verification.</p>
          {data.growthControl.queue.slice(0,10).map((row) => <div className="mobile-ledger-row" key={row.action.id}><div><small>{row.action.priority} · {row.action.areaLabel}</small><strong>{row.action.title}</strong><p>{row.action.why}</p></div><span className={`mobile-pill ${row.ledger.status === "observed-complete" ? "ready" : row.ledger.status === "blocked" || row.ledger.status === "still-missing" ? "blocked" : ""}`}>{row.ledger.status}</span><div className="mobile-inline-actions">
            {row.ledger.status === "not-started" || row.ledger.status === "blocked" || row.ledger.status === "still-missing" ? <button onClick={() => void openAssetPack(row.action.id)} disabled={busy === `asset:${row.action.id}` || row.action.blockers.length > 0}>Prepare</button> : null}
            {row.ledger.status === "prepared" ? <button onClick={() => void blueprintOperation(row.action.id, "applied")} disabled={busy.startsWith("blueprint:")}>Mark applied</button> : null}
            {row.ledger.status === "applied-awaiting-observation" ? <button onClick={() => void rescanBlueprintAction(row.action.id)} disabled={busy.startsWith("blueprint:")}>Re-scan</button> : null}
            {row.ledger.status === "applied-awaiting-observation" || row.ledger.status === "still-missing" ? <button onClick={() => setBlueprintResult({ actionId: row.action.id, observation: "", sourceUrl: row.ledger.sourceUrl || "" })}>Record result</button> : null}
            {row.ledger.status === "observed-complete" ? <button onClick={() => void blueprintOperation(row.action.id, "reopen")} disabled={busy.startsWith("blueprint:")}>Reopen</button> : null}
          </div>{row.ledger.observedAt ? <small>Observed {new Date(row.ledger.observedAt).toLocaleString()} {row.ledger.sourceUrl ? `· ${row.ledger.sourceUrl}` : ""}</small> : null}</div>)}
        </article> : null}

        {assetPack ? <article className="mobile-card mobile-asset-pack">
          <header><div><span className="mobile-kicker">Prepared asset pack</span><h2>{assetPack.title}</h2></div><div className="mobile-inline-actions"><button onClick={() => void shareGrowthText(assetPack.title, assetPack.assets.map((asset) => `${asset.label}\n${asset.content}`).join("\n\n"))}>Share</button><button onClick={() => setAssetPack(null)}>Close</button></div></header>
          {assetPack.missingInputs.length ? <div className="mobile-warning-line"><strong>Inputs still required:</strong> {assetPack.missingInputs.join(" · ")}</div> : null}
          {assetPack.assets.map((asset) => <details key={asset.key} open={asset.key === "implementation-brief"}><summary>{asset.label} · {asset.preparationMode}</summary><pre className="mobile-asset-content">{asset.content}</pre></details>)}
          {assetPack.eligibleAIJobs.length ? <div className="mobile-ai-options"><strong>Optional evidence-bound AI draft</strong>{assetPack.eligibleAIJobs.map((job) => <button key={`${job.commitmentId}:${job.recipeId}`} onClick={() => void prepare(job.commitmentId, job.recipeId)}>{job.label}</button>)}</div> : assetPack.recommendedRecipeIds.length ? <div className="mobile-warning-line">AI recipes are recommended, but no current Program commitment maps them safely for this action. Deterministic/manual pack remains usable.</div> : null}
          <button className="mobile-primary-action" onClick={() => void blueprintOperation(assetPack.blueprintActionId, "applied")} disabled={busy.startsWith("blueprint:")}>I applied this manually → re-scan next</button>
          <p className="mobile-boundary">{assetPack.boundary}</p>
        </article> : null}

        {blueprintResult.actionId ? <article className="mobile-card">
          <header><div><span className="mobile-kicker">Re-scan result</span><h2>What is publicly visible now?</h2></div><button onClick={() => setBlueprintResult({ actionId: "", observation: "", sourceUrl: "" })}>Cancel</button></header>
          <label className="mobile-field"><span>Observed result</span><textarea value={blueprintResult.observation} onChange={(event) => setBlueprintResult((current) => ({ ...current, observation: event.target.value }))} placeholder="Example: The public events page is live and the reservation CTA opens the correct booking destination." /></label>
          <label className="mobile-field"><span>Public source URL</span><input value={blueprintResult.sourceUrl} onChange={(event) => setBlueprintResult((current) => ({ ...current, sourceUrl: event.target.value }))} placeholder="https://…" inputMode="url" /></label>
          <div className="mobile-inline-actions"><button onClick={() => void blueprintOperation(blueprintResult.actionId, "observe-complete", { observation: blueprintResult.observation, sourceUrl: blueprintResult.sourceUrl })} disabled={blueprintResult.observation.trim().length < 8 || !blueprintResult.sourceUrl.trim()}>Observed complete</button><button onClick={() => void blueprintOperation(blueprintResult.actionId, "still-missing", { observation: blueprintResult.observation, sourceUrl: blueprintResult.sourceUrl })} disabled={blueprintResult.observation.trim().length < 8 || !blueprintResult.sourceUrl.trim()}>Still missing</button></div>
          <p className="mobile-boundary">This is source-bound direct observation for the manual guidance loop. It is not the independent Verification receipt required for Program completion.</p>
        </article> : null}

        <details className="mobile-card mobile-advanced-research"><summary>10-day research detail</summary>
        <article className="mobile-research-hero">
          <header><div><span className="mobile-kicker">Phase 10B · single-business research mode</span><h2>10-day evidence & build sprint</h2></div><span className={`mobile-pill ${data.researchPlan?.sprint.active ? "ready" : ""}`}>{data.researchPlan?.sprint.active ? `Day ${data.researchPlan.sprint.day}/10` : "Not started"}</span></header>
          <p>Use the phone to observe, compare, plan and prepare draft-only work for this one business. This surface does not publish, contact, approve or execute external changes.</p>
          <div className="mobile-research-summary"><div><strong>{data.researchPlan?.evidenceCoveragePercent ?? 0}%</strong><span>evidence coverage</span></div><div><strong>{data.researchPlan?.blocks.filter((b) => b.status === "evidence-ready").length ?? 0}/10</strong><span>blocks evidence-ready</span></div></div>
          {!data.researchPlan?.sprint.startedAt ? <button className="mobile-primary-action" onClick={() => void startResearch("start")} disabled={busy === "research-sprint"}>{busy === "research-sprint" ? "Starting…" : "START 10-DAY RESEARCH SPRINT"}</button> : <><small>Started {new Date(data.researchPlan.sprint.startedAt).toLocaleString()}{data.researchPlan.sprint.endsAt ? ` · target window ends ${new Date(data.researchPlan.sprint.endsAt).toLocaleString()}` : ""}</small><button className="mobile-secondary-action" onClick={() => void startResearch("restart")} disabled={busy === "research-sprint"}>{busy === "research-sprint" ? "Restarting…" : "Restart 10-day window"}</button></>}
          <p className="mobile-boundary">{data.researchPlan?.boundary}</p>
        </article>

        {data.researchPlan?.nextResearch ? <article className="mobile-card mobile-next-research"><header><div><span className="mobile-kicker">What should I research next?</span><h2>{data.researchPlan.nextResearch.title}</h2></div><span className="mobile-pill blocked">Next</span></header><p>{data.researchPlan.nextResearch.why}</p><div className="mobile-research-actions">{data.researchPlan.nextResearch.actions.length ? data.researchPlan.nextResearch.actions.map((action, index) => <div key={index}><b>{index + 1}</b><span>{action}</span></div>) : <p className="mobile-empty">This block has enough evidence signals for the current research gate. Move to the next incomplete block.</p>}</div><small>Recommended sources: {data.researchPlan.nextResearch.recommendedSources.join(" · ")}</small><div className="mobile-inline-actions"><button onClick={() => void openScoutSurface("maps")} disabled={busy === "scout:maps"}>Open Maps</button><button onClick={() => void openScoutSurface("scout")} disabled={busy === "scout:scout"}>Open Scout</button>{data.researchPlan.nextResearch.aiRecipeIds.length ? <button onClick={() => void chooseTab("ai-drafts")}>AI Drafts</button> : null}</div></article> : null}

        <article className="mobile-card"><header><div><span className="mobile-kicker">Phone evidence capture</span><h2>Record what you actually observed</h2></div><span className="mobile-pill">Evidence</span></header><p className="mobile-boundary">Record a concrete fact you personally observed. Add the public URL when one exists, or bind a photo, screenshot or PDF from the phone. This creates supported direct-observation evidence, not independent verification.</p><label className="mobile-field"><span>Research block</span><select value={researchObservation.blockKey} onChange={(event) => setResearchObservation((current) => ({ ...current, blockKey: event.target.value }))}>{data.researchPlan?.blocks.map((block) => <option key={block.key} value={block.key}>Day {block.day} · {block.label}</option>)}</select></label><label className="mobile-field"><span>Observed fact</span><textarea value={researchObservation.observation} onChange={(event) => setResearchObservation((current) => ({ ...current, observation: event.target.value }))} placeholder="Example: Competitor A offers one-tap table reservations directly from the website header." /></label><label className="mobile-field"><span>Public source URL · optional when a file is attached</span><input inputMode="url" value={researchObservation.sourceUrl} onChange={(event) => setResearchObservation((current) => ({ ...current, sourceUrl: event.target.value }))} placeholder="https://…" /></label><div className="mobile-evidence-attach"><label><span>Take photo</span><input type="file" accept="image/*" capture="environment" onChange={(event) => setResearchAttachment(event.target.files?.[0] || null)} /></label><label><span>Screenshot / file</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(event) => setResearchAttachment(event.target.files?.[0] || null)} /></label></div>{researchAttachment ? <div className="mobile-attachment-chip"><span>{researchAttachment.name} · {Math.max(1, Math.round(researchAttachment.size / 1024))} KB</span><button onClick={() => setResearchAttachment(null)}>Remove</button></div> : null}<small className="mobile-boundary">Attachment limit: 8 MB. Accepted: JPEG, PNG, WebP, GIF, PDF. If the connection drops, the file and observation stay locally in this browser profile’s IndexedDB outbox until sync.</small><button className="mobile-primary-action" onClick={() => void saveResearchEvidence()} disabled={busy === "research-evidence" || researchObservation.observation.trim().length < 8 || (!researchObservation.sourceUrl.trim() && !researchAttachment)}>{busy === "research-evidence" ? "Saving…" : (typeof navigator !== "undefined" && navigator.onLine === false ? "SAVE OFFLINE EVIDENCE" : "SAVE OBSERVED EVIDENCE")}</button></article>

        <article className="mobile-card"><header><div><span className="mobile-kicker">Research building blocks</span><h2>Evidence → framework → build plan</h2></div><span>{data.researchPlan?.blocks.length ?? 0}</span></header>{data.researchPlan?.blocks.map((block) => <div className="mobile-research-block" key={block.key}><div className="mobile-research-block-head"><div><b>Day {block.day} · {block.label}</b><small>{block.objective}</small></div><span className={`mobile-pill ${block.status === "evidence-ready" ? "ready" : block.status === "not-started" ? "blocked" : ""}`}>{block.coveragePercent}%</span></div><div className="mobile-progress"><i style={{ width: `${block.coveragePercent}%` }} /></div>{block.missingSignals.length ? <p><strong>Missing:</strong> {block.missingSignals.slice(0,3).join(" · ")}</p> : <p><strong>Evidence gate:</strong> ready for framework/build planning.</p>}<small>{block.evidenceClaimIds.length} evidence claims · {block.commitmentIds.length} Program commitments{block.aiRecipeIds.length ? ` · AI: ${block.aiRecipeIds.join(", ")}` : ""}</small></div>)}</article>

        {data.growthBlueprint ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 10C · Unified Growth Blueprint</span><h2>What must be done next?</h2></div><span className="mobile-pill ready">{data.growthBlueprint.summary.readyActionCount} ready</span></header><p className="mobile-boundary">Evidence is translated into exact manual/assisted guidance. Blueprint mode cannot publish, change GBP/DNS/site settings, contact prospects or bypass the governed GrowthAction path.</p><div className="mobile-blueprint-next">{data.growthBlueprint.nextActions.length ? data.growthBlueprint.nextActions.map((action, index) => <article key={action.id}><small>{index + 1} · {action.priority} · {action.areaLabel} · {action.evidenceConfidence} evidence</small><strong>{action.title}</strong><p>{action.why}</p><b>Where: {action.where.join(" · ")}</b></article>) : <p className="mobile-empty">No Blueprint action is implementation-ready yet. Collect the missing evidence shown above.</p>}</div></article> : null}

        {data.growthBlueprint ? <article className="mobile-card"><header><div><span className="mobile-kicker">SEO / GEO completion matrix</span><h2>Evidence → guidance → completion</h2></div><span>{data.growthBlueprint.summary.completionSystemsReady}/{data.growthBlueprint.summary.completionSystemsTotal}</span></header><div className="mobile-blueprint-matrix">{data.growthBlueprint.completionMatrix.map((row) => <div key={row.key}><div><strong>{row.label}</strong><small>{row.next}</small></div><span className={`mobile-pill ${row.status === "blueprint-ready" ? "ready" : row.status === "not-started" ? "blocked" : ""}`}>{row.evidencePercent}%</span></div>)}</div><a href="/app" className="mobile-secondary-action">Open full Unified Dossier Blueprint</a><p className="mobile-boundary">{data.growthBlueprint.rankingBoundary}</p></article> : null}

        {data.guidedSetup ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 10D · Setup navigator</span><h2>What do I need to set up next?</h2></div><span className="mobile-pill ready">{data.guidedSetup.summary.completeLayers}/{data.guidedSetup.summary.totalLayers}</span></header><p className="mobile-boundary">The setup plan adapts to the selected business. APIs improve evidence and preparation where useful, but manual implementation remains valid for website, GBP, DNS, content and authority work.</p>{data.guidedSetup.nextSetupSteps.slice(0,5).map((step, index) => <div className="mobile-setup-step" key={step.id}><div><small>{index + 1} · {step.layerLabel}</small><strong>{step.title}</strong><p>{step.why}</p></div><span className={`mobile-pill ${step.status === "complete" ? "ready" : step.status === "blocked" ? "blocked" : ""}`}>{step.status}</span><details><summary>Phone steps</summary><ol>{step.phoneSteps.map((item) => <li key={item}>{item}</li>)}</ol></details><small><b>Manual fallback:</b> {step.manualFallback}</small></div>)}<a href="/app" className="mobile-secondary-action">Open full setup + asset packs</a><p className="mobile-boundary">{data.guidedSetup.aiReviewOverlay.rule}</p></article> : null}

        {data.researchPlan ? <article className="mobile-card"><header><div><span className="mobile-kicker">Derived implementation roadmap</span><h2>Foundation → impact → experiments → measurement</h2></div><span>{Object.values(data.researchPlan.buildPlan).flat().length}</span></header>{([ ["foundation","Foundation"], ["highImpact","High impact"], ["experiments","Experiments"], ["measurement","Measurement"], ["later","Later"] ] as const).map(([key,label]) => <div className="mobile-build-bucket" key={key}><div className="mobile-research-block-head"><b>{label}</b><span className="mobile-pill">{data.researchPlan!.buildPlan[key].length}</span></div>{data.researchPlan!.buildPlan[key].slice(0,5).map((item) => <div className="mobile-build-item" key={item.commitmentId}><div><strong>{item.title}</strong><small>{item.workstream} · {item.priority} · {item.evidenceReady ? "research evidence ready" : "more research needed"}</small></div><span className={`mobile-pill ${item.evidenceReady ? "ready" : "blocked"}`}>{item.evidenceReady ? "Ready" : "Research"}</span></div>)}</div>)}</article> : null}

        <article className="mobile-card"><span className="mobile-kicker">Build-plan compiler rule</span><h2>Do not optimize the company for an SEO score</h2><p className="mobile-boundary">Research coverage only measures whether required evidence categories have been observed. It is not a business score, ranking forecast, revenue estimate or quality grade. Unknown values remain unavailable until observed or measured.</p></article>
        </details>
      </section> : null}

      {tab === "today" ? <section className="mobile-stack">
        {data.growthBlueprint?.mondayMorning ? <article className="mobile-card mobile-monday-morning">
          <header><div><span className="mobile-kicker">rc.28 · Monday Morning + Market Memory</span><h2>What is wrong → opportunity → this week</h2></div><span className="mobile-pill ready">{data.growthBlueprint.mondayMorning.evidenceCoveragePercent}% evidence</span></header>
          <p className="mobile-boundary">{data.growthBlueprint.mondayMorning.boundary}</p>
          <div className="mobile-build-bucket"><div className="mobile-research-block-head"><b>Top problems</b><span className="mobile-pill">{data.growthBlueprint.mondayMorning.topProblems.length}</span></div>{data.growthBlueprint.mondayMorning.topProblems.map((item,index)=><div className="mobile-evidence" key={item.id}><b>{index+1}. {item.title}</b><p>{item.detail}</p><small>Priority {Math.round(item.priorityScore)} · CALCULATED · {item.evidenceRefs.length} evidence refs</small></div>)}</div>
          <div className="mobile-build-bucket"><div className="mobile-research-block-head"><b>Top opportunities</b><span className="mobile-pill">{data.growthBlueprint.mondayMorning.topOpportunities.length}</span></div>{data.growthBlueprint.mondayMorning.topOpportunities.map((item,index)=><div className="mobile-evidence" key={item.id}><b>{index+1}. {item.title}</b><p>{item.reason}</p><small>Priority {Math.round(item.priorityScore)} · opportunity {Math.round(item.opportunityScore)}</small></div>)}</div>
          <div className="mobile-build-bucket"><div className="mobile-research-block-head"><b>This week</b><span className="mobile-pill ready">{data.growthBlueprint.mondayMorning.thisWeekActions.length}</span></div>{data.growthBlueprint.mondayMorning.thisWeekActions.map((item,index)=><div className="mobile-evidence" key={item.id}><b>{index+1}. {item.title}</b><p>{item.why}</p><small>Canonical GrowthAction {item.canonicalGrowthActionId} · priority {Math.round(item.priorityScore)} · verification {item.verificationState} · {item.observedEvidenceRefs.length} observed evidence refs</small></div>)}{!data.growthBlueprint.mondayMorning.thisWeekActions.length ? <p className="mobile-empty">No canonical GrowthAction passes L20 yet.</p> : null}</div>
          <div className={data.growthBlueprint.mondayMorning.movement.truthClass === "CALCULATED" ? "mobile-success-line" : "mobile-warning-line"}>Movement since last scan: {data.growthBlueprint.mondayMorning.movement.message}</div>
          {data.growthBlueprint.mondayMorning.movement.state === "measured-delta" ? data.growthBlueprint.mondayMorning.movement.items.slice(0,5).map((item)=><div className="mobile-evidence" key={item.id}><b>{item.changeType} · {item.field}</b><p>{item.note}</p><small>{item.source} · {item.severity} · CALCULATED</small></div>) : null}
          <div className="mobile-build-bucket"><div className="mobile-research-block-head"><b>Market Memory</b><span className={`mobile-pill ${data.growthBlueprint.mondayMorning.marketMemory.readiness === "network-ready" || data.growthBlueprint.mondayMorning.marketMemory.readiness === "learning-ready" ? "ready" : ""}`}>{data.growthBlueprint.mondayMorning.marketMemory.readiness}</span></div><div className="mobile-evidence"><b>{data.growthBlueprint.mondayMorning.marketMemory.message}</b><p>Local trend: {data.growthBlueprint.mondayMorning.marketMemory.localTrend} · monitoring runs {data.growthBlueprint.mondayMorning.marketMemory.monitoringRunCount} · private verified outcomes {data.growthBlueprint.mondayMorning.marketMemory.privateLearningRecordCount} · eligible category patterns {data.growthBlueprint.mondayMorning.marketMemory.eligibleCategoryPatternCount}</p><small>{data.growthBlueprint.mondayMorning.marketMemory.currentActionMemoryStatus} · pattern score {data.growthBlueprint.mondayMorning.marketMemory.currentActionPatternScore ?? "unavailable"} · {data.growthBlueprint.mondayMorning.marketMemory.truthClass}</small></div></div>
          <button onClick={() => void chooseTab("evidence")}>Open canonical evidence</button>
        </article> : null}
        {!data.program ? <article className="mobile-card mobile-warning"><h2>No persisted Growth Program</h2><p>This business can be selected on phone, but dynamic work cannot be compiled until its approved Growth Program is persisted.</p></article> : null}
        {data.program && data.opportunityBridge ? <article className="mobile-card"><header><div><span className="mobile-kicker">Evidence-backed prioritization</span><h2>Opportunity lens</h2></div><span className={`mobile-pill ${data.opportunityBridge.freshness === "fresh" ? "ready" : data.opportunityBridge.freshness === "stale" ? "blocked" : ""}`}>{data.opportunityBridge.freshness}</span></header>{data.opportunityBridge.nextBest ? <div className="mobile-evidence"><b>{data.opportunityBridge.nextBest.title}</b><p>{data.opportunityBridge.nextBest.scopeState === "in-program" ? `Aligned to approved work: ${data.opportunityBridge.nextBest.commitmentTitle}` : "Evidence-backed opportunity is outside the current approved Program scope and was not inserted automatically."}</p><small>Canonical priority {Math.round(data.opportunityBridge.nextBest.priorityScore)} · {data.opportunityBridge.nextBest.actionStatus} · {data.opportunityBridge.summary.boundOpportunityCount} bound / {data.opportunityBridge.summary.unscopedOpportunityCount} unscoped</small></div> : <p className="mobile-empty">No current canonical Growth Opportunity is available. Program priorities remain outcome/constraint driven.</p>}<p className="mobile-boundary">{data.opportunityBridge.boundary}</p></article> : null}
        {data.programAction ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 6 · canonical execution gate</span><h2>Program → GrowthAction</h2></div><span className={`mobile-pill ${data.programAction.state === "compiled" ? "ready" : data.programAction.state === "ready-to-compile" ? "" : "blocked"}`}>{data.programAction.state}</span></header>{data.programAction.bridge?.current ? <div className="mobile-evidence"><b>{data.programAction.bridge.current.commitmentTitle}</b><p>{data.programAction.bridge.current.actionType} · {data.programAction.bridge.current.opportunityTitle}</p><small>Program priority {Math.round(data.programAction.bridge.current.planningPriorityScore)} · exact action hash {data.programAction.bridge.current.actionContractHash.slice(0,12)}…</small></div> : <p className="mobile-empty">{data.programAction.blocker || "No current Program-scoped canonical action is eligible."}</p>}{data.programAction.state === "ready-to-compile" ? <button onClick={() => void compileProgramAction()} disabled={busy === "program-action"}>{busy === "program-action" ? "Compiling…" : "Compile exact GrowthAction"}</button> : null}{data.programAction.latestReceipt ? <div className="mobile-warning-line">Compiled receipt {data.programAction.latestReceipt.id}. Policy/approval is still required before any workflow can run.</div> : data.programAction.blocker && data.programAction.bridge?.current ? <div className="mobile-warning-line">{data.programAction.blocker}</div> : null}<p className="mobile-boundary">Compilation locks the already-canonical action to approved Program scope. It does not approve, execute, publish or contact anyone.</p></article> : null}
        {data.programVerification ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 7 · proof gate</span><h2>Program verification</h2></div><span className={`mobile-pill ${data.programVerification.current?.complete ? "ready" : data.programVerification.current?.state === "verification-failed" || data.programVerification.current?.state === "verification-regressed" ? "blocked" : ""}`}>{data.programVerification.current?.state || "not-started"}</span></header>{data.programVerification.current ? <div className="mobile-evidence"><b>{data.programVerification.current.commitmentTitle}</b><p>{data.programVerification.current.verifiedUnits}/{data.programVerification.current.requiredUnits} independently verified unit(s)</p><small>Outcome window: {data.programVerification.current.measurement.status} · workflow success alone never completes the Program commitment.</small></div> : <p className="mobile-empty">No Program-scoped execution has reached the verification gate yet.</p>}{data.programVerification.recentReceipts[0] ? <div className="mobile-warning-line">Latest proof receipt {data.programVerification.recentReceipts[0].id} · observation {data.programVerification.recentReceipts[0].verificationObservationHash.slice(0,12)}…</div> : null}<a href="/app">Open execution / verification in Full OS</a><p className="mobile-boundary">{data.programVerification.boundary}</p></article> : null}
        {data.productionActivation ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 9 · production activation</span><h2>Live-client arm</h2></div><span className={`mobile-pill ${data.productionActivation.current.status === "live" || data.productionActivation.current.status === "certified" || data.productionActivation.current.status === "ready-to-arm" ? "ready" : data.productionActivation.current.status === "blocked" || data.productionActivation.current.status === "failed" || data.productionActivation.current.status === "drifted" ? "blocked" : ""}`}>{data.productionActivation.current.status}</span></header><div className="mobile-evidence"><b>{data.productionActivation.current.requiredPassed}/{data.productionActivation.current.requiredTotal} activation gates</b><p>{data.productionActivation.current.nextGateLabel ? `Next: ${data.productionActivation.current.nextGateLabel}` : data.productionActivation.current.status === "certified" ? "Real client loop is closed on the armed production release." : "Production preflight is complete."}</p><small>{data.productionActivation.current.progressPercent}% · release {data.productionActivation.current.releaseVersion} · activation {data.productionActivation.current.activationHash.slice(0,12)}…</small></div>{data.productionActivation.current.status === "ready-to-arm" ? <button onClick={() => void armProductionClient()} disabled={busy === "phase9-activation"}>{busy === "phase9-activation" ? "Arming…" : "Arm exact live client"}</button> : null}{data.productionActivation.current.status === "drifted" ? <><div className="mobile-warning-line">The production/program/action fingerprint changed after the last arm. Re-run the blocked gate(s), then arm the exact current state again.</div><button onClick={() => void armProductionClient()} disabled={busy === "phase9-activation"}>{busy === "phase9-activation" ? "Re-arming…" : "Re-arm current state"}</button></> : null}{data.productionActivation.latestSession ? <div className="mobile-warning-line">Armed {new Date(data.productionActivation.latestSession.armedAt).toLocaleString()} · by {data.productionActivation.latestSession.armedBy}</div> : null}<p className="mobile-boundary">Arming is a hash-locked production checkpoint only. It does not approve the GrowthAction, authorize Policy, start a workflow, verify a result, or create a business outcome.</p></article> : null}
        {data.closedLoopCertification ? <article className="mobile-card"><header><div><span className="mobile-kicker">Phase 8 · real-client certification</span><h2>Closed-loop proof</h2></div><span className={`mobile-pill ${data.closedLoopCertification.current.status === "loop-closed" ? "ready" : data.closedLoopCertification.current.status === "blocked" || data.closedLoopCertification.current.status === "failed" ? "blocked" : ""}`}>{data.closedLoopCertification.current.status}</span></header><div className="mobile-evidence"><b>{data.closedLoopCertification.current.requiredPassed}/{data.closedLoopCertification.current.requiredTotal} required gates</b><p>{data.closedLoopCertification.current.nextGateLabel ? `Next: ${data.closedLoopCertification.current.nextGateLabel}` : "Evidence → action → execution → verification → business outcome → next decision is closed."}</p><small>{data.closedLoopCertification.current.progressPercent}% · strength {data.closedLoopCertification.current.strength} · trace {data.closedLoopCertification.current.traceHash.slice(0,12)}…</small></div>{data.closedLoopCertification.current.status === "awaiting-outcome" ? <a href={`/clients/${encodeURIComponent(data.activeBusinessId)}/outcomes`}>Record observed booking / lead / call / sale</a> : null}<button onClick={() => void checkpointClosedLoop()} disabled={busy === "phase8-certification"}>{busy === "phase8-certification" ? "Recording…" : "Record certification checkpoint"}</button>{data.closedLoopCertification.latestCheckpoint ? <div className="mobile-warning-line">Latest checkpoint {data.closedLoopCertification.latestCheckpoint.status} · {new Date(data.closedLoopCertification.latestCheckpoint.certifiedAt).toLocaleString()}</div> : null}<p className="mobile-boundary">Certification is read-only over durable Growth OS records. It cannot execute or approve work, and search rankings/impressions never satisfy the business-outcome gate.</p></article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Executable planning</span><h2>Today</h2></div><span>{nowItems.length}</span></header>{nowItems.length ? nowItems.map((item) => <div className="mobile-task" key={item.commitmentId}><div><b>{item.title}</b><small>{item.workstream} · priority {item.planningPriorityScore}</small></div><span className="mobile-pill ready">Ready</span></div>) : <p className="mobile-empty">Nothing is currently classified for immediate work.</p>}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Coming next</span><h2>Next 7 days</h2></div><span>{nextItems.length}</span></header>{nextItems.slice(0,8).map((item) => <div className="mobile-task" key={item.commitmentId}><div><b>{item.title}</b><small>{item.reasons[0]}</small></div><span className="mobile-pill">{item.readiness}</span></div>)}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Needs resolution</span><h2>Blocked</h2></div><span>{blockedItems.length}</span></header>{blockedItems.slice(0,8).map((item) => <div className="mobile-task" key={item.commitmentId}><div><b>{item.title}</b><small>{item.reasons.join(" ")}</small></div><span className="mobile-pill blocked">Blocked</span></div>)}</article>
      </section> : null}

      {tab === "sources" ? <section className="mobile-stack">
        {zeroBudget ? <article className="mobile-card"><header><div><span className="mobile-kicker">Zero-Budget Mode</span><h2>Connection roadmap</h2></div><span>{zeroBudget.connectionRoadmap.length}</span></header><p>{zeroBudget.clientNarrative.nextValue}</p><p className="mobile-boundary">Paid APIs are upgrades, not prerequisites. Scout keeps unmeasured metrics unavailable until a real source returns them.</p>{zeroBudget.connectionRoadmap.map((row) => <div className="mobile-access" key={row.id}><div><b>{row.label}</b><small>{row.when} · {row.tier.replaceAll("-", " ")} · {row.why}</small></div><span className={`mobile-pill ${row.status === "connected" || row.status === "active" || row.status === "available" ? "ready" : row.status === "needs-attention" ? "blocked" : ""}`}>{row.status}</span></div>)}</article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Visibility source control</span><h2>Measured sources</h2></div><span>{businessMeasurements.length}</span></header><p className="mobile-boundary">A connection is not evidence. Only successful dated provider results appear here as measurements.</p><div className="mobile-inline-actions"><button onClick={() => void runProviderEvidence("credit-saver")} disabled={busy.startsWith("provider:")}>{busy === "provider:credit-saver" ? "Running…" : "Run credit-saver research"}</button><button onClick={() => void runProviderEvidence("complete")} disabled={busy.startsWith("provider:")}>{busy === "provider:complete" ? "Running…" : "Run complete research"}</button><button onClick={() => void openScoutSurface("scout")}>Open Scout scan</button></div><small className="mobile-boundary">Research buttons use the existing server-side provider evidence pipeline with a bounded per-run guard; provider billing remains determined by the provider.</small></article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">First-party analytics</span><h2>GA4</h2></div><span className={`mobile-pill ${ga4Connection?.status === "connected" ? "ready" : ga4Connection?.status === "error" ? "blocked" : ""}`}>{ga4Connection?.status || "not connected"}</span></header><p className="mobile-boundary">Owner-authorized read-only OAuth. Tokens are encrypted server-side; the phone never needs a pasted GA4 access token.</p>{!ga4Connection || ["disconnected","error"].includes(ga4Connection.status) ? <a className="mobile-secondary-action" href={`/api/connections/google-analytics/start?businessId=${encodeURIComponent(data.activeBusinessId)}`}>Connect GA4</a> : null}{ga4Connection?.status === "needs_property" ? <button onClick={() => void loadGa4Properties()} disabled={busy === "ga4-properties"}>{busy === "ga4-properties" ? "Loading…" : "Choose GA4 property"}</button> : null}{ga4Connection?.status === "connected" ? <><p><strong>{ga4Connection.externalLocationLabel || ga4Connection.externalLocationName}</strong></p><button onClick={() => void syncGa4()} disabled={busy === "ga4-sync"}>{busy === "ga4-sync" ? "Syncing…" : "Sync GA4 evidence"}</button></> : null}{ga4Properties.map((item) => <button key={item.property} className="mobile-secondary-action" onClick={() => void selectGa4Property(item.property)} disabled={busy === "ga4-select"}>{item.displayName} · {item.accountDisplayName || item.account}</button>)}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Connections</span><h2>Source readiness</h2></div><span>{data.providerConnections.filter((row) => row.status === "connected").length}/{data.providerConnections.length}</span></header>{data.providerConnections.length ? data.providerConnections.map((row) => <div className="mobile-access" key={`${row.providerId}:${row.businessId || "global"}`}><div><b>{row.externalLocationLabel || row.providerId}</b><small>{row.externalLocationLabel || row.lastError || row.status}</small></div><span className={`mobile-pill ${row.status === "connected" ? "ready" : row.status === "error" ? "blocked" : ""}`}>{row.status}</span></div>) : <p className="mobile-empty">No business-specific provider connection records yet. Public Scout evidence still works without them.</p>}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Measured evidence</span><h2>Latest provider readings</h2></div></header>{measuredByProvider.length ? <p>{measuredByProvider.map(([provider,count]) => `${provider}: ${count}`).join(" · ")}</p> : <p className="mobile-empty">No measured provider readings yet.</p>}{businessMeasurements.slice(0,30).map((row) => { const meta=parseJsonObject(row.metadataJson); return <div className="mobile-evidence" key={row.id}><b>{row.metric}</b><p>{compactNumber(row.value)} {row.unit}</p><small>{row.providerId} · {row.evidenceState} · {new Date(row.capturedAt).toLocaleString()}</small>{typeof meta.query === "string" ? <em>Query: {meta.query}</em> : null}</div>; })}</article>
      </section> : null}

      {tab === "keywords" ? <section className="mobile-stack">
        {publicDiscoveryLanguage.length ? <article className="mobile-card"><header><div><span className="mobile-kicker">Observed public market language</span><h2>Real wording captured from search results</h2></div><span>{publicDiscoveryLanguage.length}</span></header><p className="mobile-boundary">These phrases were observed in bounded public organic result titles. They are useful keyword evidence, but they are not search-volume measurements.</p>{publicDiscoveryLanguage.slice(0,20).map((row) => <div className="mobile-evidence" key={row.claimId}><b>{row.value}</b><small>{row.provider} · observed</small>{row.sourceUrl ? <a href={row.sourceUrl} target="_blank" rel="noreferrer">Observed source</a> : null}</div>)}</article> : null}
        {zeroBudget ? <article className="mobile-card"><header><div><span className="mobile-kicker">€0 keyword intelligence</span><h2>Evidence-bound opportunities</h2></div><span>{zeroBudget.keywords.length}</span></header><p className="mobile-boundary">Opportunity score is an internal prioritization score, not search volume or keyword difficulty.</p>{zeroBudget.keywords.slice(0,20).map((row) => <div className="mobile-evidence" key={row.id}><b>{row.keyword}</b><p>{row.intent} → {row.destination}</p><small>Opportunity {row.opportunityScore}/100 · {row.evidenceState} · volume/rank unmeasured</small><em>{row.recommendedAsset}</em></div>)}{zeroBudget.aiEnrichment?.keywordSuggestions.slice(0,12).map((row) => <div className="mobile-evidence" key={row.id}><b>AI hypothesis · {row.keyword}</b><p>{row.intent} → {row.destination}</p><small>DeepSeek/AI-derived · metrics unmeasured</small><em>{row.why}</em></div>)}</article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Measured / blueprint</span><h2>Keyword workspace</h2></div><span>{keywords.length}</span></header>{keywords.length ? keywords.map((row) => <div className="mobile-evidence" key={row.id}><b>{row.keyword}</b><p>{row.intent} → {row.destination || row.recommendedAsset}</p><small>{row.searchVolume == null ? "Volume unmeasured" : `Volume ${row.searchVolume}`} · {row.currentPosition || "position unmeasured"} · {row.evidenceState}</small><em>{row.businessOutcome}</em></div>) : <p className="mobile-empty">No measured/blueprint keyword rows yet. Zero-Budget opportunities above can still guide research without inventing metrics.</p>}</article>
      </section> : null}

      {tab === "authority" ? <section className="mobile-stack">
        {publicDiscoveryAuthority.length ? <article className="mobile-card"><header><div><span className="mobile-kicker">Observed public candidates</span><h2>Real publishers/resources found by Scout</h2></div><span>{publicDiscoveryAuthority.length}</span></header><p className="mobile-boundary">These URLs were actually observed in public authority-research queries. They still require manual qualification and are not backlinks until a live placement is independently observed.</p>{publicDiscoveryAuthority.slice(0,20).map((row) => <div className="mobile-evidence" key={row.claimId}><b>{row.value}</b><small>{row.provider} · observed candidate</small>{row.sourceUrl ? <a href={row.sourceUrl} target="_blank" rel="noreferrer">Inspect candidate</a> : null}</div>)}</article> : null}
        {zeroBudget ? <article className="mobile-card"><header><div><span className="mobile-kicker">€0 authority discovery</span><h2>Public research paths</h2></div><span>{zeroBudget.authorityResearch.length}</span></header><p className="mobile-boundary">These are Google research queries, not publisher observations and not backlinks. Open a path, inspect a real source, then record/qualify it.</p>{zeroBudget.authorityResearch.map((row) => <div className="mobile-evidence" key={row.id}><b>{row.label}</b><p>{row.searchQuery}</p><small>Opportunity {row.opportunityScore}/100 · research path only</small><em>{row.why}</em><a href={row.searchUrl} target="_blank" rel="noreferrer">Research publishers ↗</a></div>)}{zeroBudget.aiEnrichment?.authorityAngles.slice(0,8).map((row) => <div className="mobile-evidence" key={row.id}><b>AI research angle · {row.label}</b><p>{row.searchQuery}</p><small>AI-derived research path · not a backlink</small><em>{row.why}</em><a href={`https://www.google.com/search?q=${encodeURIComponent(row.searchQuery)}`} target="_blank" rel="noreferrer">Research ↗</a></div>)}</article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Authority planning</span><h2>Backlinks, citations & publishers</h2></div><span>{authorityOpportunities.length}</span></header><p className="mobile-boundary">A research candidate is never called a backlink until a public placement is independently observed.</p>{authorityOpportunities.length ? authorityOpportunities.map((row) => <div className="mobile-evidence" key={row.id}><b>{row.publisher || "Publisher candidate"}</b><p>{row.relevance}</p><small>{row.evidenceState} · destination {row.recommendedDestination || "not selected"}</small>{row.url ? <a href={row.url} target="_blank" rel="noreferrer">Open source</a> : null}<em>{row.manualNextStep}</em></div>) : <p className="mobile-empty">No authority opportunities compiled yet.</p>}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Qualification ledger</span><h2>Targets & verified placements</h2></div><span>{data.authorityTargets.length}/{data.authorityPlacements.filter((row)=>row.status === "verified").length}</span></header>{data.authorityTargets.slice(0,20).map((row)=><div className="mobile-access" key={row.id}><div><b>{row.publisherName}</b><small>{row.status} · {row.risk} · {row.contactChannel || "contact not verified"}</small></div>{row.publisherUrl ? <a href={row.publisherUrl} target="_blank" rel="noreferrer">Open</a> : <span className="mobile-pill">{row.status}</span>}</div>)}{!data.authorityTargets.length ? <p className="mobile-empty">No qualified publisher targets yet.</p> : null}{data.authorityPlacements.filter((row)=>row.status === "verified").slice(0,12).map((row)=><div className="mobile-evidence" key={row.id}><b>Verified {row.evidenceType}</b><p>{row.destinationUrl}</p><small>{row.checkedAt || row.lastVerifiedAt || "verified"}</small><a href={row.sourceUrl} target="_blank" rel="noreferrer">Observed placement</a></div>)}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Drafts</span><h2>Outreach drafts</h2></div><span>{data.outreachDrafts.length}</span></header>{data.outreachDrafts.slice(0,15).map((row)=><div className="mobile-evidence" key={row.id}><b>{row.publisherName}</b><p>{row.subject}</p><small>{row.status} · placement {row.placementState}</small><button onClick={() => void shareGrowthText(`Outreach · ${row.publisherName}`, `${row.subject}\n\n${row.body}`, row.publisherUrl || undefined)}>Share draft</button></div>)}{!data.outreachDrafts.length ? <p className="mobile-empty">No outreach drafts prepared yet.</p> : null}</article>
      </section> : null}

      {tab === "plan" ? <section className="mobile-stack">
        {masterPlan ? <article className="mobile-card"><header><div><span className="mobile-kicker">Canonical SEO / GEO master plan</span><h2>Architecture → content → technical → local → authority → measurement</h2></div><span className="mobile-pill ready">{masterPlan.planVersion}</span></header><p>{masterPlan.objective}</p><div className="mobile-inline-actions"><button onClick={() => void runSeoGeoMasterReview()} disabled={busy === "seo-geo-master-review" || !data.aiRouterReady}>{busy === "seo-geo-master-review" ? "DeepSeek reviewing…" : seoGeoMasterReview ? "Refresh DeepSeek Master Review" : "Run DeepSeek Master Review"}</button>{seoGeoMasterReview ? <button onClick={() => void shareGrowthText(`${activeBusinessName} · SEO/GEO Master Review`, [seoGeoMasterReview.executiveDiagnosis, ...seoGeoMasterReview.seoPriorities, ...seoGeoMasterReview.geoPriorities, ...seoGeoMasterReview.contentPriorities].join("\n\n"))}>Share AI review</button> : null}</div><p className="mobile-boundary">Evidence {masterPlan.evidenceHash.slice(0,12)}… · compiler {masterPlan.compilerRunId ? masterPlan.compilerRunId.slice(0,12) : "not compiled"} · this plan proposes work; only canonical GrowthActions below can enter implementation state.</p>{!data.aiRouterReady ? <div className="mobile-warning-line">The deterministic Master Plan works without AI. Connect/verify DeepSeek only when you want the evidence-bound challenge/review.</div> : null}{seoGeoMasterReview ? <details open><summary>DeepSeek Master Review · current evidence</summary><p>{seoGeoMasterReview.executiveDiagnosis}</p>{seoGeoMasterReview.seoPriorities.slice(0,6).map((row,index)=><div className="mobile-evidence" key={`ai-seo-${index}`}><b>SEO priority {index+1}</b><p>{row}</p></div>)}{seoGeoMasterReview.geoPriorities.slice(0,5).map((row,index)=><div className="mobile-evidence" key={`ai-geo-${index}`}><b>GEO/local priority {index+1}</b><p>{row}</p></div>)}{seoGeoMasterReview.contentPriorities.slice(0,6).map((row,index)=><div className="mobile-evidence" key={`ai-content-${index}`}><b>Content priority {index+1}</b><p>{row}</p></div>)}<p className="mobile-boundary">{seoGeoMasterReview.boundary}</p></details> : null}{analysisSummary?.stale ? <div className="mobile-warning-line"><strong>{analysisSummary.stale} analysis type{analysisSummary.stale === 1 ? "" : "s"} stale.</strong> New evidence or strategy state arrived. Refresh the affected AI/analysis before relying on those conclusions: {analysisSummary.staleTypes.join(", ")}.</div> : <div className="mobile-success-line">Current analysis artifacts match this canonical evidence revision.</div>}<details open><summary>Priority sequence · {masterPlan.nextSequence.length}</summary>{masterPlan.nextSequence.map((row)=><div className="mobile-evidence" key={`${row.order}:${row.title}`}><b>{row.order}. {row.priority} · {row.authority === "canonical-growth-action" ? "CANONICAL ACTION" : "PROPOSAL"}</b><p>{row.title}</p><small>{row.reason}</small></div>)}</details><details><summary>Website architecture · {masterPlan.websiteArchitecture.length}</summary>{masterPlan.websiteArchitecture.slice(0,16).map((row)=><div className="mobile-evidence" key={row.id}><b>{row.priority} · {row.title}</b><p>{row.pageRole} · {row.targetIntent}</p><small>{row.destination || "destination to define"} · {row.authority === "canonical-growth-action" ? "canonical action" : "proposal"}</small><em>{row.reason}</em></div>)}</details><details><summary>Articles / content · {masterPlan.articlePlan.length}</summary>{masterPlan.articlePlan.slice(0,16).map((row)=><div className="mobile-evidence" key={row.id}><b>{row.priority} · {row.title}</b><p>{row.targetIntent} → {row.destination}</p><small>Proposal · evidence-bound · publish ≠ success</small><em>{row.why}</em></div>)}</details><details><summary>Technical SEO · {masterPlan.technicalPlan.length}</summary>{masterPlan.technicalPlan.map((row)=><div className="mobile-evidence" key={row.id}><b>{row.priority} · {row.change}</b><p>{row.why}</p><small>{row.authority === "canonical-growth-action" ? `Canonical ${row.canonicalGrowthActionId}` : "Proposal awaiting Strategy Compiler"}</small></div>)}</details><details><summary>Local / GEO · {masterPlan.localGeoPlan.length}</summary>{masterPlan.localGeoPlan.map((row)=><div className="mobile-evidence" key={row.id}><b>{row.priority} · {row.change}</b><p>{row.why}</p><small>{row.authority === "canonical-growth-action" ? "canonical action" : "proposal"}</small></div>)}</details><details><summary>Authority · {masterPlan.authorityPlan.length}</summary>{masterPlan.authorityPlan.slice(0,16).map((row)=><div className="mobile-evidence" key={row.id}><b>{row.priority} · {row.label}</b><p>{row.why}</p><small>{row.researchQuery} · {row.status}</small></div>)}</details><details><summary>Measurement / connections · {masterPlan.measurementPlan.length}</summary>{masterPlan.measurementPlan.map((row)=><div className="mobile-access" key={row.id}><div><b>{row.label}</b><small>{row.why}</small></div><span className={`mobile-pill ${row.status === "connected" ? "ready" : row.status === "blocked" ? "blocked" : ""}`}>{row.status}</span></div>)}</details><details><summary>Operating principles</summary>{masterPlan.principles.map((row,index)=><p className="mobile-boundary" key={index}>{index+1}. {row}</p>)}</details></article> : null}
        {publicDiscoveryCompetitors.length ? <article className="mobile-card"><header><div><span className="mobile-kicker">Public competitor context</span><h2>Observed market candidates & page signals</h2></div><span>{publicDiscoveryCompetitors.length}</span></header><p className="mobile-boundary">This is captured public market context for strategy. It is not proof of market share and an observed Google result position is not treated as a timeless rank.</p>{publicDiscoveryCompetitors.slice(0,16).map((row) => <div className="mobile-evidence" key={row.claimId}><b>{row.field === "search.competitorPageSignals" ? "Observed page signals" : "Observed market candidate"}</b><p>{row.value}</p><small>{row.provider} · observed</small>{row.sourceUrl ? <a href={row.sourceUrl} target="_blank" rel="noreferrer">Source</a> : null}</div>)}</article> : null}
        {zeroBudget ? <article className="mobile-card"><header><div><span className="mobile-kicker">Zero-Budget Growth Intelligence</span><h2>Opportunity proposals · useful now, not executable</h2></div><span className="mobile-pill ready">€0 data mode</span></header><p>{zeroBudget.clientNarrative.currentValue}</p><div className="mobile-inline-actions"><button onClick={() => void runZeroBudgetAI()} disabled={busy === "zero-budget-ai" || !data.aiRouterReady}>{busy === "zero-budget-ai" ? "DeepSeek/AI working…" : zeroBudget.aiEnrichment ? "Refresh AI enrichment" : "Enrich with DeepSeek / primary AI"}</button><button onClick={() => void shareGrowthText(`${activeBusinessName} · Zero-Budget Growth Plan`, [...zeroBudget.topActions.map((row,index) => `${index + 1}. PROPOSAL · ${row.title}\nWhy: ${row.why}\nFirst research step: ${row.firstStep}`), "", "Connection roadmap:", ...zeroBudget.connectionRoadmap.map((row) => `${row.label} — ${row.when}: ${row.why}`)].join("\n\n"))}>Share client plan</button></div>{!data.aiRouterReady ? <div className="mobile-warning-line">The deterministic plan works now. Connect/verify DeepSeek as the primary AI route only when you want AI expansion and drafts.</div> : null}<p className="mobile-boundary">{zeroBudget.boundary}</p>{zeroBudget.topActions.map((row) => <div className="mobile-ai-job" key={row.id}><div><b>{row.priority} · {row.area}</b><strong>{row.title}</strong><p>{row.why}</p><small>Proposal only · First research step: {row.firstStep}</small></div></div>)}{zeroBudget.aiEnrichment?.strategicPriorities.map((row) => <div className="mobile-evidence" key={row.id}><b>AI proposal · {row.title}</b><p>{row.why}</p><small>{row.firstAction}</small></div>)}</article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Unified Growth Blueprint</span><h2>{data.growthBlueprint?.primaryOutcome || "Growth plan"}</h2></div><div className="mobile-inline-actions"><button onClick={() => void shareGrowthText(`${activeBusinessName} · Growth plan`, planActions.slice(0,12).map((action,index) => `${index + 1}. ${action.title} — ${action.why}`).join("\n\n"))}>Share</button><span>{data.growthBlueprint?.evidenceCoveragePercent ?? 0}%</span></div></header>{data.growthBlueprint?.completionMatrix.map((row)=><div className="mobile-access" key={row.key}><div><b>{row.label}</b><small>{row.next}</small></div><span className={`mobile-pill ${row.status === "blueprint-ready" ? "ready" : ""}`}>{row.status}</span></div>)}</article>
        <article className="mobile-card"><header><div><span className="mobile-kicker">Canonical action authority</span><h2>{data.growthBlueprint?.actionAuthority.mode === "canonical" ? "Current GrowthActions" : "Compatibility Blueprint actions"}</h2></div><span>{planActions.length}</span></header><p className="mobile-boundary">{data.growthBlueprint?.actionAuthority.boundary}</p>{planActions.slice(0,12).map((action)=><div className="mobile-ai-job" key={action.id}><div><b>{action.isCanonicalNextBest ? "NEXT · " : ""}{action.priority} · {action.areaLabel}</b><strong>{action.title}</strong><p>{action.why}</p><small>{action.actionAuthority === "canonical-growth-action" ? `Canonical GrowthAction ${action.canonicalGrowthActionId} · ${action.canonicalStatus || "ready"}` : "Compatibility action"} · {action.evidenceConfidence} confidence</small></div><button onClick={() => void openAssetPack(action.id)} disabled={busy.startsWith("asset:")}>{busy === `asset:${action.id}` ? "Preparing…" : "Prepare"}</button></div>)}{!planActions.length ? <p className="mobile-empty">No canonical GrowthAction is currently ready. Analysis proposals below can inform the next Strategy Compiler run, but cannot be applied from this screen.</p> : null}</article>
        {data.growthBlueprint?.proposalActions.length ? <article className="mobile-card"><header><div><span className="mobile-kicker">Analysis proposals</span><h2>Evidence-backed ideas awaiting canonicalization</h2></div><span>{data.growthBlueprint.proposalActions.length}</span></header><p className="mobile-boundary">These rows may come from Zero-Budget, research gaps, keywords, authority analysis, AI or Program context. They are not executable actions until the Strategy Compiler materializes a canonical GrowthAction.</p>{data.growthBlueprint.proposalActions.slice(0,12).map((action)=><div className="mobile-evidence" key={action.id}><b>{action.priority} · {action.areaLabel} · proposal</b><p>{action.title}</p><small>{action.evidenceConfidence} confidence · {action.blockers[0] || "Candidate for the next strategy compilation."}</small></div>)}</article> : null}
        <article className="mobile-card"><header><div><span className="mobile-kicker">Content system</span><h2>Recommended assets</h2></div><span>{data.growthBlueprint?.contentRecommendations.length || 0}</span></header>{data.growthBlueprint?.contentRecommendations.slice(0,10).map((row)=><div className="mobile-evidence" key={row.id}><b>{row.title}</b><p>{row.format} · {row.primaryIntent}</p><small>Destination: {row.targetDestination} · {row.evidenceState}</small><em>{row.whyNow}</em></div>)}</article>
      </section> : null}

      {tab === "evidence" ? <section className="mobile-stack"><article className="mobile-card"><header><div><span className="mobile-kicker">Canonical observations</span><h2>Latest evidence</h2></div><span>{data.evidence.length}</span></header>{data.evidence.length ? data.evidence.slice(0,30).map((claim) => <div className="mobile-evidence" key={claim.claimId}><b>{claim.field}</b>{!claim.usableForAnalysis ? <small>Context only · not used for readiness</small> : null}<p>{claim.value || "Observed; no compact text value."}</p><small>{claim.provider} · {new Date(claim.observedAt).toLocaleString()} · confidence {Math.round(claim.confidence * 100)}%</small>{claim.sourceUrl ? <a href={claim.sourceUrl} target="_blank" rel="noreferrer">Source</a> : null}{claim.attachment ? <a href={claim.attachment.href} target="_blank" rel="noreferrer">Attachment · {claim.attachment.fileName}</a> : null}</div>) : <p className="mobile-empty">No canonical evidence has been persisted for this business yet.</p>}</article></section> : null}

      {tab === "ai-drafts" ? <section className="mobile-stack">{analysisSummary ? <article className="mobile-card"><header><div><span className="mobile-kicker">Versioned analysis</span><h2>Evidence-bound freshness</h2></div><span className={`mobile-pill ${analysisSummary.stale ? "blocked" : "ready"}`}>{analysisSummary.current} current · {analysisSummary.stale} stale</span></header><p className="mobile-boundary">Every Step-4 AI/analysis artifact is bound to the canonical evidence hash and, when relevant, the Strategy Compiler run. Stale analysis remains historical context but must be refreshed before it is treated as current planning input.</p>{analysisSummary.latest.map((row)=><div className="mobile-access" key={row.id}><div><b>{row.artifactType}</b><small>{row.providerId}{row.model ? ` · ${row.model}` : ""} · evidence {row.evidenceHash.slice(0,10)}…</small><small>{row.freshnessReason}</small></div><span className={`mobile-pill ${row.freshness === "current" ? "ready" : "blocked"}`}>{row.freshness}</span></div>)}</article> : null}<article className="mobile-card"><header><div><span className="mobile-kicker">Server-side AI Router</span><h2>Safe draft jobs</h2></div><span>{data.aiJobs.length}</span></header>{!data.aiRouterReady ? <div className="mobile-warning-line">Connect at least one server AI Router route first.</div> : null}{data.aiJobs.length ? data.aiJobs.map((job) => <div className="mobile-ai-job" key={`${job.commitmentId}:${job.recipeId}`}><div><b>{job.recipeLabel}</b><strong>{job.commitmentTitle}</strong><p>{job.reason}</p>{job.blockers.length ? <small>{job.blockers.join(" ")}</small> : <small>Draft-only · no external mutation</small>}{job.lastReceipt ? <><em>Last: {job.lastReceipt.status} · {job.lastReceipt.provider.providerLabel || "no provider"}</em>{job.lastReceipt.status === "succeeded" && job.lastReceipt.output ? <button onClick={() => void shareGrowthText(`${job.recipeLabel} · ${job.commitmentTitle}`, typeof job.lastReceipt!.output === "string" ? job.lastReceipt!.output : JSON.stringify(job.lastReceipt!.output, null, 2))}>Share last draft</button> : null}</> : null}</div><button onClick={() => void prepare(job.commitmentId, job.recipeId)} disabled={!job.canPrepare || !data.aiRouterReady || busy === `${job.commitmentId}:${job.recipeId}`}>{busy === `${job.commitmentId}:${job.recipeId}` ? "Preparing…" : "Prepare AI draft"}</button></div>) : <p className="mobile-empty">No AI-eligible Growth Program commitments are available yet.</p>}</article></section> : null}

      {tab === "approvals" ? <section className="mobile-stack"><article className="mobile-card"><header><div><span className="mobile-kicker">Canonical handoff</span><h2>Program action</h2></div><span className={`mobile-pill ${data.programAction.state === "compiled" ? "ready" : "blocked"}`}>{data.programAction.state}</span></header>{data.programAction.latestReceipt ? <div className="mobile-evidence"><b>{data.programAction.latestReceipt.actionType}</b><p>Commitment {data.programAction.latestReceipt.commitmentId}</p><small>Action {data.programAction.latestReceipt.actionId} · contract {data.programAction.latestReceipt.actionContractHash.slice(0,12)}…</small><a href="/app">Open Policy / Approval in Full OS</a></div> : <p className="mobile-empty">{data.programAction.blocker || "Compile the current Program-scoped GrowthAction first."}</p>}<p className="mobile-boundary">Phase 6 creates only the immutable Program → GrowthAction compilation receipt. Phase 7 still requires the existing canonical Policy/Approval/Workflow path and independent verification before Program completion.</p></article><article className="mobile-card"><header><div><span className="mobile-kicker">Human decisions</span><h2>Other approvals</h2></div><span>{data.approvals.length}</span></header>{data.approvals.length ? data.approvals.map((item) => <div className="mobile-task" key={item.id}><div><b>{item.title}</b><small>{item.detail}</small></div><span className="mobile-pill blocked">{item.status}</span></div>) : <p className="mobile-empty">No other approval item is waiting in the legacy/canonical surfaces exposed here.</p>}</article></section> : null}

      {tab === "business" ? <section className="mobile-stack"><article className="mobile-card"><span className="mobile-kicker">Pinned context</span><h2>{data.activeBusiness.name}</h2><p>{data.activeBusiness.primaryGoal}</p><select value={data.activeBusinessId} onChange={(event) => void chooseBusiness(event.target.value)}>{data.businesses.map((business) => <option value={business.id} key={business.id}>{business.name} · {business.city}</option>)}</select></article><article className="mobile-card"><header><div><span className="mobile-kicker">Access readiness</span><h2>Connections & blockers</h2></div></header>{data.accessReadiness.map((item) => <div className="mobile-access" key={item.key}><div><b>{item.label}</b><small>{item.detail}</small></div>{item.href ? <a href={item.href}>Open</a> : <span className={`mobile-pill ${item.status === "blocked" ? "blocked" : item.status === "connected" ? "ready" : ""}`}>{item.status}</span>}</div>)}</article><article className="mobile-card"><span className="mobile-kicker">Scout intelligence</span><h2>{scoutReachable ? "Unified Scout connected" : "Scout connection"}</h2><p className="mobile-boundary">{scoutProfile?.boundary || "Scout can scan, measure and plan independently; connect Scout when you want browser-side Maps capture or device AI."}</p>{scoutProfile?.legacyCredentialsPresent ? <div className="mobile-warning-line">Device provider credentials are stored in the Scout browser profile and {scoutProfile.legacyDirectAiEnabled ? "are enabled for Scout AI." : "remain disabled until you explicitly enable device AI."}</div> : null}</article><article className="mobile-card"><span className="mobile-kicker">Phone completion alerts</span><h2>{notificationsEnabled ? "Notifications enabled" : "Optional notifications"}</h2><p className="mobile-boundary">When enabled, Growth OS can notify this phone when provider research, GA4 sync, AI drafts or offline outbox synchronization finishes. No notification is required for operation.</p><button onClick={() => void enableNotifications()}>{notificationsEnabled ? "Re-check notification permission" : "Enable notifications"}</button></article><article className="mobile-card"><span className="mobile-kicker">Safety boundary</span><p className="mobile-boundary">{data.boundary}</p></article></section> : null}
    </> : null}

    <details className="mobile-more-nav"><summary>More controls</summary><div>{knownTabs.filter((item) => !tabs.some((primary) => primary.id === item.id)).map((item) => <button key={item.id} onClick={() => void chooseTab(item.id)} disabled={!data.activeBusiness}>{item.label}</button>)}</div></details>
    <nav className="mobile-bottom-nav" aria-label="Mobile operator navigation">{tabs.map((item) => <button key={item.id} className={tab === item.id ? "active" : ""} onClick={() => void chooseTab(item.id)} disabled={!data.activeBusiness}><span>{item.label}</span></button>)}</nav>
  </main>;
}
