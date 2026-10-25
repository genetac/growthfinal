"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AgencyOrderCenter } from "./agency-order-center";
import { AgencySalesPipeline } from "./agency-sales-pipeline";

type PortfolioFilter =
  | "all"
  | "high-value"
  | "quick-win"
  | "needs-approval"
  | "ready-to-queue"
  | "auto-running"
  | "critical-regression"
  | "failed"
  | "website-missing"
  | "gbp-disconnected"
  | "no-measurement"
  | "client-blocked"
  | "prospect"
  | "managed-client"
  | "unclassified"
  | "proposal-accepted";

type AgencyBatchOperation =
  | "compile-next-actions"
  | "evaluate-policies"
  | "run-due-monitoring"
  | "queue-authorized-actions";

type ExpectedValue = {
  low: number | null;
  high: number | null;
  currency: string;
  basis: string;
};

type AttentionItem = {
  key: string;
  kind: string;
  severity: "critical" | "high" | "medium" | "low";
  priority: number;
  sourceType: string;
  sourceId: string;
  businessId: string;
  businessName: string;
  prospectId: string;
  orderRequestId: string;
  title: string;
  reason: string;
  suggestedAction: string;
  requiredPermission: "read" | "operate" | "approve";
  dueAt: string | null;
  overdue: boolean;
  sourceUpdatedAt: string;
  target: "business" | "prospect-queue" | "order-center";
  snoozedUntil: string | null;
  snoozeNote: string;
};

type AgencyState = {
  engineVersion: string;
  generatedAt: string;
  summary: {
    businessCount: number;
    opportunityCount: number;
    needsApproval: number;
    readyToQueue: number;
    activeWorkflows: number;
    failures: number;
    prospects: number;
    managedClients: number;
    unclassifiedBusinesses: number;
    acceptedProposals: number;
    knownValueBusinessCount: number;
    addressableValueByCurrency: Record<
      string,
      { low: number; high: number; knownBusinesses: number }
    >;
  };
  filterCounts: Record<PortfolioFilter, number>;
  attention: {
    engineVersion: string;
    summary: {
      active: number;
      critical: number;
      high: number;
      overdue: number;
      sales: number;
      delivery: number;
      failures: number;
      snoozed: number;
    };
    items: AttentionItem[];
    snoozed: AttentionItem[];
    next: AttentionItem | null;
    boundary: string;
  };
  portfolio: Array<{
    business: {
      id: string;
      name: string;
      category: string;
      city: string;
      country: string;
      website: string;
      status: string;
      updatedAt: string;
    };
    growthHealth: {
      score: number | null;
      coveragePercent: number;
      measuredDimensions: number;
      totalDimensions: number;
    };
    opportunityScore: number | null;
    nextBestAction: {
      id: string;
      title: string;
      actionType: string;
      objective: string;
      status: string;
      priorityScore: number | null;
      confidence: number;
      risk: number;
      effort: number;
      expectedValue: ExpectedValue;
    } | null;
    economics: {
      modeled: boolean;
      currency: string;
      provenance: string;
    };
    lifecycle: {
      mode: string;
      stage: string;
      evidenceBoundary: string;
      contactName: string;
      nextAction: string;
      nextActionAt: string | null;
      convertedAt: string | null;
    };
    proposal: {
      id: string;
      proposalNumber: string;
      status: string;
      validUntil: string;
      snapshotHash: string;
      updatedAt: string;
    } | null;
    autonomy: {
      level: number | null;
      decision: string;
      decisionAt: string | null;
    };
    workflow: {
      id: string;
      state: string;
      waitingReason: string;
      attemptCount: number;
      lastError: string;
      updatedAt: string;
    } | null;
    verification: {
      id: string;
      status: string;
      checkedAt: string | null;
      updatedAt: string;
    } | null;
    monitoring: {
      enabled: boolean;
      nextRunAt: string | null;
      lastRunAt: string | null;
      latestStatus: string;
      criticalCount: number;
      regressionCount: number;
    };
    connections: { googleBusinessProfile: string };
    flags: PortfolioFilter[];
  }>;
  marketplace: Array<{
    id: string;
    businessId: string;
    businessName: string;
    category: string;
    title: string;
    objective: string;
    status: string;
    priorityScore: number;
    opportunityScore: number;
    evidenceCoveragePercent: number;
    expectedValue: ExpectedValue;
    action: {
      id: string;
      actionType: string;
      confidence: number;
      risk: number;
      effort: number;
      status: string;
    } | null;
    isNextBest: boolean;
  }>;
  batches: Array<{
    id: string;
    operation: AgencyBatchOperation;
    operationLabel: string;
    status: string;
    itemCount: number;
    succeededCount: number;
    skippedCount: number;
    failedCount: number;
    cancelledCount: number;
    requestedBy: string;
    note: string;
    completedAt: string | null;
    createdAt: string;
    items: Array<{
      id: string;
      businessId: string;
      businessName: string;
      status: string;
      attemptCount: number;
      maxAttempts: number;
      lastError: string;
      result: Record<string, unknown>;
    }>;
  }>;
  scoutConvergence: {
    version: string;
    operatorScopes: string[];
    activeScope: string;
    registeredBusinessCount: number;
    concurrentGoogleTabs: number;
    interBusinessCooldownSec: number;
    maxActiveScoutJobs: number;
    maxDailyGoogleQueries: number;
    rawEvidenceSharing: boolean;
    derivedDossierDelivery: boolean;
    boundary: string;
  };
  batchOperations: Record<
    AgencyBatchOperation,
    {
      label: string;
      description: string;
      permission: "operate" | "approve";
      executionBoundary: string;
    }
  >;
  boundary: string;
};

