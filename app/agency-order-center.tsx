"use client";

import {solutions,solutionProviders} from '@/lib/solution-catalog';
import { useCallback, useEffect, useMemo, useState } from "react";

type MarketplaceOpportunity = {
  id: string;
  businessId: string;
  businessName: string;
  title: string;
  priorityScore: number;
  evidenceCoveragePercent: number;
  action: { id: string; actionType: string; status: string } | null;
};

type OrderState = {
  engineVersion: string;
  canManageWorkspaceOrders: boolean;
  summary: {
    activePortals: number;
    unlinkedRequests: number;
    needsReview: number;
    proposalReady: number;
    proposalDrafts: number;
  };
  portals: Array<{
    id: string;
    name: string;
    status: string;
    headline: string;
    introduction: string;
    catalogItemIds: string[];
    defaultCountry: string;
    validUntil: string;
  }>;
  catalog: Array<{
    id: string;
    name: string;
    description: string;
    status: string;
    currency: string;
    priceType: string;
    amount: number | null;
    billingCadence: string;
    eligibility: {
      orderable: boolean;
      countries: string[];
      categories: string[];
      goals: string[];
      websiteState: string;
      minimumBudget: number | null;
      budgetCadence: string;
    };
  }>;
  businesses: Array<{
    id: string;
    name: string;
    category: string;
    city: string;
    country: string;
    website: string;
  }>;
  orders: Array<{
    id: string;
    publicReference: string;
    status: string;
    linkedBusinessId: string | null;
    proposalId: string | null;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    businessName: string;
    category: string;
    city: string;
    country: string;
    website: string;
    goal: string;
    goalDetail: string;
    budgetAmount: number | null;
    budgetCurrency: string;
    budgetCadence: string;
    autonomyPreference: string;
    desiredStart: string;
    capacityNote: string;
    selectedServiceIds: string[];
    clientPlan?:{snapshotId:string;selection:{runtime:string;modules:string[];solutionIds?:string[];providerChoices?:Record<string,string>};estimate:{totals:Array<{currency:string;cadence:string;amount:number;from:boolean;quoted:number}>}}|null;
    intakeHash: string;
    submittedAt: string;
    candidates: Array<{
      id: string;
      name: string;
      city: string;
      country: string;
      website: string;
      score: number;
      reason: string;
    }>;
    qualification: {
      id: string;
      outcome: string;
      serviceResults: Array<{
        serviceId: string;
        serviceName: string;
        fit: string;
        blockers: string[];
        reviewReasons: string[];
      }>;
      recommendedServiceIds: string[];
      missingPrerequisites: string[];
      proposalReady: boolean;
      qualificationHash: string;
    } | null;
  }>;
  boundary: string;
};

