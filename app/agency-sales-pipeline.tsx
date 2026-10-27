"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {opportunitiesForProposal,type MarketplaceOpportunity} from "@/lib/proposal-opportunities";

type LifecycleMode = "unclassified" | "prospect" | "managed-client";

type SalesState = {
  engineVersion: string;
  summary: {
    unclassified: number;
    prospects: number;
    managedClients: number;
    draftProposals: number;
    sentProposals: number;
    acceptedProposals: number;
  };
  lifecycles: Array<{
    business: { id: string; name: string; category: string; city: string };
    mode: LifecycleMode;
    stage: string;
    evidenceBoundary: string;
    contactName: string;
    contactEmail: string;
    convertedAt: string | null;
  }>;
  catalog: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    status: string;
    currency: string;
    priceType: "fixed" | "from" | "custom";
    amount: number | null;
    billingCadence: "one-time" | "monthly";
    deliverables: string[];
    eligibility: {
      orderable: boolean;
      countries: string[];
      categories: string[];
      goals: string[];
      websiteState: "any" | "present" | "missing";
      minimumBudget: number | null;
      budgetCadence: "any" | "one-time" | "monthly";
    };
  }>;
  proposals: Array<{
    id: string;
    businessId: string;
    businessName: string;
    proposalNumber: string;
    status: string;
    effectiveStatus: string;
    audienceMode: string;
    evidenceBoundary: string;
    title: string;
    clientName: string;
    clientEmail: string;
    currency: string;
    serviceLines: Array<{
      catalogItemId: string;
      name: string;
      priceType: string;
      amount: number | null;
      currency: string;
      billingCadence: string;
    }>;
    opportunityLines: Array<{ opportunityId: string; title: string }>;
    pricing: Record<string, unknown>;
    expectedValue: Record<string, unknown>;
    snapshotHash: string;
    validUntil: string;
    createdAt: string;
    response: {
      decision: string;
      reviewerName: string;
      reviewerEmail: string;
      note: string;
      createdAt: string;
    } | null;
  }>;
  boundary: string;
};


