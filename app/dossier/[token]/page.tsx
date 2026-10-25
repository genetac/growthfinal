import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { getSharedDossier } from "@/lib/product-data";
import { buildDossierPresentation } from "@/lib/dossier-presentation";
import type {
  Finding,
  GrowthTask,
  Metric,
  Scan,
  Strategy,
  WebsiteRevision,
  SeoGeoMasterPlan,
  SeoGeoMasterReview,
  MobileAnalysisArtifactSummary,
} from "@/lib/types";
import { ClientDossierReview } from "./client-dossier-review";
import { PrintDossierButton } from "./print-dossier-button";

export const dynamic = "force-dynamic";

export default async function SharedDossier({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const dossier = await getSharedDossier(token);
  if (!dossier) notFound();
  const {
    business,
    scan,
    strategy,
    website,
    managedSite,
    activeManagedRelease,
  } = dossier;
  const masterPlan = dossier.seoGeoMasterPlan as SeoGeoMasterPlan | null;
  const masterReview = dossier.seoGeoMasterReview as SeoGeoMasterReview | null;
  const analysisSummary = dossier.analysisArtifacts as MobileAnalysisArtifactSummary;
  const presentation = buildDossierPresentation(business, {
    scans: scan ? [scan as Scan] : [],
    findings: dossier.findings as Finding[],
    tasks: dossier.tasks as GrowthTask[],
    strategies: strategy ? [strategy as Strategy] : [],
    websites: website ? [website as WebsiteRevision] : [],
    metrics: dossier.metrics as Metric[],
    canonicalProjection: dossier.canonicalProjection,
  });
  return (
    <main
      className="portal"
      style={
        { "--brand-accent": dossier.branding.accentColor } as CSSProperties
      }
    >
      <header className="portal-nav">
        <div className="portal-brand">
          {dossier.branding.logoUrl ? (
            // The HTTPS logo is tenant-controlled and cannot use a fixed
            // Next Image host allowlist without breaking white-label delivery.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={dossier.branding.logoUrl}
              alt={`${dossier.branding.brandName} logo`}
            />
          ) : (
            <span>GO</span>
          )}
          <div>
            <strong>{dossier.branding.brandName}</strong>
            <small>Client growth dossier</small>
          </div>
        </div>
        <div className="portal-nav-actions">
          <PrintDossierButton />
          <a className="button primary" href={`/api/dossier/${token}/pdf`}>
            Download PDF
          </a>
        </div>
      </header>

      <section className="portal-cover">
        <p className="eyebrow">Local growth dossier</p>
        <h1>{business.name}</h1>
        <p>
          {business.category} · {business.city}, {business.country}
        </p>
        <div>
          <span>Primary decision</span>
          <strong>{presentation.identity.primaryGoal}</strong>
        </div>
      </section>

      <section className="portal-section" style={{ marginTop: "18px" }}>
        <header>
          <p className="eyebrow">Engine source of truth</p>
          <h2>{presentation.canonical.state === "canonical" ? "Canonical evidence + Strategy Compiler" : "Historical compatibility projection"}</h2>
        </header>
        <div className="portal-preflight-grid">
          <article><span>Evidence hash</span><strong>{presentation.canonical.evidenceHash ? presentation.canonical.evidenceHash.slice(0, 12) : "Unavailable"}</strong></article>
          <article><span>Resolved facts</span><strong>{presentation.canonical.resolvedFactCount}</strong></article>
          <article><span>Conflicts visible</span><strong>{presentation.canonical.conflictedFactCount}</strong></article>
          <article><span>Canonical claims</span><strong>{presentation.canonical.selectedClaimCount}</strong></article>
        </div>
        <div className="portal-unavailable" style={{ marginTop: "12px" }}>
          {presentation.canonical.boundary}
        </div>
      </section>

      {masterPlan ? <section className="portal-section" style={{ marginTop: "18px" }}>
        <header><p className="eyebrow">Versioned SEO / GEO plan</p><h2>Architecture, content and priorities bound to current evidence</h2></header>
        <div className="portal-preflight-grid">
          <article><span>Plan</span><strong>{masterPlan.planVersion}</strong></article>
          <article><span>Current analyses</span><strong>{analysisSummary.current}</strong></article>
          <article><span>Stale analyses</span><strong>{analysisSummary.stale}</strong></article>
          <article><span>Planned sequence</span><strong>{masterPlan.nextSequence.length}</strong></article>
        </div>
        {analysisSummary.stale ? <div className="portal-unavailable" style={{ marginTop: "12px" }}>New evidence or strategy state has made {analysisSummary.stale} analysis type{analysisSummary.stale === 1 ? "" : "s"} stale: {analysisSummary.staleTypes.join(", ")}. Refresh those analyses before presenting their conclusions as current.</div> : null}
        {masterReview ? <div className="portal-unavailable" style={{ marginTop: "12px" }}><strong>Current DeepSeek/AI review:</strong> {masterReview.executiveDiagnosis}</div> : null}
        <div className="portal-grid" style={{ marginTop: "14px" }}>
          <article><h3>Next sequence</h3>{masterPlan.nextSequence.slice(0,8).map((row)=><p key={`${row.order}:${row.title}`}><strong>{row.order}. {row.priority} · {row.authority === "canonical-growth-action" ? "Canonical action" : "Proposal"}</strong><br/>{row.title}</p>)}</article>
          <article><h3>Website architecture</h3>{masterPlan.websiteArchitecture.slice(0,8).map((row)=><p key={row.id}><strong>{row.priority} · {row.title}</strong><br/>{row.pageRole} · {row.targetIntent}</p>)}</article>
          <article><h3>Articles / content</h3>{masterPlan.articlePlan.slice(0,8).map((row)=><p key={row.id}><strong>{row.priority} · {row.title}</strong><br/>{row.targetIntent}</p>)}</article>
          <article><h3>Technical + local</h3>{[...masterPlan.technicalPlan.slice(0,4), ...masterPlan.localGeoPlan.slice(0,4)].map((row)=><p key={row.id}><strong>{row.priority} · {row.change}</strong><br/>{row.why}</p>)}</article>
        </div>
        <div className="portal-unavailable" style={{ marginTop: "12px" }}>{masterPlan.boundary}</div>
      </section> : null}

      <section className="portal-scores">
        {presentation.scores.map((score) => (
          <article key={score.key}>
            <strong>
              {score.evidenceState === "not-measured" ? "—" : score.value}
            </strong>
            <div>
              <h2>{score.label}</h2>
              <span className={`truth ${score.evidenceState}`}>
                {score.evidenceState}
              </span>
            </div>
          </article>
        ))}
      </section>

      <section className="portal-summary">
        <p className="eyebrow">Executive summary</p>
        <h2>What the current evidence supports.</h2>
        <p>
          {presentation.executiveSummary}
        </p>
        <div className="portal-source">
          <span>Evidence source</span>
          <strong>{presentation.canonical.state === "canonical" ? "Canonical evidence ledger" : (scan?.source || "Not measured")}</strong>
        </div>
      </section>

      <section className="portal-owner-brief">
        <header>
          <div>
            <p className="eyebrow">Owner brief</p>
            <h2>What matters now—in plain language.</h2>
          </div>
          <span>
            {presentation.canonical.state === "canonical"
              ? `${presentation.canonical.resolvedFactCount} resolved facts · ${presentation.canonical.averageConfidence}% avg confidence`
              : `${presentation.metadata.coveragePercent}% evidence coverage · ${presentation.metadata.confidence} confidence`}
          </span>
        </header>
        <div>
          {presentation.findings.slice(0, 3).map((finding, index) => (
            <article key={finding.id}>
              <span>0{index + 1}</span>
              <div>
                <h3>{finding.title}</h3>
                <p>{finding.detail}</p>
              </div>
            </article>
          ))}
          {!presentation.findings.length && (
            <div className="portal-unavailable">
              A complete scan is needed before Growth OS can name the first
              evidence-backed priority.
            </div>
          )}
        </div>
        <footer>
          <strong>First next action</strong>
          <span>
            {presentation.commands[0]?.title ||
              "Capture the first evidence baseline."}
          </span>
        </footer>
      </section>

      <section className="portal-section portal-preflight">
        <header>
          <p className="eyebrow">Inspection before instructions</p>
          <h2>{presentation.pages.length}/5 public pages checked</h2>
        </header>
        <div className="portal-preflight-grid">
          <article><span>Platform</span><strong>{presentation.preflight.cms}</strong></article>
          <article><span>HTTPS</span><strong>{presentation.preflight.https ? "Observed" : "Not observed"}</strong></article>
          <article><span>robots.txt</span><strong>{presentation.preflight.robotsStatus}</strong></article>
          <article><span>Sitemap</span><strong>{presentation.preflight.sitemapStatus}</strong></article>
        </div>
        {presentation.contacts.filter((contact) => contact.scope === "general-business").length > 0 && (
          <div className="portal-contact-list">
            {presentation.contacts
              .filter((contact) => contact.scope === "general-business")
              .map((contact) => (
                <article key={`${contact.kind}-${contact.value}`}>
                  <span>Observed public business {contact.kind}</span>
                  <strong>{contact.value}</strong>
                  <a href={contact.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a>
                </article>
              ))}
          </div>
        )}
        {presentation.missingEvidence.length > 0 && (
          <div className="portal-unavailable">
            Still unavailable: {presentation.missingEvidence.join(", ")}. These
            are not scored as zero and are not presented as measured.
          </div>
        )}
      </section>

      <section className="portal-section">
        <header>
          <p className="eyebrow">Diagnosis</p>
          <h2>{presentation.canonical.state === "canonical" ? "Canonical growth opportunities" : "Priority findings"}</h2>
        </header>
        <div className="portal-finding-grid">
          {presentation.findings.slice(0, 6).map((finding, index) => (
            <article key={finding.id}>
              <span>0{index + 1}</span>
              <p>{finding.pillar}</p>
              <h3>{finding.title}</h3>
              <small>{finding.detail}</small>
              <i>{finding.evidenceState}</i>
            </article>
          ))}
        </div>
      </section>

      <section className="portal-section">
        <header>
          <p className="eyebrow">Market context</p>
          <h2>Competitor evidence</h2>
        </header>
        {presentation.competitors.length ? (
          <div className="portal-competitors">
            {presentation.competitors.map((competitor) => (
              <article key={`${competitor.name}-${competitor.position}`}>
                <span>{competitor.position}</span>
                <div>
                  <h3>{competitor.name}</h3>
                  <p>{competitor.url || "No website URL captured"}</p>
                </div>
                <i>{competitor.evidenceState}</i>
              </article>
            ))}
          </div>
        ) : (
          <div className="portal-unavailable">
            Competitor rankings are not measured until a live SERP provider run
            succeeds.
          </div>
        )}
      </section>

      {presentation.providerEvidence && (
        <section className="portal-section portal-provider-evidence">
          <header>
            <p className="eyebrow">Locked provider evidence</p>
            <h2>What external APIs actually measured.</h2>
          </header>
          <div className="provider-blueprint-run-summary">
            <article><span>Measured</span><strong>{presentation.providerEvidence.measuredDatasetIds.length}</strong></article>
            <article><span>Missing</span><strong>{presentation.providerEvidence.missingDatasetIds.length}</strong></article>
            <article><span>Requests</span><strong>{presentation.providerEvidence.requestCount}</strong></article>
            <article><span>Reported cost</span><strong>${presentation.providerEvidence.totalCostUsd.toFixed(4)}</strong></article>
          </div>
          <div className="provider-dataset-grid">
            {presentation.providerEvidence.datasets.map((dataset) => (
              <article key={dataset.id} className={dataset.status}>
                <header><span>{dataset.providerLabel}</span><i>{dataset.status.replaceAll("-", " ")}</i></header>
                <h3>{dataset.label}</h3>
                <p>{dataset.capability}</p>
                {dataset.status === "measured" && Object.keys(dataset.metrics).length ? (
                  <dl>
                    {Object.entries(dataset.metrics).slice(0, 6).map(([key, value]) => (
                      <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{String(value)}</dd></div>
                    ))}
                  </dl>
                ) : (
                  <strong>{dataset.note}</strong>
                )}
                <footer><span>{dataset.evidenceState}</span><small>{dataset.capturedAt.slice(0, 10)}</small></footer>
              </article>
            ))}
          </div>
          <div className="portal-unavailable">
            {presentation.providerEvidence.acquisitionBoundary}
          </div>
        </section>
      )}

      {presentation.searchEvidence && (
        <section className="portal-section portal-search-evidence">
          <header>
            <p className="eyebrow">Repeatable search proof</p>
            <h2>Queries the client can verify in Google.</h2>
          </header>
          <div className="portal-search-summary">
            <div>
              <span>
                {(presentation.searchEvidence.providerLabel || presentation.searchEvidence.generator).replaceAll("-", " ")}
              </span>
              <strong>{presentation.searchEvidence.model}</strong>
              <small>
                {presentation.searchEvidence.citations.length} grounded sources ·{" "}
                {presentation.searchEvidence.queries.reduce(
                  (total, query) => total + query.observations.length,
                  0,
                )} exact observations
              </small>
              <small>
                {presentation.searchEvidence.groundingProvider || "Operator-recorded sources"}
              </small>
            </div>
            <p>{presentation.searchEvidence.summary}</p>
          </div>
          <div className="portal-search-queries">
            {presentation.searchEvidence.queries.slice(0, 12).map((query) => (
              <article key={query.id}>
                <span>{query.intent} · {query.language}</span>
                <h3>{query.query}</h3>
                <div>
                  <a href={query.googleSearchUrl} target="_blank" rel="noreferrer">
                    Repeat Google Search ↗
                  </a>
                  <a href={query.googleMapsUrl} target="_blank" rel="noreferrer">
                    Open Google Maps ↗
                  </a>
                </div>
                <small>
                  {query.observations.length
                    ? `${query.observations.length} operator-observed result${query.observations.length === 1 ? "" : "s"}`
                    : "Position not measured"}
                </small>
              </article>
            ))}
          </div>
          {presentation.searchEvidence.citations.length > 0 && (
            <div className="portal-grounded-sources">
              {presentation.searchEvidence.citations.slice(0, 12).map((citation, index) => (
                <a
                  key={`${citation.url}-${index}`}
                  href={citation.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span translate="no">{citation.provider}</span>
                  <strong>{citation.title}</strong>
                </a>
              ))}
            </div>
          )}
          <div className="portal-unavailable">
            {presentation.searchEvidence.evidenceBoundary}
          </div>
        </section>
      )}

      {strategy && (
        <section className="portal-thesis">
          <p className="eyebrow">Growth thesis · {strategy.status}</p>
          <h2>{presentation.headline}</h2>
          <p>{strategy.positioning}</p>
        </section>
      )}

      <section className="portal-section">
        <header>
          <p className="eyebrow">Authority evidence</p>
          <h2>Placements verified on the live publisher page</h2>
        </header>
        {dossier.verifiedAuthority.length ? (
          <div className="portal-authority-list">
            {dossier.verifiedAuthority.map((placement) => (
              <article key={placement.id}>
                <div>
                  <span>{placement.evidenceType}</span>
                  <h3>{placement.publisherName}</h3>
                  <p>
                    {placement.anchorText
                      ? `Observed anchor: “${placement.anchorText}”`
                      : "Required business entity evidence was observed."}
                  </p>
                </div>
                <div>
                  {placement.relAttributes && (
                    <small>rel: {placement.relAttributes}</small>
                  )}
                  <a href={placement.sourceUrl} target="_blank" rel="noreferrer">
                    Open verified page ↗
                  </a>
                  <time>
                    Checked {placement.checkedAt
                      ? new Date(placement.checkedAt).toLocaleDateString()
                      : "recently"}
                  </time>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="portal-unavailable">
            No live backlink, citation or mention has been verified yet.
          </div>
        )}
      </section>

      <section className="portal-section">
        <header>
          <p className="eyebrow">Execution</p>
          <h2>{presentation.canonical.state === "canonical" ? "Canonical GrowthActions" : "Next best actions"}</h2>
        </header>
        <div className="portal-task-list">
          {presentation.commands.slice(0, 8).map((task) => (
            <article key={task.id}>
              <span>{task.status === "done" ? "✓" : task.priority}</span>
              <div>
                <h3>{task.title}</h3>
                <p>{task.rationale}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="portal-release">
        <div>
          <p className="eyebrow">Website release</p>
          <h2>
            {managedSite?.status === "live" && activeManagedRelease
              ? `Managed release ${activeManagedRelease.releaseNumber} is live.`
              : website
                ? `Revision ${website.revision} is ${website.status}.`
              : "Website generation has not started."}
          </h2>
        </div>
        {managedSite?.status === "live" && activeManagedRelease ? (
          <a
            className="button primary"
            href={`/managed/${managedSite.publicSlug}/`}
            target="_blank"
            rel="noreferrer"
          >
            Visit live website
          </a>
        ) : website ? (
          <a
            className="button secondary"
            href={`/api/site/${website.id}`}
            target="_blank"
            rel="noreferrer"
          >
            View private preview
          </a>
        ) : null}
      </section>

      <ClientDossierReview
        token={token}
        permission={dossier.share.permission === "review" ? "review" : "view"}
        assignedName={dossier.share.clientName}
        assignedEmail={dossier.share.clientEmail}
        snapshot={{
          hash: dossier.reviewSnapshot.hash,
          label: dossier.reviewSnapshot.label,
        }}
        initialFeedback={dossier.latestFeedback}
      />

      <footer className="portal-footer">
        <p>
          Metric Truth Policy: measured, observed, calculated and unavailable
          evidence are never presented as equivalent.
        </p>
        <span>
          {presentation.canonical.state === "canonical" ? "Canonical Dossier" : `Dossier v${presentation.metadata.revision || "—"}`} · evidence {presentation.metadata.evidenceHash ? presentation.metadata.evidenceHash.slice(0, 12) : "unavailable"} · link expires {new Date(dossier.share.expiresAt).toLocaleDateString()}
        </span>
      </footer>
    </main>
  );
}