const filterLabels: Record<PortfolioFilter, string> = {
  all: "All businesses",
  "high-value": "High value",
  "quick-win": "Quick wins",
  "needs-approval": "Needs approval",
  "ready-to-queue": "Ready to queue",
  "auto-running": "Auto-running",
  "critical-regression": "Critical regression",
  failed: "Failures",
  "website-missing": "Website missing",
  "gbp-disconnected": "GBP disconnected",
  "no-measurement": "No measurement",
  "client-blocked": "Waiting / blocked",
  prospect: "Prospects",
  "managed-client": "Managed clients",
  unclassified: "Unclassified",
  "proposal-accepted": "Proposal accepted",
};

const formatNumber = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);

function formatMoney(value: ExpectedValue | null | undefined) {
  if (!value || (value.low === null && value.high === null)) return "Not modeled";
  const formatter = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: value.currency || "EUR",
    maximumFractionDigits: 0,
  });
  if (value.low !== null && value.high !== null) {
    return `${formatter.format(value.low)}–${formatter.format(value.high)}/mo`;
  }
  return `${formatter.format(value.high ?? value.low ?? 0)}/mo`;
}

function statusTone(status: string) {
  if (/failed|dead-letter|blocked|regression|error/i.test(status)) return "bad";
  if (/completed|succeeded|verified|eligible|connected/i.test(status)) return "good";
  if (/running|queued|approval|waiting/i.test(status)) return "warn";
  return "quiet";
}