function money(amount: number | null, currency: string) {
  if (amount === null) return "Custom";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function tone(status: string) {
  if (/accepted|managed|active/i.test(status)) return "good";
  if (/declined|withdrawn|expired|lost/i.test(status)) return "bad";
  if (/sent|draft|prospect|proposal/i.test(status)) return "warn";
  return "quiet";
}

export function AgencySalesPipeline({
  canOperate,
  canApprove,
  opportunities,
  onChanged,
  initialBusinessId = "",
}: {
  canOperate: boolean;
  canApprove: boolean;
  opportunities: MarketplaceOpportunity[];
  onChanged: () => Promise<void>;
  initialBusinessId?: string;
}) {
  const [state, setState] = useState<SalesState | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [shareLinks, setShareLinks] = useState<Record<string, string>>({});

  const [serviceName, setServiceName] = useState("");
  const [serviceDescription, setServiceDescription] = useState("");
  const [servicePriceType, setServicePriceType] = useState<
    "fixed" | "from" | "custom"
  >("fixed");
  const [serviceAmount, setServiceAmount] = useState("");
  const [serviceCurrency, setServiceCurrency] = useState("EUR");
  const [serviceCadence, setServiceCadence] = useState<"one-time" | "monthly">(
    "one-time",
  );
  const [serviceDeliverables, setServiceDeliverables] = useState("");
  const [serviceOrderable, setServiceOrderable] = useState(false);
  const [serviceWebsiteState, setServiceWebsiteState] = useState<
    "any" | "present" | "missing"
  >("any");
  const [serviceMinimumBudget, setServiceMinimumBudget] = useState("");
  const [serviceCountries, setServiceCountries] = useState("");
  const [serviceCategories, setServiceCategories] = useState("");
  const [serviceGoals, setServiceGoals] = useState("");

  const [proposalBusinessId, setProposalBusinessId] = useState(initialBusinessId);
  const [proposalServiceIds, setProposalServiceIds] = useState<string[]>([]);
  const [proposalOpportunityIds, setProposalOpportunityIds] = useState<string[]>(
    [],
  );
  const [proposalTitle, setProposalTitle] = useState("");
  const [proposalClientName, setProposalClientName] = useState("");
  const [proposalClientEmail, setProposalClientEmail] = useState("");
  const [proposalValidDays, setProposalValidDays] = useState("14");

  const [managedBusinessId, setManagedBusinessId] = useState("");
  const [managedNote, setManagedNote] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/agency/sales", { cache: "no-store" });
    const payload = (await response.json()) as SalesState & { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Agency sales pipeline could not load.");
    }
    setState(payload);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Agency sales pipeline could not load.",
        ),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const command = async (name: string, input: Record<string, unknown>) => {
    setBusy(name);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/agency/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: name, ...input }),
      });
      const payload = (await response.json()) as {
        result?: Record<string, unknown>;
        state?: SalesState;
        error?: string;
      };
      if (!response.ok || !payload.state) {
        throw new Error(payload.error || "Agency sales operation failed.");
      }
      setState(payload.state);
      await onChanged();
      return payload.result || {};
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Agency sales operation failed.",
      );
      return null;
    } finally {
      setBusy("");
    }
  };

  const selectedLifecycle = state?.lifecycles.find(
    (item) => item.business.id === proposalBusinessId,
  );
  const availableOpportunities = useMemo(
    () => opportunitiesForProposal(opportunities, proposalBusinessId),
    [opportunities, proposalBusinessId],
  );

  if (!state) {
    return (
      <section className="agency-sales-loading">
        <p className="eyebrow">Agency Sales Pipeline · v9.41</p>
        <h2>Loading canonical prospect and proposal state…</h2>
        {error && <p className="agency-inline-error">{error}</p>}
      </section>
    );
  }

  return (
    <section className="agency-sales-pipeline">
      <header className="agency-sales-heading">
        <div>
          <p className="eyebrow">Agency Sales Pipeline · v{state.engineVersion}</p>
          <h2>Prospect → evidence-backed proposal → managed client</h2>
          <p>
            Conversion keeps the same Digital Twin. Proposal acceptance remains
            commercial intent—not payment, connector access, approval, or execution.
          </p>
        </div>
        <span>{state.summary.prospects} active prospect(s)</span>
      </header>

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

      <div className="agency-sales-summary">
        <article><span>Unclassified</span><strong>{state.summary.unclassified}</strong></article>
        <article><span>Prospects</span><strong>{state.summary.prospects}</strong></article>
        <article><span>Managed clients</span><strong>{state.summary.managedClients}</strong></article>
        <article><span>Draft proposals</span><strong>{state.summary.draftProposals}</strong></article>
        <article><span>Sent proposals</span><strong>{state.summary.sentProposals}</strong></article>
        <article><span>Accepted</span><strong>{state.summary.acceptedProposals}</strong></article>
      </div>

      <div className="agency-lifecycle-board">
        <header>
          <div>
            <h3>One identity, explicit lifecycle</h3>
            <p>No rescan or copied business record is created during conversion.</p>
          </div>
        </header>
        <div>
          {state.lifecycles.map((item) => (
            <article key={item.business.id}>
              <div>
                <strong>{item.business.name}</strong>
                <small>{item.business.category} · {item.business.city}</small>
              </div>
              <span className={tone(item.mode)}>{item.mode}</span>
              <span className={tone(item.stage)}>{item.stage}</span>
              <small>{item.evidenceBoundary}</small>
              {item.mode === "unclassified" && canOperate ? (
                <button
                  type="button"
                  className="button ghost small"
                  disabled={Boolean(busy)}
                  onClick={async () => {
                    const result = await command("mark-prospect", {
                      businessId: item.business.id,
                      stage: "new",
                    });
                    if (result) setNotice(`${item.business.name} is now a public-evidence prospect.`);
                  }}
                >
                  Mark prospect
                </button>
              ) : (
                <span />
              )}
            </article>
          ))}
        </div>
      </div>

      {canApprove && (
        <div className="agency-sales-builders">
          <section className="agency-catalog-builder">
            <header>
              <p className="eyebrow">Service catalog</p>
              <h3>Store real agency scope and pricing</h3>
            </header>
            <div className="agency-form-grid">
              <label>
                <span>Service name</span>
                <input value={serviceName} onChange={(event) => setServiceName(event.target.value)} />
              </label>
              <label>
                <span>Price type</span>
                <select value={servicePriceType} onChange={(event) => setServicePriceType(event.target.value as typeof servicePriceType)}>
                  <option value="fixed">Fixed</option>
                  <option value="from">From</option>
                  <option value="custom">Custom quote</option>
                </select>
              </label>
              <label>
                <span>Amount</span>
                <input type="number" min="0" step="0.01" disabled={servicePriceType === "custom"} value={serviceAmount} onChange={(event) => setServiceAmount(event.target.value)} />
              </label>
              <label>
                <span>Currency</span>
                <input maxLength={3} value={serviceCurrency} onChange={(event) => setServiceCurrency(event.target.value.toUpperCase())} />
              </label>
              <label>
                <span>Cadence</span>
                <select value={serviceCadence} onChange={(event) => setServiceCadence(event.target.value as typeof serviceCadence)}>
                  <option value="one-time">One time</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <label>
                <span>Website fit</span>
                <select value={serviceWebsiteState} onChange={(event) => setServiceWebsiteState(event.target.value as typeof serviceWebsiteState)}>
                  <option value="any">Any website state</option>
                  <option value="present">Existing website required</option>
                  <option value="missing">Only without a website</option>
                </select>
              </label>
              <label>
                <span>Minimum reported budget</span>
                <input type="number" min="0" step="0.01" value={serviceMinimumBudget} onChange={(event) => setServiceMinimumBudget(event.target.value)} placeholder="Optional" />
              </label>
              <label className="agency-catalog-orderable">
                <span>Public intake</span>
                <span><input type="checkbox" checked={serviceOrderable} onChange={(event) => setServiceOrderable(event.target.checked)} /> Available in client order portals</span>
              </label>
              <label className="full">
                <span>Description</span>
                <textarea value={serviceDescription} onChange={(event) => setServiceDescription(event.target.value)} />
              </label>
              <label className="full">
                <span>Deliverables · one per line</span>
                <textarea value={serviceDeliverables} onChange={(event) => setServiceDeliverables(event.target.value)} />
              </label>
              <label>
                <span>Eligible countries · comma separated</span>
                <input value={serviceCountries} onChange={(event) => setServiceCountries(event.target.value)} placeholder="Blank means any" />
              </label>
              <label>
                <span>Eligible categories · comma separated</span>
                <input value={serviceCategories} onChange={(event) => setServiceCategories(event.target.value)} placeholder="Blank means operator review" />
              </label>
              <label className="full">
                <span>Goal codes · comma separated</span>
                <input value={serviceGoals} onChange={(event) => setServiceGoals(event.target.value)} placeholder="more-bookings, launch-new-website…" />
              </label>
            </div>
            <button
              type="button"
              className="button primary"
              disabled={Boolean(busy) || !serviceName.trim()}
              onClick={async () => {
                const result = await command("save-service", {
                  name: serviceName,
                  description: serviceDescription,
                  priceType: servicePriceType,
                  amount: servicePriceType === "custom" ? null : serviceAmount,
                  currency: serviceCurrency,
                  billingCadence: serviceCadence,
                  deliverables: serviceDeliverables.split(/\r?\n/),
                  eligibility: {
                    orderable: serviceOrderable,
                    websiteState: serviceWebsiteState,
                    minimumBudget: serviceMinimumBudget,
                    budgetCadence: serviceCadence,
                    countries: serviceCountries.split(","),
                    categories: serviceCategories.split(","),
                    goals: serviceGoals.split(","),
                  },
                });
                if (result) {
                  setServiceName("");
                  setServiceDescription("");
                  setServiceAmount("");
                  setServiceDeliverables("");
                  setServiceMinimumBudget("");
                  setServiceCountries("");
                  setServiceCategories("");
                  setServiceGoals("");
                  setServiceOrderable(false);
                  setNotice("Service catalog item saved. No proposal was created automatically.");
                }
              }}
            >
              Save catalog service
            </button>
            <div className="agency-catalog-list">
              {state.catalog.map((service) => (
                <article key={service.id}>
                  <div><strong>{service.name}</strong><small>{service.description || service.code}</small><small>{service.eligibility.orderable ? "Publicly orderable" : "Internal only"} · website {service.eligibility.websiteState}</small></div>
                  <span>{service.priceType === "from" ? "From " : ""}{money(service.amount, service.currency)}{service.billingCadence === "monthly" ? "/mo" : ""}</span>
                </article>
              ))}
              {!state.catalog.length && <p>No service catalog items yet.</p>}
            </div>
          </section>

          <section className="agency-proposal-builder">
            <header>
              <p className="eyebrow">Proposal compiler</p>
              <h3>Bind current actions to explicit commercial scope</h3>
            </header>
            <div className="agency-form-grid">
              <label className="full">
                <span>Business</span>
                <select
                  value={proposalBusinessId}
                  onChange={(event) => {
                    setProposalBusinessId(event.target.value);
                    setProposalOpportunityIds([]);
                  }}
                >
                  <option value="">Choose classified business</option>
                  {proposalBusinessId && selectedLifecycle?.mode === "unclassified" && <option value={proposalBusinessId}>Classify {selectedLifecycle.business.name} first</option>}
                  {state.lifecycles.filter((item) => item.mode !== "unclassified").map((item) => (
                    <option key={item.business.id} value={item.business.id}>{item.business.name} · {item.mode}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>Proposal title</span>
                <input value={proposalTitle} onChange={(event) => setProposalTitle(event.target.value)} placeholder="Optional" />
              </label>
              <label>
                <span>Valid days</span>
                <select value={proposalValidDays} onChange={(event) => setProposalValidDays(event.target.value)}>
                  {[7, 14, 30, 60, 90].map((days) => <option key={days} value={days}>{days} days</option>)}
                </select>
              </label>
              <label>
                <span>Contact name</span>
                <input value={proposalClientName} onChange={(event) => setProposalClientName(event.target.value)} />
              </label>
              <label>
                <span>Contact email</span>
                <input type="email" value={proposalClientEmail} onChange={(event) => setProposalClientEmail(event.target.value)} />
              </label>
            </div>
            <div className="agency-proposal-selection">
              <fieldset>
                <legend>Catalog services</legend>
                {state.catalog.filter((item) => item.status === "active").map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={proposalServiceIds.includes(item.id)}
                      onChange={(event) => setProposalServiceIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}
                    />
                    <span><strong>{item.name}</strong><small>{money(item.amount, item.currency)} · {item.billingCadence}</small></span>
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>Latest compiler opportunities</legend>
                {availableOpportunities.map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={proposalOpportunityIds.includes(item.id)}
                      onChange={(event) => setProposalOpportunityIds((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))}
                    />
                    <span><strong>{item.title}</strong><small>Priority {item.priorityScore} · {item.evidenceCoveragePercent}% coverage</small></span>
                  </label>
                ))}
                {proposalBusinessId && !availableOpportunities.length && <p>Compile current opportunities first.</p>}
              </fieldset>
            </div>
            {selectedLifecycle?.mode === "prospect" && (
              <p className="agency-prospect-boundary">Prospect proposal: only public direct observations, external datasets, and calculations fully derived from them may enter the snapshot.</p>
            )}
            <button
              type="button"
              className="button primary"
              disabled={Boolean(busy) || !selectedLifecycle || selectedLifecycle.mode === "unclassified" || !proposalServiceIds.length || !proposalOpportunityIds.length}
              onClick={async () => {
                const result = await command("create-proposal", {
                  businessId: proposalBusinessId,
                  catalogItemIds: proposalServiceIds,
                  opportunityIds: proposalOpportunityIds,
                  title: proposalTitle,
                  clientName: proposalClientName,
                  clientEmail: proposalClientEmail,
                  validDays: Number(proposalValidDays),
                  idempotencyKey: `proposal:${proposalBusinessId}:${crypto.randomUUID()}`,
                });
                if (result) {
                  setProposalServiceIds([]);
                  setProposalOpportunityIds([]);
                  setProposalTitle("");
                  setNotice("Immutable proposal draft created. It has not been shared or approved.");
                }
              }}
            >
              Compile immutable draft
            </button>
          </section>
        </div>
      )}

      <div className="agency-proposal-ledger">
        <header>
          <div><p className="eyebrow">Proposal ledger</p><h3>Hash-bound commercial receipts</h3></div>
        </header>
        <div>
          {state.proposals.map((proposal) => (
            <article key={proposal.id}>
              <header>
                <div><span className={tone(proposal.effectiveStatus)}>{proposal.effectiveStatus}</span><strong>{proposal.title}</strong><small>{proposal.businessName} · {proposal.proposalNumber}</small></div>
                <small>{proposal.snapshotHash.slice(0, 14)}…</small>
              </header>
              <p>{proposal.opportunityLines.length} opportunity line(s) · {proposal.serviceLines.length} service line(s) · valid until {new Date(proposal.validUntil).toLocaleDateString()}</p>
              {proposal.response && <blockquote><strong>{proposal.response.reviewerName}</strong><span>{proposal.response.decision}</span><p>{proposal.response.note || "No response note."}</p></blockquote>}
              {shareLinks[proposal.id] && (
                <div className="agency-share-link"><input readOnly value={shareLinks[proposal.id]} /><button type="button" className="button ghost small" onClick={() => void navigator.clipboard.writeText(shareLinks[proposal.id])}>Copy</button></div>
              )}
              <footer>
                {canApprove && ["draft", "sent"].includes(proposal.status) && (
                  <button
                    type="button"
                    className="button ghost small"
                    disabled={Boolean(busy)}
                    onClick={async () => {
                      const result = await command("issue-proposal", { proposalId: proposal.id });
                      const token = result?.token;
                      if (typeof token === "string") {
                        const link = `${window.location.origin}/proposal/${token}`;
                        setShareLinks((current) => ({ ...current, [proposal.id]: link }));
                        setNotice(proposal.status === "sent" ? "Replacement link created; the previous token is revoked." : "Review link created. Growth OS did not send an email.");
                      }
                    }}
                  >
                    {proposal.status === "sent" ? "Replace review link" : "Create review link"}
                  </button>
                )}
                {canApprove && ["draft", "sent"].includes(proposal.status) && (
                  <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                    const result = await command("withdraw-proposal", { proposalId: proposal.id });
                    if (result) setNotice("Proposal withdrawn and its review token revoked.");
                  }}>Withdraw</button>
                )}
                {canApprove && proposal.status === "accepted" && state.lifecycles.find((item) => item.business.id === proposal.businessId)?.mode !== "managed-client" && (
                  <button type="button" className="button primary small" disabled={Boolean(busy)} onClick={async () => {
                    const result = await command("convert-client", { businessId: proposal.businessId, proposalId: proposal.id });
                    if (result) setNotice("Prospect converted in place. No execution permission changed.");
                  }}>Convert to managed client</button>
                )}
              </footer>
            </article>
          ))}
          {!state.proposals.length && <p className="agency-empty">No canonical proposal has been created yet.</p>}
        </div>
      </div>

      {canApprove && state.lifecycles.some((item) => item.mode !== "managed-client") && (
        <div className="agency-existing-client">
          <div><p className="eyebrow">Existing client intake</p><h3>Classify a client without inventing a proposal</h3><p>Use only when a separate real onboarding agreement already exists.</p></div>
          <select value={managedBusinessId} onChange={(event) => setManagedBusinessId(event.target.value)}>
            <option value="">Choose business</option>
            {state.lifecycles.filter((item) => item.mode !== "managed-client").map((item) => <option key={item.business.id} value={item.business.id}>{item.business.name}</option>)}
          </select>
          <input value={managedNote} onChange={(event) => setManagedNote(event.target.value)} placeholder="Explicit onboarding confirmation" />
          <button type="button" className="button primary" disabled={Boolean(busy) || !managedBusinessId || managedNote.trim().length < 12} onClick={async () => {
            const result = await command("convert-client", { businessId: managedBusinessId, confirmationNote: managedNote });
            if (result) {
              setManagedBusinessId("");
              setManagedNote("");
              setNotice("Existing client classified in place; its canonical identity was retained.");
            }
          }}>Confirm managed client</button>
        </div>
      )}

      <footer className="agency-sales-boundary"><strong>Sales safety boundary</strong><p>{state.boundary}</p></footer>
    </section>
  );
}
