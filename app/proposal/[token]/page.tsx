import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { getSharedAgencyProposal } from "@/lib/agency-sales-pipeline";
import { ProposalResponse } from "./proposal-response";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Growth proposal",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type ServiceLine = {
  catalogItemId: string;
  name: string;
  description: string;
  currency: string;
  priceType: "fixed" | "from" | "custom";
  amount: number | null;
  billingCadence: "one-time" | "monthly";
  deliverables: string[];
};

type OpportunityLine = {
  opportunityId: string;
  title: string;
  objective: string;
  reason: string;
  priorityScore: number;
  evidenceCoveragePercent: number;
  actionType: string;
  confidence: number;
  risk: number;
};

type EvidenceLine = {
  id: string;
  field: string;
  provenance: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
  confidence: number;
};

function money(amount: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

export default async function SharedAgencyProposal({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const shared = await getSharedAgencyProposal(token);
  if (!shared) notFound();
  const proposal = shared.proposal;
  const services = proposal.serviceLines as ServiceLine[];
  const opportunities = proposal.opportunityLines as OpportunityLine[];
  const evidence = proposal.evidenceSnapshot as EvidenceLine[];
  const expectedValue = proposal.expectedValue as Record<
    string,
    { low: number; high: number; knownRanges: number }
  >;

  return (
    <main
      className="proposal-portal"
      style={
        { "--brand-accent": shared.branding.accentColor } as CSSProperties
      }
    >
      <header className="proposal-portal-nav">
        <div>
          {shared.branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shared.branding.logoUrl}
              alt={`${shared.branding.brandName} logo`}
              referrerPolicy="no-referrer"
            />
          ) : (
            <span>GO</span>
          )}
          <strong>{shared.branding.brandName}</strong>
        </div>
        <small>{proposal.proposalNumber}</small>
      </header>

      <section className="proposal-cover">
        <p className="eyebrow">Evidence-backed growth proposal</p>
        <h1>{proposal.title}</h1>
        <p>
          Prepared for {proposal.clientName || shared.business.name} · valid
          until {new Date(proposal.validUntil).toLocaleDateString()}
        </p>
        <div>
          <span className={`proposal-status ${proposal.status}`}>
            {proposal.status}
          </span>
          <small>Snapshot {proposal.snapshotHash.slice(0, 16)}…</small>
        </div>
      </section>

      <section className="proposal-public-boundary">
        <strong>{proposal.evidenceBoundary}</strong>
        <p>{shared.boundary}</p>
      </section>

      <section className="proposal-section">
        <header>
          <p className="eyebrow">Why this scope</p>
          <h2>{opportunities.length} current evidence-backed opportunities</h2>
        </header>
        <div className="proposal-opportunity-grid">
          {opportunities.map((opportunity) => (
            <article key={opportunity.opportunityId}>
              <div>
                <strong>{opportunity.priorityScore}</strong>
                <small>priority</small>
              </div>
              <h3>{opportunity.title}</h3>
              <p>{opportunity.reason}</p>
              <footer>
                <span>{opportunity.actionType}</span>
                <span>{opportunity.confidence}% confidence</span>
                <span>{opportunity.evidenceCoveragePercent}% coverage</span>
              </footer>
            </article>
          ))}
        </div>
      </section>

      <section className="proposal-section">
        <header>
          <p className="eyebrow">Proposed services</p>
          <h2>Explicit agency scope and pricing</h2>
        </header>
        <div className="proposal-service-list">
          {services.map((service) => (
            <article key={service.catalogItemId}>
              <div>
                <h3>{service.name}</h3>
                <p>{service.description}</p>
                {service.deliverables.length > 0 && (
                  <ul>
                    {service.deliverables.map((deliverable) => (
                      <li key={deliverable}>{deliverable}</li>
                    ))}
                  </ul>
                )}
              </div>
              <strong>
                {service.priceType === "custom" || service.amount === null
                  ? "Custom quote"
                  : `${service.priceType === "from" ? "From " : ""}${money(
                      service.amount,
                      service.currency,
                    )}`}
                <small>
                  {service.billingCadence === "monthly"
                    ? "per month"
                    : "one time"}
                </small>
              </strong>
            </article>
          ))}
        </div>
        <p className="proposal-tax-note">
          Tax treatment, discounts, invoices and payment status are not inferred
          by this proposal.
        </p>
      </section>

      <section className="proposal-section proposal-value-section">
        <header>
          <p className="eyebrow">Expected-value scenarios</p>
          <h2>Commercial opportunity remains separate from agency price.</h2>
        </header>
        <div>
          {Object.entries(expectedValue).map(([currency, value]) => (
            <article key={currency}>
              <span>{currency}</span>
              <strong>
                {money(value.low, currency)}–{money(value.high, currency)}
              </strong>
              <small>
                Combined selected-action scenario · {value.knownRanges} modeled
                range(s), not a guarantee
              </small>
            </article>
          ))}
          {!Object.keys(expectedValue).length && (
            <p>No economics-backed expected-value range was claimed.</p>
          )}
        </div>
      </section>

      <section className="proposal-section proposal-evidence-section">
        <header>
          <p className="eyebrow">Evidence receipt</p>
          <h2>{evidence.length} locked supporting claims</h2>
        </header>
        <div>
          {evidence.map((claim) => (
            <article key={claim.id}>
              <div>
                <strong>{claim.field}</strong>
                <span>
                  {claim.provider} · {claim.provenance} · {claim.confidence}%
                </span>
              </div>
              <small>{new Date(claim.observedAt).toLocaleString()}</small>
              {claim.sourceUrl ? (
                <a href={claim.sourceUrl} target="_blank" rel="noreferrer">
                  Source ↗
                </a>
              ) : (
                <span>No public source URL</span>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="proposal-terms">
        <p className="eyebrow">Terms and next boundary</p>
        <p>{proposal.terms}</p>
      </section>

      <ProposalResponse token={token} status={proposal.status} />
    </main>
  );
}