function money(amount: number | null, currency: string) {
  if (amount === null) return "Reviewed quote";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function tone(value: string) {
  if (/qualified|proposal-draft|active|exact/i.test(value)) return "good";
  if (/not-fit|closed|revoked/i.test(value)) return "bad";
  if (/manual|partial|review|new/i.test(value)) return "warn";
  return "quiet";
}

export function AgencyOrderCenter({
  canApprove,
  opportunities,
  onChanged,
}: {
  canApprove: boolean;
  opportunities: MarketplaceOpportunity[];
  onChanged: () => Promise<void>;
}) {
  const [state, setState] = useState<OrderState | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [portalLinks, setPortalLinks] = useState<Record<string, string>>({});
  const [portalId, setPortalId] = useState("");
  const [portalName, setPortalName] = useState("Grow my business");
  const [portalHeadline, setPortalHeadline] = useState(
    "Tell us what growth would look like for your business",
  );
  const [portalIntroduction, setPortalIntroduction] = useState(
    "Share the essentials. We will review fit, evidence needs and the most useful next step before preparing any proposal.",
  );
  const [portalCountry, setPortalCountry] = useState("Lithuania");
  const [portalValidDays, setPortalValidDays] = useState("90");
  const [portalServiceIds, setPortalServiceIds] = useState<string[]>([]);
  const [orderOpportunityIds, setOrderOpportunityIds] = useState<
    Record<string, string[]>
  >({});
  const [orderServiceIds, setOrderServiceIds] = useState<
    Record<string, string[]>
  >({});

  const load = useCallback(async () => {
    const response = await fetch("/api/agency/orders", { cache: "no-store" });
    const payload = (await response.json()) as OrderState & { error?: string };
    if (!response.ok) {
      throw new Error(payload.error || "Agency order center could not load.");
    }
    setState(payload);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Agency order center could not load.",
        ),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const command = async (name: string, input: Record<string, unknown>) => {
    setBusy(`${name}:${String(input.orderRequestId || input.portalId || "")}`);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/agency/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: name, ...input }),
      });
      const payload = (await response.json()) as {
        result?: Record<string, unknown>;
        state?: OrderState;
        error?: string;
      };
      if (!response.ok || !payload.state) {
        throw new Error(payload.error || "Agency order operation failed.");
      }
      setState(payload.state);
      await onChanged();
      return payload.result || {};
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Agency order operation failed.",
      );
      return null;
    } finally {
      setBusy("");
    }
  };

  const catalogById = useMemo(
    () => new Map(state?.catalog.map((service) => [service.id, service])),
    [state?.catalog],
  );

  if (!state) {
    return (
      <section className="agency-order-center loading">
        <p className="eyebrow">Client Order & Qualification · v9.42</p>
        <h2>Loading durable order intake…</h2>
        {error && <p className="agency-inline-error">{error}</p>}
      </section>
    );
  }

  return (
    <section id="agency-order-center" className="agency-order-center">
      <header className="agency-order-center-heading">
        <div>
          <p className="eyebrow">
            Client Order & Qualification · v{state.engineVersion}
          </p>
          <h2>Order → qualify → match Digital Twin → compile proposal</h2>
          <p>
            Public intake stays unverified until an operator links it. Qualification
            uses explicit catalog rules and prices—never AI guesses.
          </p>
        </div>
        <span>{state.summary.unlinkedRequests} unlinked request(s)</span>
      </header>

      {(error || notice) && (
        <div className={error ? "agency-message error" : "agency-message"}>
          <span>{error ? "!" : "✓"}</span>
          <p>{error || notice}</p>
          <button type="button" onClick={() => { setError(""); setNotice(""); }}>×</button>
        </div>
      )}

      <div className="agency-order-summary">
        <article><span>Active portals</span><strong>{state.summary.activePortals}</strong></article>
        <article><span>Unlinked intake</span><strong>{state.summary.unlinkedRequests}</strong></article>
        <article><span>Needs review</span><strong>{state.summary.needsReview}</strong></article>
        <article><span>Proposal ready</span><strong>{state.summary.proposalReady}</strong></article>
        <article><span>Drafts compiled</span><strong>{state.summary.proposalDrafts}</strong></article>
      </div>

      {!state.canManageWorkspaceOrders && (
        <div className="agency-order-scope-note">
          Unlinked intake and workspace-wide portal settings are visible only to an
          unrestricted owner/admin. This view includes linked requests within your
          exact business scope.
        </div>
      )}

      {canApprove && state.canManageWorkspaceOrders && (
        <div className="agency-order-portal-builder">
          <section>
            <header>
              <p className="eyebrow">Branded order portal</p>
              <h3>Create one safe front door for growth requests</h3>
            </header>
            <div className="agency-form-grid">
              <label>
                <span>Portal name</span>
                <input value={portalName} onChange={(event) => setPortalName(event.target.value)} />
              </label>
              <label>
                <span>Default country</span>
                <input value={portalCountry} onChange={(event) => setPortalCountry(event.target.value)} />
              </label>
              <label className="full">
                <span>Headline</span>
                <input value={portalHeadline} onChange={(event) => setPortalHeadline(event.target.value)} />
              </label>
              <label className="full">
                <span>Introduction</span>
                <textarea value={portalIntroduction} onChange={(event) => setPortalIntroduction(event.target.value)} />
              </label>
              <label>
                <span>Link validity</span>
                <select value={portalValidDays} onChange={(event) => setPortalValidDays(event.target.value)}>
                  {[30, 60, 90, 180, 365].map((days) => <option key={days} value={days}>{days} days</option>)}
                </select>
              </label>
            </div>
            <fieldset className="agency-order-catalog-picker">
              <legend>Publicly orderable catalog services</legend>
              {state.catalog.filter((service) => service.status === "active" && service.eligibility.orderable).map((service) => (
                <label key={service.id}>
                  <input
                    type="checkbox"
                    checked={portalServiceIds.includes(service.id)}
                    onChange={(event) => setPortalServiceIds((current) => event.target.checked ? [...current, service.id] : current.filter((id) => id !== service.id))}
                  />
                  <span><strong>{service.name}</strong><small>{money(service.amount, service.currency)} · {service.billingCadence}</small></span>
                </label>
              ))}
            </fieldset>
            <button
              type="button"
              className="button primary"
              disabled={Boolean(busy) || !portalName.trim() || !portalServiceIds.length}
              onClick={async () => {
                const result = await command("save-portal", {
                  portalId,
                  name: portalName,
                  headline: portalHeadline,
                  introduction: portalIntroduction,
                  defaultCountry: portalCountry,
                  validDays: Number(portalValidDays),
                  catalogItemIds: portalServiceIds,
                });
                if (result) {
                  setPortalId("");
                  setNotice("Order portal saved as durable configuration. No public link was issued automatically.");
                }
              }}
            >
              {portalId ? "Update portal" : "Save portal"}
            </button>
          </section>
          <section className="agency-order-portal-list">
            <header><p className="eyebrow">Portal ledger</p><h3>Revocable hash-only links</h3></header>
            {state.portals.map((portal) => (
              <article key={portal.id}>
                <div><span className={tone(portal.status)}>{portal.status}</span><strong>{portal.name}</strong><small>{portal.catalogItemIds.length} service(s) · valid until {new Date(portal.validUntil).toLocaleDateString()}</small></div>
                {portalLinks[portal.id] && <div className="agency-share-link"><input readOnly value={portalLinks[portal.id]} /><button type="button" className="button ghost small" onClick={() => void navigator.clipboard.writeText(portalLinks[portal.id])}>Copy</button></div>}
                <footer>
                  {portal.status !== "revoked" && <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                    const result = await command("issue-portal", { portalId: portal.id });
                    const token = result?.token;
                    if (typeof token === "string") {
                      setPortalLinks((current) => ({ ...current, [portal.id]: `${window.location.origin}/grow/${token}` }));
                      setNotice(portal.status === "active" ? "Replacement portal link created; the previous token is revoked." : "Portal link created. Growth OS did not send it automatically.");
                    }
                  }}>{portal.status === "active" ? "Replace private link" : "Create private link"}</button>}
                  {portal.status !== "revoked" && <button type="button" className="button ghost small" onClick={() => {
                    setPortalId(portal.id);
                    setPortalName(portal.name);
                    setPortalHeadline(portal.headline);
                    setPortalIntroduction(portal.introduction);
                    setPortalCountry(portal.defaultCountry);
                    setPortalServiceIds(portal.catalogItemIds);
                  }}>Edit</button>}
                  {portal.status !== "revoked" && <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                    const result = await command("revoke-portal", { portalId: portal.id });
                    if (result) setNotice("Portal token revoked; existing order receipts were retained.");
                  }}>Revoke</button>}
                </footer>
              </article>
            ))}
            {!state.portals.length && <p>No order portal exists yet.</p>}
          </section>
        </div>
      )}

      <div className="agency-order-inbox">
        <header><div><p className="eyebrow">Order inbox</p><h3>Immutable intake and deterministic fit receipts</h3></div></header>
        {state.orders.map((order) => {
          const linkedBusiness = state.businesses.find((business) => business.id === order.linkedBusinessId);
          const availableOpportunities = opportunities.filter((opportunity) => opportunity.businessId === order.linkedBusinessId && opportunity.action);
          const selectedOpportunities = orderOpportunityIds[order.id] || [];
          const selectedServices = orderServiceIds[order.id] || order.qualification?.recommendedServiceIds || [];
          return (
            <article key={order.id} className="agency-order-card">
              <header>
                <div><span className={tone(order.status)}>{order.status}</span><strong>{order.businessName}</strong><small>{order.category} · {order.city}, {order.country}</small></div>
                <div><b>{order.publicReference}</b><small>{new Date(order.submittedAt).toLocaleString()}</small></div>
              </header>
              <div className="agency-order-card-grid">
                <section>
                  <h4>Request</h4>
                  <p><strong>{order.goal}</strong>{order.goalDetail ? ` · ${order.goalDetail}` : ""}</p>
                  <small>Budget: {order.budgetAmount === null ? "not reported" : `${money(order.budgetAmount, order.budgetCurrency)} ${order.budgetCadence}`}</small>
                  <small>Collaboration preference: {order.autonomyPreference}</small>
                  <small>Start: {order.desiredStart}</small>
                  {order.capacityNote && <small>Constraint: {order.capacityNote}</small>}
                  {order.clientPlan&&<details><summary>Selected client plan and estimate</summary><p>{order.clientPlan.selection.runtime} · {order.clientPlan.selection.modules.join(', ')}</p>{order.clientPlan.selection.solutionIds?.map(id=><p key={id}>{solutions.find(row=>row.id===id)?.title||id}{order.clientPlan?.selection.providerChoices?.[id]?' · '+(solutionProviders.find(row=>row.id===order.clientPlan?.selection.providerChoices?.[id])?.name||'Provider to review'):''}</p>)}{order.clientPlan.estimate.totals.map(total=><p key={total.currency+total.cadence}>{total.from?'From ':''}{money(total.amount,total.currency)} · {total.cadence}{total.quoted?' + reviewed quote':''}</p>)}<small>Snapshot: {order.clientPlan.snapshotId}</small></details>}
                </section>
                <section>
                  <h4>Contact</h4>
                  <p>{order.contactName}</p>
                  <a href={`mailto:${order.contactEmail}`}>{order.contactEmail}</a>
                  {order.contactPhone && <a href={`tel:${order.contactPhone}`}>{order.contactPhone}</a>}
                  {order.website && <a href={order.website} target="_blank" rel="noreferrer">Website ↗</a>}
                </section>
                <section>
                  <h4>Receipt</h4>
                  <small>Intake hash {order.intakeHash.slice(0, 16)}…</small>
                  {order.qualification ? <><span className={tone(order.qualification.outcome)}>{order.qualification.outcome}</span><small>Qualification hash {order.qualification.qualificationHash.slice(0, 16)}…</small><small>{order.qualification.proposalReady ? "Proposal inputs ready" : `Missing: ${order.qualification.missingPrerequisites.join(", ") || "operator review"}`}</small></> : <small>Not qualified yet</small>}
                </section>
              </div>

              {order.qualification && (
                <div className="agency-order-fit-lines">
                  {order.qualification.serviceResults.map((result) => (
                    <div key={result.serviceId}>
                      <strong>{result.serviceName}</strong>
                      <span className={tone(result.fit)}>{result.fit}</span>
                      <small>{[...result.blockers, ...result.reviewReasons].join(" · ") || "All explicit fit checks passed"}</small>
                    </div>
                  ))}
                </div>
              )}

              {!order.linkedBusinessId && state.canManageWorkspaceOrders && canApprove && (
                <div className="agency-order-match-panel">
                  <header><strong>Explicit Digital Twin match</strong><small>Intake never links itself.</small></header>
                  {order.candidates.map((candidate) => (
                    <button key={candidate.id} type="button" className="agency-order-candidate" disabled={Boolean(busy)} onClick={async () => {
                      const result = await command("link-business", { orderRequestId: order.id, businessId: candidate.id });
                      if (result) setNotice(`${order.publicReference} linked to ${candidate.name}; canonical evidence was not overwritten.`);
                    }}>
                      <span><strong>{candidate.name}</strong><small>{candidate.city} · {candidate.website || "no website"}</small></span>
                      <b>{candidate.score}% <small>{candidate.reason}</small></b>
                    </button>
                  ))}
                  <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                    const result = await command("create-prospect", { orderRequestId: order.id });
                    if (result) setNotice("A new canonical prospect was explicitly created and linked. Intake remains unverified context.");
                  }}>Create new canonical prospect</button>
                </div>
              )}

              {linkedBusiness && (
                <div className="agency-order-linked-business">
                  <strong>Linked Digital Twin</strong>
                  <span>{linkedBusiness.name} · {linkedBusiness.city}</span>
                  <small>{linkedBusiness.id}</small>
                </div>
              )}

              {order.qualification?.proposalReady && !order.proposalId && canApprove && (
                <div className="agency-order-proposal-handoff">
                  <header><strong>Evidence-backed proposal handoff</strong><small>Choose only current actions and qualification-recommended services.</small></header>
                  <div>
                    <fieldset>
                      <legend>Qualified services</legend>
                      {order.qualification.recommendedServiceIds.map((serviceId) => {
                        const service = catalogById.get(serviceId);
                        return service ? <label key={serviceId}><input type="checkbox" checked={selectedServices.includes(serviceId)} onChange={(event) => setOrderServiceIds((current) => ({ ...current, [order.id]: event.target.checked ? [...selectedServices, serviceId] : selectedServices.filter((id) => id !== serviceId) }))} /><span>{service.name}</span></label> : null;
                      })}
                    </fieldset>
                    <fieldset>
                      <legend>Current Growth Actions</legend>
                      {availableOpportunities.map((opportunity) => <label key={opportunity.id}><input type="checkbox" checked={selectedOpportunities.includes(opportunity.id)} onChange={(event) => setOrderOpportunityIds((current) => ({ ...current, [order.id]: event.target.checked ? [...selectedOpportunities, opportunity.id] : selectedOpportunities.filter((id) => id !== opportunity.id) }))} /><span>{opportunity.title} · priority {opportunity.priorityScore}</span></label>)}
                      {!availableOpportunities.length && <p>Compile current opportunities first.</p>}
                    </fieldset>
                  </div>
                  <button type="button" className="button primary small" disabled={Boolean(busy) || !selectedServices.length || !selectedOpportunities.length} onClick={async () => {
                    const result = await command("compile-proposal", { orderRequestId: order.id, catalogItemIds: selectedServices, opportunityIds: selectedOpportunities, validDays: 14 });
                    if (result) setNotice("Immutable evidence-backed proposal draft compiled. It was not shared, approved or executed.");
                  }}>Compile immutable proposal draft</button>
                </div>
              )}

              <footer>
                {canApprove && order.status !== "closed" && order.status !== "proposal-draft" && <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                  const result = await command("qualify-order", { orderRequestId: order.id });
                  if (result) setNotice("Qualification refreshed against the current Digital Twin and action state.");
                }}>Re-run qualification</button>}
                {canApprove && order.status !== "closed" && <button type="button" className="button ghost small" disabled={Boolean(busy)} onClick={async () => {
                  const result = await command("close-order", { orderRequestId: order.id });
                  if (result) setNotice("Order request closed; immutable receipts were retained.");
                }}>Close</button>}
                {order.proposalId && <span className="good">Proposal draft {order.proposalId}</span>}
              </footer>
            </article>
          );
        })}
        {!state.orders.length && <p className="agency-empty">No client order request has been received yet.</p>}
      </div>
      <footer className="agency-sales-boundary"><strong>Order safety boundary</strong><p>{state.boundary}</p></footer>
    </section>
  );
}