export function AgencyGodMode({
  canOperate,
  canApprove,
  openBusiness,
}: {
  canOperate: boolean;
  canApprove: boolean;
  openBusiness: (businessId: string) => void;
}) {
  const [state, setState] = useState<AgencyState | null>(null);
  const [filter, setFilter] = useState<PortfolioFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [operation, setOperation] = useState<AgencyBatchOperation>(
    "compile-next-actions",
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showSnoozedAttention, setShowSnoozedAttention] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/agency", { cache: "no-store" });
    const payload = (await response.json()) as AgencyState & { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Agency command center could not load.");
    }
    setState(payload);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Agency command center could not load.",
        ),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!state) return;
    const hasRunningBatch = state.batches.some((batch) => ["queued", "running"].includes(batch.status));
    const intervalMs = hasRunningBatch ? 15_000 : 30_000;
    const timer = window.setInterval(() => {
      void load().catch(() => undefined);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [load, state]);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (state?.portfolio || []).filter((item) => {
      if (filter !== "all" && !item.flags.includes(filter)) return false;
      if (!normalized) return true;
      return [
        item.business.name,
        item.business.category,
        item.business.city,
        item.nextBestAction?.title || "",
        item.nextBestAction?.actionType || "",
      ].some((value) => value.toLowerCase().includes(normalized));
    });
  }, [filter, query, state?.portfolio]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const applyCommand = async (
    command: "process-batch" | "cancel-batch" | "retry-batch",
    batchId: string,
    limit = 10,
  ) => {
    setBusy(`${command}:${batchId}`);
    setError("");
    try {
      const response = await fetch("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, batchId, limit }),
      });
      const payload = (await response.json()) as {
        state?: AgencyState;
        error?: string;
      };
      if (!response.ok || !payload.state) {
        throw new Error(payload.error || "Agency batch command failed.");
      }
      setState(payload.state);
      setNotice(
        command === "process-batch"
          ? "The next durable batch items were processed. Remaining items stay queued for the Worker scheduler."
          : command === "retry-batch"
            ? "Failed items were returned to the durable queue."
            : "Queued items were cancelled; an item already holding a lease may finish safely.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Agency batch command failed.");
    } finally {
      setBusy("");
    }
  };

  const updateAttention = async (
    command: "snooze-attention" | "unsnooze-attention",
    item: AttentionItem,
  ) => {
    setBusy(`${command}:${item.key}`);
    setError("");
    setNotice("");
    try {
      const payload: Record<string, unknown> = { command, attentionKey: item.key };
      if (command === "snooze-attention") {
        payload.snoozedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        payload.note = "Operator snoozed from Agency Attention Queue for 24 hours.";
      }
      const response = await fetch("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as { state?: AgencyState; error?: string };
      if (!response.ok || !result.state) throw new Error(result.error || "Attention queue update failed.");
      setState(result.state);
      setNotice(
        command === "snooze-attention"
          ? "Attention item snoozed for 24 hours. The underlying prospect/workflow/business state was not changed."
          : "Attention item returned to the active queue.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Attention queue update failed.");
    } finally {
      setBusy("");
    }
  };

  const openAttention = (item: AttentionItem) => {
    if (item.target === "business" && item.businessId) {
      openBusiness(item.businessId);
      return;
    }
    if (item.target === "prospect-queue") {
      window.open("/prospects", "_blank", "noopener,noreferrer");
      return;
    }
    document.getElementById("agency-order-center")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const createBatch = async () => {
    if (!selected.length) {
      setError("Select at least one visible business first.");
      return;
    }
    setBusy("create-batch");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/agency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: "create-batch",
          operation,
          businessIds: selected,
          idempotencyKey: `agency:${operation}:${crypto.randomUUID()}`,
        }),
      });
      const payload = (await response.json()) as {
        result?: { batch?: { id?: string }; duplicate?: boolean };
        state?: AgencyState;
        error?: string;
      };
      if (!response.ok || !payload.state) {
        throw new Error(payload.error || "Agency batch could not be created.");
      }
      setState(payload.state);
      setSelected([]);
      const batchId = payload.result?.batch?.id;
      setNotice(
        payload.result?.duplicate
          ? "The identical durable batch was recovered idempotently."
          : "Batch queued durably. No approval or connector execution was inferred from selection.",
      );
      if (batchId && !payload.result?.duplicate) {
        await applyCommand(
          "process-batch",
          batchId,
          operation === "run-due-monitoring" ? 1 : 10,
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Agency batch could not be created.");
    } finally {
      setBusy("");
    }
  };

  if (!state) {
    return (
      <section className="agency-loading">
        <p className="eyebrow">Today</p>
        <h1>Preparing today’s workspace…</h1>
        {error && <p className="agency-inline-error">{error}</p>}
      </section>
    );
  }

  const operationPolicy = state.batchOperations[operation];
  const operationAllowed =
    operationPolicy.permission === "approve" ? canApprove : canOperate;
  const valueSummaries = Object.entries(
    state.summary.addressableValueByCurrency,
  );

  return (
    <div className="agency-god-mode">
      <section className="agency-hero">
        <div>
          <p className="eyebrow">Today</p>
          <h1>See what needs attention and what should happen next.</h1>
          <p>
            The current view uses the existing business evidence, attention queue and Next Best Action. Unknown value remains unknown, and viewing or selecting work never becomes approval.
          </p>
        </div>
        <aside>
          <span>Known addressable monthly range</span>
          <strong>
            {valueSummaries.length
              ? valueSummaries
                  .map(([currency, value]) =>
                    formatMoney({
                      low: value.low,
                      high: value.high,
                      currency,
                      basis: "portfolio-current-next-actions",
                    }),
                  )
                  .join(" · ")
              : "Not modeled"}
          </strong>
          <small>
            {state.summary.knownValueBusinessCount}/{state.summary.businessCount}
            {" "}businesses have explicit economics-backed values
          </small>
        </aside>
      </section>

      <section className="agency-message">
        <span>◎</span>
        <p>
          <strong>Scout agency convergence · {state.scoutConvergence.version}</strong><br />
          {state.scoutConvergence.registeredBusinessCount} workspace businesses · one global Google worker · {state.scoutConvergence.interBusinessCooldownSec}s cross-client cooldown · raw evidence sharing {state.scoutConvergence.rawEvidenceSharing ? "enabled" : "blocked"}. Derived dossiers remain deliverable.
        </p>
      </section>

      {(error || notice) && (
        <div className={error ? "agency-message error" : "agency-message"}>
          <span>{error ? "!" : "✓"}</span>
          <p>{error || notice}</p>
          <button
            type="button"
            onClick={() => {
              setError("");
              setNotice("");
            }}
          >
            ×
          </button>
        </div>
      )}

      <section className="agency-attention-center">
        <header>
          <div>
            <p className="eyebrow">Attention</p>
            <h2>What needs your attention next?</h2>
            <p>
              One deterministic queue across sales, approvals, failures and monitoring.
              Snooze only hides an item temporarily; it never changes the underlying source.
            </p>
          </div>
          <div className="agency-attention-kpis">
            <span><strong>{state.attention.summary.active}</strong> active</span>
            <span className={state.attention.summary.critical ? "bad" : "quiet"}><strong>{state.attention.summary.critical}</strong> critical</span>
            <span><strong>{state.attention.summary.overdue}</strong> overdue</span>
          </div>
        </header>

        {state.attention.next ? (
          <article className={`agency-attention-next ${state.attention.next.severity}`}>
            <div>
              <span>{state.attention.next.severity} · priority {state.attention.next.priority}</span>
              <h3>{state.attention.next.businessName}</h3>
              <strong>{state.attention.next.title}</strong>
              <p>{state.attention.next.reason}</p>
              <small>{state.attention.next.suggestedAction}</small>
              {state.attention.next.dueAt && (
                <small className={state.attention.next.overdue ? "bad" : "quiet"}>
                  {state.attention.next.overdue ? "Overdue since" : "Due"} {new Date(state.attention.next.dueAt).toLocaleString()}
                </small>
              )}
            </div>
            <div className="agency-attention-actions">
              <button type="button" className="button primary" onClick={() => openAttention(state.attention.next!)}>
                Open next
              </button>
              <button
                type="button"
                className="button ghost small"
                disabled={Boolean(busy)}
                onClick={() => updateAttention("snooze-attention", state.attention.next!)}
              >
                Snooze 24h
              </button>
            </div>
          </article>
        ) : (
          <div className="agency-empty">No unresolved Agency Attention item exists in the current access scope.</div>
        )}

        <div className="agency-attention-tabs">
          <span>Sales {state.attention.summary.sales}</span>
          <span>Delivery {state.attention.summary.delivery}</span>
          <span>Failures / regressions {state.attention.summary.failures}</span>
          <button type="button" className="button ghost small" onClick={() => setShowSnoozedAttention((value) => !value)}>
            {showSnoozedAttention ? "Hide snoozed" : `Snoozed ${state.attention.summary.snoozed}`}
          </button>
        </div>

        <div className="agency-attention-list">
          {(showSnoozedAttention ? state.attention.snoozed : state.attention.items).slice(0, 40).map((item) => (
            <article key={item.key} className={item.severity}>
              <div className="agency-attention-rank">
                <strong>{item.priority}</strong>
                <small>{item.severity}</small>
              </div>
              <div>
                <strong>{item.businessName}</strong>
                <span>{item.title}</span>
                <p>{item.reason}</p>
                <small>{item.suggestedAction}</small>
                {item.snoozedUntil && showSnoozedAttention && (
                  <small>Snoozed until {new Date(item.snoozedUntil).toLocaleString()}</small>
                )}
              </div>
              <div className="agency-attention-row-actions">
                {!showSnoozedAttention && (
                  <button type="button" className="button ghost small" onClick={() => openAttention(item)}>Open</button>
                )}
                <button
                  type="button"
                  className="button ghost small"
                  disabled={Boolean(busy)}
                  onClick={() => void updateAttention(showSnoozedAttention ? "unsnooze-attention" : "snooze-attention", item)}
                >
                  {showSnoozedAttention ? "Return" : "Snooze"}
                </button>
              </div>
            </article>
          ))}
        </div>
        <small className="agency-attention-boundary">{state.attention.boundary}</small>
      </section>

      <section className="agency-summary-grid">
        <article>
          <span>Businesses</span>
          <strong>{state.summary.businessCount}</strong>
          <small>inside this exact access scope</small>
        </article>
        <article>
          <span>Current opportunities</span>
          <strong>{state.summary.opportunityCount}</strong>
          <small>latest compiler run only</small>
        </article>
        <article>
          <span>Needs approval</span>
          <strong>{state.summary.needsApproval}</strong>
          <small>hash-bound policy decision</small>
        </article>
        <article>
          <span>Ready to queue</span>
          <strong>{state.summary.readyToQueue}</strong>
          <small>still not connector execution</small>
        </article>
        <article className={state.attention.summary.failures ? "danger" : ""}>
          <span>Failure / regression center</span>
          <strong>{state.attention.summary.failures}</strong>
          <small>execution, verification or critical monitoring</small>
        </article>
      </section>

      <AgencySalesPipeline
        canOperate={canOperate}
        canApprove={canApprove}
        opportunities={state.marketplace}
        onChanged={load}
      />

      <AgencyOrderCenter
        canApprove={canApprove}
        opportunities={state.marketplace}
        onChanged={load}
      />

      <section className="agency-portfolio-section">
        <header>
          <div>
            <p className="eyebrow">Cross-business command center</p>
            <h2>Portfolio priority queue</h2>
            <p>
              Health uses only the latest real scan scores. Economic value appears
              only when an explicit expected-value range exists.
            </p>
          </div>
          <label className="agency-search">
            <span>Search portfolio</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Business, city or action"
            />
          </label>
        </header>

        <div className="agency-filter-row" aria-label="Portfolio filters">
          {(Object.keys(filterLabels) as PortfolioFilter[]).map((key) => (
            <button
              type="button"
              key={key}
              className={filter === key ? "active" : ""}
              onClick={() => setFilter(key)}
            >
              {filterLabels[key]}
              <b>{state.filterCounts[key] || 0}</b>
            </button>
          ))}
        </div>

        <div className="agency-selection-bar">
          <div>
            <strong>{selected.length} selected</strong>
            <span>{visible.length} visible in the current filter</span>
          </div>
          <button
            type="button"
            className="button ghost small"
            onClick={() =>
              setSelected(
                visible.every((item) => selectedSet.has(item.business.id))
                  ? selected.filter(
                      (id) => !visible.some((item) => item.business.id === id),
                    )
                  : Array.from(
                      new Set([
                        ...selected,
                        ...visible.map((item) => item.business.id),
                      ]),
                    ),
              )
            }
          >
            {visible.every((item) => selectedSet.has(item.business.id))
              ? "Clear visible"
              : "Select visible"}
          </button>
        </div>

        <div className="agency-portfolio-table" role="table">
          <div className="agency-portfolio-head" role="row">
            <span />
            <span>Business</span>
            <span>Opportunity</span>
            <span>Health</span>
            <span>Next Best Action</span>
            <span>Expected value</span>
            <span>Policy / workflow</span>
            <span />
          </div>
          {visible.map((item) => (
            <article key={item.business.id} role="row">
              <label className="agency-check">
                <input
                  type="checkbox"
                  checked={selectedSet.has(item.business.id)}
                  onChange={(event) =>
                    setSelected((current) =>
                      event.target.checked
                        ? Array.from(new Set([...current, item.business.id]))
                        : current.filter((id) => id !== item.business.id),
                    )
                  }
                />
                <span />
              </label>
              <div className="agency-business-cell">
                <strong>{item.business.name}</strong>
                <small>
                  {item.business.category || "Uncategorized"} · {item.business.city}
                </small>
                <span className={statusTone(item.lifecycle.mode)}>
                  {item.lifecycle.mode} · {item.lifecycle.stage}
                </span>
                <div>
                  {item.flags.slice(0, 3).map((flag) => (
                    <i key={flag}>{filterLabels[flag]}</i>
                  ))}
                </div>
              </div>
              <div className="agency-score-cell">
                <strong>{item.opportunityScore ?? "—"}</strong>
                <small>priority / 100</small>
              </div>
              <div className="agency-score-cell">
                <strong>{item.growthHealth.score ?? "—"}</strong>
                <small>
                  {item.growthHealth.measuredDimensions}/
                  {item.growthHealth.totalDimensions} dimensions
                </small>
              </div>
              <div className="agency-action-cell">
                <strong>{item.nextBestAction?.title || "Compile first action"}</strong>
                <small>
                  {item.nextBestAction
                    ? `${item.nextBestAction.confidence}% confidence · risk ${Math.round(item.nextBestAction.risk * 100)}%`
                    : "No current deterministic action"}
                </small>
              </div>
              <div className="agency-value-cell">
                <strong>{formatMoney(item.nextBestAction?.expectedValue)}</strong>
                <small>
                  {item.economics.modeled
                    ? item.economics.provenance
                    : "No economics profile"}
                </small>
              </div>
              <div className="agency-state-cell">
                <span className={statusTone(item.autonomy.decision)}>
                  L{item.autonomy.level ?? "—"} · {item.autonomy.decision}
                </span>
                <span className={statusTone(item.workflow?.state || "not-queued")}>
                  {item.workflow?.state || "not queued"}
                </span>
                <small>
                  verification {item.verification?.status || "not requested"}
                </small>
              </div>
              <button
                type="button"
                className="button ghost small"
                onClick={() => openBusiness(item.business.id)}
              >
                Open
              </button>
            </article>
          ))}
          {!visible.length && (
            <div className="agency-empty">
              No business matches this exact filter. Growth OS does not generate
              placeholder opportunities.
            </div>
          )}
        </div>
      </section>

      <section className="agency-batch-console">
        <header>
          <div>
            <p className="eyebrow">Governed batch coordinator</p>
            <h2>Apply one safe operation to the selected set.</h2>
          </div>
          <strong>{selected.length} business(es)</strong>
        </header>
        <div className="agency-batch-create">
          <label>
            <span>Operation contract</span>
            <select
              value={operation}
              onChange={(event) =>
                setOperation(event.target.value as AgencyBatchOperation)
              }
            >
              {(Object.keys(state.batchOperations) as AgencyBatchOperation[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {state.batchOperations[key].label}
                  </option>
                ),
              )}
            </select>
          </label>
          <div>
            <strong>{operationPolicy.label}</strong>
            <p>{operationPolicy.description}</p>
            <small>{operationPolicy.executionBoundary}</small>
          </div>
          <button
            type="button"
            className="button primary"
            disabled={Boolean(busy) || !selected.length || !operationAllowed}
            onClick={createBatch}
          >
            {busy === "create-batch" ? "Queuing…" : "Create durable batch"}
          </button>
        </div>
        {!operationAllowed && (
          <p className="agency-permission-note">
            This operation requires {operationPolicy.permission} permission for
            every selected business.
          </p>
        )}

        <div className="agency-batch-ledger">
          {state.batches.slice(0, 10).map((batch) => {
            const complete =
              batch.succeededCount +
              batch.skippedCount +
              batch.failedCount +
              batch.cancelledCount;
            const batchPolicy = state.batchOperations[batch.operation];
            const batchAllowed =
              batchPolicy.permission === "approve" ? canApprove : canOperate;
            const failedItems = batch.items.filter(
              (item) => item.status === "failed" || item.lastError,
            );
            return (
              <article key={batch.id}>
                <header>
                  <div>
                    <span className={statusTone(batch.status)}>{batch.status}</span>
                    <strong>{batch.operationLabel}</strong>
                    <small>
                      {new Date(batch.createdAt).toLocaleString()} · {batch.requestedBy}
                    </small>
                  </div>
                  <b>
                    {complete}/{batch.itemCount}
                  </b>
                </header>
                <div className="agency-batch-progress">
                  <span
                    style={{
                      width: `${batch.itemCount ? (complete / batch.itemCount) * 100 : 0}%`,
                    }}
                  />
                </div>
                <p>{batch.note}</p>
                <footer>
                  <span>✓ {batch.succeededCount}</span>
                  <span>Skipped {batch.skippedCount}</span>
                  <span>Failed {batch.failedCount}</span>
                  <span>Cancelled {batch.cancelledCount}</span>
                  {["queued", "running"].includes(batch.status) && batchAllowed && (
                    <button
                      type="button"
                      className="button ghost small"
                      disabled={Boolean(busy)}
                      onClick={() => applyCommand("process-batch", batch.id)}
                    >
                      Process next
                    </button>
                  )}
                  {["queued", "running"].includes(batch.status) && batchAllowed && (
                    <button
                      type="button"
                      className="button ghost small"
                      disabled={Boolean(busy)}
                      onClick={() => applyCommand("cancel-batch", batch.id)}
                    >
                      Cancel queued
                    </button>
                  )}
                  {batch.failedCount > 0 && batchAllowed && (
                    <button
                      type="button"
                      className="button ghost small"
                      disabled={Boolean(busy)}
                      onClick={() => applyCommand("retry-batch", batch.id)}
                    >
                      Retry failed
                    </button>
                  )}
                </footer>
                {failedItems.length > 0 && (
                  <details>
                    <summary>Failure / retry receipts ({failedItems.length})</summary>
                    <div>
                      {failedItems.map((item) => (
                        <p key={item.id}>
                          <strong>{item.businessName}</strong>
                          <span>
                            {item.status} · attempt {item.attemptCount}/
                            {item.maxAttempts}
                          </span>
                          <small>{item.lastError || "Awaiting retry"}</small>
                        </p>
                      ))}
                    </div>
                  </details>
                )}
              </article>
            );
          })}
          {!state.batches.length && (
            <div className="agency-empty">No agency batch has been created yet.</div>
          )}
        </div>
      </section>

      <section className="agency-marketplace">
        <header>
          <div>
            <p className="eyebrow">Opportunity marketplace</p>
            <h2>{state.marketplace.length} current opportunities across the portfolio</h2>
            <p>
              Sorted by deterministic priority, then known expected value. Only
              opportunities from each business&apos;s latest compiler run appear.
            </p>
          </div>
        </header>
        <div>
          {state.marketplace.slice(0, 100).map((item, index) => (
            <article key={item.id}>
              <b>{index + 1}</b>
              <div>
                <span>{item.businessName}</span>
                <strong>{item.title}</strong>
                <small>
                  {item.category} · {item.action?.actionType || "No action contract"}
                </small>
              </div>
              <div>
                <strong>{item.priorityScore}</strong>
                <small>priority</small>
              </div>
              <div>
                <strong>{formatMoney(item.expectedValue)}</strong>
                <small>{item.evidenceCoveragePercent}% component coverage</small>
              </div>
              <span className={item.isNextBest ? "good" : "quiet"}>
                {item.isNextBest ? "Next Best Action" : item.status}
              </span>
              <button
                type="button"
                className="button ghost small"
                onClick={() => openBusiness(item.businessId)}
              >
                Open
              </button>
            </article>
          ))}
        </div>
      </section>

      <footer className="agency-boundary">
        <strong>Agency safety boundary</strong>
        <p>{state.boundary}</p>
        <small>
          Generated {new Date(state.generatedAt).toLocaleString()} · {formatNumber(state.summary.businessCount)} accessible business records
        </small>
      </footer>
    </div>
  );
}
