"use client";

import { UnifiedDossier } from "./unified-dossier";
import { ResearchWorkspace } from "./research/research-workspace";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type {
  Business,
  CampaignHorizonDays,
  CampaignTask,
  CampaignTaskAction,
  DossierPresentation,
  DossierShareSummary,
  EvidenceState,
  GoogleBusinessProfileLocationOption,
  NinetyDayCampaign,
  ProductAction,
  ScanIntake,
  WorkspaceInvitation,
  WorkspaceMember,
  WorkspaceSnapshot,
} from "@/lib/types";
import { buildDossierPresentation } from "@/lib/dossier-presentation";
import { compileUnifiedGrowthBlueprint } from "@/lib/unified-growth-blueprint";
import { compileGuidedGrowthSetup } from "@/lib/guided-growth-setup";
import { compileUnifiedGrowthControlCenter } from "@/lib/manual-blueprint-control";
import { WebsiteStudio } from "./website-studio";
import { AgencyGodMode } from "./agency-god-mode";
import productConfig from "@/product.config.json";

type View = "agency" | "scan" | "autopilot" | "dossier" | "controls";

type ManagedReleaseActionInput = {
  action: "prepare" | "approve" | "reject" | "activate";
  releaseId?: string;
  websiteRevisionId?: string;
  note?: string;
};

type OutcomeLearningState = {
  engineVersion?: string;
  policy?: {
    contributeAnonymizedOutcomes?: boolean;
    defaultPrivate?: boolean;
    updatedAt?: string | null;
    boundary?: string;
  };
  privateRecords?: Array<{
    recordId?: string;
    experimentId?: string;
    actionId?: string;
    actionType?: string;
    outcome?: string;
    primaryMetric?: string;
    startingStateBand?: string;
    vertical?: string;
    marketSizeBand?: string;
    timeHorizonDays?: number;
    timeHorizonBand?: string;
    confidenceBand?: string;
    observationVolumeBand?: string;
    baselineValue?: number | null;
    outcomeValue?: number | null;
    absoluteDelta?: number | null;
    relativeDelta?: number | null;
    baselineSampleSize?: number;
    outcomeSampleSize?: number;
    learningHash?: string;
    recordedAt?: string;
    attribution?: string;
  }>;
  eligiblePatterns?: Array<{
    patternId?: string;
    actionType?: string;
    primaryMetric?: string;
    startingStateBand?: string;
    vertical?: string;
    sampleCount?: number;
    distinctBusinessCount?: number;
    distinctWorkspaceCount?: number;
    winnerCount?: number;
    neutralCount?: number;
    regressionCount?: number;
    inconclusiveCount?: number;
    observedWinnerRate?: number;
    regressionRate?: number;
    directionalWinnerRate?: number | null;
    wilsonLowerBound?: number | null;
    wilsonUpperBound?: number | null;
    playbookScore?: number;
    patternHash?: string;
  }>;
  recommendations?: Array<{
    recommendationId?: string;
    playbookId?: string;
    actionId?: string;
    actionType?: string;
    sourcePatternId?: string;
    score?: number;
    status?: string;
    explanation?: string;
    riskRules?: string[];
    recommendationHash?: string;
    createdAt?: string;
  }>;
  privacyThresholds?: {
    minimumSamples?: number;
    minimumDistinctBusinesses?: number;
    minimumDistinctWorkspaces?: number;
    minimumDirectionalSamples?: number;
  };
  boundary?: string;
};

type MarketMemoryState = {
  engineVersion?: string;
  contributionPolicy?: "private" | "opted-in";
  memory?: {
    engineVersion?: string;
    generatedAt?: string;
    readiness?: "empty" | "baseline" | "history-ready" | "learning-ready" | "network-ready";
    localHistory?: {
      runCount?: number;
      comparisonCount?: number;
      firstObservedAt?: string;
      lastObservedAt?: string;
      totalChanges?: number;
      regressions?: number;
      recoveries?: number;
      trend?: string;
      recurringSignals?: Array<{
        key?: string;
        source?: string;
        field?: string;
        observations?: number;
        regressions?: number;
        recoveries?: number;
        state?: string;
        latestObservedAt?: string;
      }>;
    };
    privateLearning?: {
      recordCount?: number;
      winnerCount?: number;
      neutralCount?: number;
      regressionCount?: number;
      inconclusiveCount?: number;
      actionPatterns?: Array<{
        actionType?: string;
        sampleCount?: number;
        winners?: number;
        regressions?: number;
        neutral?: number;
        inconclusive?: number;
      }>;
    };
    categoryMemory?: {
      status?: string;
      eligiblePatternCount?: number;
      patterns?: Array<{
        patternId?: string;
        actionType?: string;
        primaryMetric?: string;
        startingStateBand?: string;
        sampleCount?: number;
        distinctBusinessCount?: number;
        distinctWorkspaceCount?: number;
        observedWinnerRate?: number;
        regressionRate?: number;
        directionalWinnerRate?: number | null;
        wilsonLowerBound?: number | null;
        wilsonUpperBound?: number | null;
        playbookScore?: number;
      }>;
      boundary?: string;
    };
    currentActionMemory?: {
      actionId?: string;
      actionType?: string;
      exactPatternId?: string;
      exactPatternScore?: number | null;
      privateSameTypeSamples?: number;
      status?: string;
      note?: string;
    };
    boundary?: string;
  };
  boundary?: string;
};

type ExtensionContact = {
  kind?: "email" | "phone";
  value?: string;
  label?: string;
  scope?: "general-business" | "unknown";
  sourceUrl?: string;
};

type ExtensionLead = Record<string, unknown> & {
  _mapsKey?: string;
  name?: string;
  category?: string;
  address?: string;
  phone?: string;
  hours?: string;
  rating?: number | null;
  reviewCount?: number | null;
  mapsUrl?: string;
  mapsWebsite?: string;
  mapsEvidence?: Record<string, unknown>;
  suggestedWebsite?: string;
  scanError?: boolean;
  scanErrorMessage?: string;
  opportunityScore?: {
    score?: number | null;
    coveragePercent?: number;
    confidence?: "low" | "medium" | "high";
    provisional?: boolean;
    missingDimensions?: string[];
  };
  seoAudit?: { score?: number; url?: string };
  pageSpeed?: { mobileScore?: number };
  gbpAudit?: { score?: number };
  reviewAudit?: { rating?: number; count?: number };
  contacts?: ExtensionContact[];
  registryEvidence?: {
    status?: string;
    managerName?: string | null;
    managerTitle?: string | null;
    sourceUrl?: string | null;
    lookupUrl?: string | null;
    contacts?: ExtensionContact[];
  };
  clientVisibilityReview?: {
    leadId?: string;
    aiFinalReview?: {
      status?: string;
      error?: string | null;
    };
  };
};

type ProfileReviewSortMode = "needs-reply" | "lowest-rating" | "newest";

const UNIFIED_PRODUCT_VERSION = productConfig.unifiedVersion;
const SCOUT_PRODUCT_VERSION = productConfig.scoutVersion;
const LOCAL_PRODUCT_DOWNLOAD_URL = "/api/product-download";
const SCOUT_PRODUCT_DOWNLOAD_URL = `/downloads/Growth-OS-Scout-v${SCOUT_PRODUCT_VERSION}.zip`;

const actionNames: Record<ProductAction, string> = {
  "run-scan": "Run full scan",
  "generate-strategy": "Compile evidence strategy",
  "approve-strategy": "Approve strategy",
  "generate-site": "Generate website",
  "approve-deploy": "Approve deployment",
  "generate-content": "Create content plan",
  "generate-authority": "Create authority plan",
  "refresh-progress": "Refresh progress",
  "complete-task": "Update task",
};

const scoreTone = (score: number) =>
  score >= 70 ? "good" : score >= 50 ? "warn" : "risk";

function ScoreRing({
  value,
  label,
  state,
}: {
  value: number | null;
  label: string;
  state: EvidenceState;
}) {
  const available = state !== "not-measured" && value !== null;
  return (
    <article className="score-card">
      <div
        className={`score-ring ${available ? scoreTone(value) : "unavailable"}`}
        style={
          {
            "--score": `${available ? value * 3.6 : 0}deg`,
          } as CSSProperties
        }
      >
        <span>{available ? value : "—"}</span>
      </div>
      <div>
        <h3>{label}</h3>
        <span className={`truth ${state}`}>{state}</span>
      </div>
    </article>
  );
}

function Empty({
  title,
  copy,
  action,
}: {
  title: string;
  copy: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span>✦</span>
      <h3>{title}</h3>
      <p>{copy}</p>
      {action}
    </div>
  );
}

function Panel({
  eyebrow,
  title,
  children,
  action,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2>{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const actionApiGuidance = (areaLabel?: string) => {
  const area = String(areaLabel || "").toLowerCase();
  if (area.includes("keyword") || area.includes("search")) return ["Google Search Console · actual queries, clicks, CTR and positions", "DataForSEO · measured search volume and SERP competition"];
  if (area.includes("authority") || area.includes("backlink")) return ["Ahrefs · referring domains and competitor link gaps", "Semrush · backlink and competitor authority intelligence"];
  if (area.includes("local") || area.includes("maps")) return ["Google Business Profile · first-party profile performance", "BrightLocal · repeatable local rank tracking"];
  if (area.includes("content") || area.includes("website") || area.includes("technical")) return ["Google Search Console · real query/page performance", "Semrush · competitor content and keyword overlap"];
  return ["Google Search Console · first-party search performance", "DataForSEO · measured SERP and keyword data"];
};

const DOSSIER_SECTION_GUIDES: Record<string, { answers: string; interpret: string; next: string }> = {
  overview: { answers: "What is the current evidence-backed business baseline?", interpret: "Treat scores as directional summaries of the evidence shown below, never as hidden market truth.", next: "Open the weakest evidence-backed area or return to Monday Morning for the current canonical action queue." },
  blueprint: { answers: "What complete growth system should exist for this business?", interpret: "Blueprint rows are guidance/proposals unless they resolve to canonical GrowthActions.", next: "Close evidence gaps first, then route implementation through the canonical GrowthAction authority." },
  evidence: { answers: "Which source observations support the current conclusions and actions?", interpret: "OBSERVED/MEASURED claims are source truth; CALCULATED claims are deterministic projections; unknown stays unavailable.", next: "Inspect the exact source claim behind any decision, then collect missing evidence rather than guessing." },
  market: { answers: "How does the business compare with observed local peers and qualified competitors?", interpret: "Use only dated Maps/search/site observations and calculated peer aggregates; provider-only metrics remain NOT_MEASURED unless supplied.", next: "Turn material peer gaps into evidence-backed opportunities, not competitor-copying tasks." },
  "search-proof": { answers: "What did Google visibly show for the locked query set?", interpret: "Organic positions exclude ads/local packs/PAA; commercial density and winnability are calculated from bounded SERP evidence.", next: "Map winnable intent to the correct business-family asset and re-observe after implementation." },
  plan: { answers: "Which deterministic priorities emerge from the current evidence?", interpret: "Priority belongs to the Strategy Compiler; AI may explain it but does not change authority.", next: "Use Monday Morning to select the current canonical action, then follow policy/approval/workflow gates." },
  implementation: { answers: "What can be prepared or executed through the governed action system?", interpret: "Manual guidance, assisted drafts and governed execution are distinct; presentation does not authorize external writes.", next: "Resolve blockers and approvals, then execute only through the existing canonical workflow path." },
  strategy: { answers: "Why were the current opportunities and GrowthActions selected?", interpret: "Trace each strategy item back through opportunity score, priority score and evidence claim IDs.", next: "Recompile only when evidence/business state changes; do not create a competing manual priority list." },
  website: { answers: "Which website/technical/content structures are present or missing?", interpret: "Observed crawl/page/schema evidence is factual; recommendations remain calculated until materialized as canonical actions.", next: "Apply the highest-priority canonical site action, then verify the expected page/schema state." },
  campaign: { answers: "How should evidence-backed work sequence across the operating horizon?", interpret: "The 90-day view is a planning projection, not a guarantee of rankings, traffic or revenue.", next: "Keep only current canonical actions active and let later work re-rank when new evidence arrives." },
  authority: { answers: "Which legitimate third-party corroboration opportunities were observed?", interpret: "Candidates are not backlinks and do not imply acceptance; authority metrics stay NOT_MEASURED without a provider.", next: "Choose relevant candidates and useful destination assets, then require approval before any outreach." },
  delivery: { answers: "What has been prepared, executed, verified and proven?", interpret: "Completion is not verification; independent evidence and outcome receipts determine whether work actually changed the target state.", next: "Close verification gaps and record real business outcomes before claiming ROI." },
};

function GuidedScan({
  business,
  rescan,
  busy,
}: {
  business: Business | null;
  run: (input: ScanIntake) => Promise<boolean>;
  importLead: (
    lead: ExtensionLead,
    market: { category: string; city: string; country: string },
  ) => Promise<boolean>;
  rescan?: () => Promise<void> | void;
  busy: string;
}) {
  return (
    <section id="guided-scan" aria-label="Shared business research">
      <ResearchWorkspace embedded />
      {business && rescan && <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => void rescan()}>Refresh the confirmed dossier</button>}
    </section>
  );
}

function CommandView({
  business,
  data,
  act,
  runIntake,
  importLead,
  share,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction, taskId?: string) => void;
  runIntake: (input: ScanIntake) => Promise<boolean>;
  importLead: (
    lead: ExtensionLead,
    market: { category: string; city: string; country: string },
  ) => Promise<boolean>;
  share: () => void;
  busy: string;
}) {
  const scan = data.scans[0];
  const metricState = (metric: string) =>
    data.metrics.find((item) => item.metric === metric)?.evidenceState ||
    "not-measured";
  const completed = data.tasks.filter((task) => task.status === "done").length;
  return (
    <>
      <section className="hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">Command center</p>
          <h1>
            One operating system for <em>local growth.</em>
          </h1>
          <p>
            Follow one guided sequence from market discovery to ranked growth
            commands, then approve the strategy, website and authority work.
          </p>
          <div className="button-row">
            <button
              className="button primary"
              onClick={() =>
                document
                  .getElementById("guided-scan")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              disabled={Boolean(busy)}
            >
              Start guided scan
            </button>
            <button
              className="button secondary"
              onClick={share}
              disabled={Boolean(busy)}
            >
              Share dossier
            </button>
            <span className="quiet">
              {scan
                ? `Latest evidence: ${scan.evidenceState}`
                : "No scan yet"}
            </span>
          </div>
        </div>
        <div className="hero-status">
          <span className="pulse" />
          <p>System readiness</p>
          <strong>
            {data.strategies[0]?.status === "approved"
              ? "Strategy approved"
              : scan
                ? "Scan complete"
                : "Ready to scan"}
          </strong>
          <div>
            <span>Credits</span>
            <b>{data.workspace.scanCredits}</b>
          </div>
          <div>
            <span>Open tasks</span>
            <b>{data.tasks.length - completed}</b>
          </div>
        </div>
      </section>

      <GuidedScan
        business={business}
        run={runIntake}
        importLead={importLead}
        busy={busy}
      />

      <div className="score-grid">
        <ScoreRing
          value={business.visibilityScore}
          label="Visibility"
          state={metricState("visibility")}
        />
        <ScoreRing
          value={business.websiteScore}
          label="Website"
          state={metricState("website")}
        />
        <ScoreRing
          value={business.localScore}
          label="Local"
          state={metricState("local")}
        />
        <ScoreRing
          value={business.authorityScore}
          label="Authority"
          state={metricState("authority")}
        />
      </div>

      <div className="two-col">
        <Panel eyebrow="Diagnosis" title="Priority findings">
          {data.findings.length ? (
            <div className="finding-list">
              {data.findings.slice(0, 5).map((finding) => (
                <article key={finding.id}>
                  <span className={`severity ${finding.severity}`}>
                    {finding.severity}
                  </span>
                  <div>
                    <p className="meta">{finding.pillar}</p>
                    <h3>{finding.title}</h3>
                    <p>{finding.detail}</p>
                    <span className={`truth ${finding.evidenceState}`}>
                      {finding.evidenceState} · {finding.source}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="No findings yet"
              copy="Run the scan to turn business facts and provider data into an evidence-labelled diagnosis."
            />
          )}
        </Panel>

        <Panel eyebrow="Execution" title="Growth command queue">
          {data.tasks.length ? (
            <div className="task-list">
              {data.tasks.slice(0, 6).map((task) => (
                <button
                  key={task.id}
                  className={task.status === "done" ? "done" : ""}
                  onClick={() => act("complete-task", task.id)}
                  disabled={Boolean(busy)}
                >
                  <i>{task.status === "done" ? "✓" : task.priority}</i>
                  <span>
                    <strong>{task.title}</strong>
                    <small>{task.rationale}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              title="Tasks arrive after the scan"
              copy="The engine turns findings into an ordered execution queue."
            />
          )}
        </Panel>
      </div>

      <Panel eyebrow="Measurement" title="Score history">
        {data.metrics.length ? (
          <div className="metric-grid">
            {["visibility", "website", "local", "authority"].map((name) => {
              const points = data.metrics
                .filter((item) => item.metric === name)
                .slice(0, 8)
                .reverse();
              return (
                <article key={name} className="metric">
                  <p>{name}</p>
                  <div className="spark">
                    {points.map((point) => (
                      <span
                        key={point.id}
                        style={{ height: `${Math.max(8, point.value)}%` }}
                        title={`${point.value} · ${point.evidenceState}`}
                      />
                    ))}
                  </div>
                  <strong>{points.at(-1)?.value || 0}</strong>
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            title="No trend yet"
            copy="Refresh progress after implementation to create comparable evidence points."
          />
        )}
      </Panel>
    </>
  );
}

function ScanHistory({
  scans,
}: {
  scans: WorkspaceSnapshot["scans"];
}) {
  const ordered = [...scans].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const scoreKeys = [
    ["visibilityScore", "visibility", "Visibility"],
    ["websiteScore", "website", "Website"],
    ["localScore", "local", "Local"],
    ["authorityScore", "authority", "Authority"],
  ] as const;
  if (!ordered.length) {
    return (
      <Empty
        title="No scan history yet"
        copy="Every completed real scan is stored here with its source and evidence state."
      />
    );
  }
  return (
    <div className="scan-history-ledger">
      {ordered.slice(0, 8).map((scan, index) => {
        const previous = ordered[index + 1];
        const currentStates = parsedRecord(scan.scoreStatesJson) || {};
        const previousStates = previous
          ? parsedRecord(previous.scoreStatesJson) || {}
          : {};
        return (
          <article key={scan.id}>
            <header>
              <div>
                <strong>
                  {index === 0 ? "Current baseline" : `Previous scan ${index}`}
                </strong>
                <small>{new Date(scan.createdAt).toLocaleString()}</small>
              </div>
              <span className={`truth ${scan.evidenceState}`}>
                {scan.evidenceState}
              </span>
            </header>
            <p>{scan.summary}</p>
            <div className="scan-history-scores">
              {scoreKeys.map(([key, stateKey, label]) => {
                const value = scan[key];
                const state = recordText(currentStates, stateKey) || "not-measured";
                const previousState =
                  recordText(previousStates, stateKey) || "not-measured";
                const available = state !== "not-measured";
                const change =
                  previous && available && previousState !== "not-measured"
                    ? value - previous[key]
                    : null;
                return (
                  <div key={key}>
                    <span>
                      {label} · {state}
                    </span>
                    <strong>{available ? value : "—"}</strong>
                    {change !== null && change !== 0 && (
                      <small className={change > 0 ? "positive" : "negative"}>
                        {change > 0 ? "+" : ""}
                        {change}
                      </small>
                    )}
                  </div>
                );
              })}
            </div>
            <footer>
              <span>{scan.source}</span>
              <small>Provider cost: €{scan.providerCost.toFixed(4)}</small>
            </footer>
          </article>
        );
      })}
    </div>
  );
}

function ImplementationKit({
  business,
  data,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
}) {
  const [copied, setCopied] = useState("");
  const commands = useMemo(() => {
    const rows = [
      ...data.findings.map((finding, index) => ({
        id: `finding:${finding.id}`,
        priority: index < 2 ? "P0" : "P1",
        title: finding.title,
        evidence: `${finding.evidenceState} · ${finding.source} · ${finding.detail}`,
        instruction: `Inspect the live implementation responsible for this ${finding.pillar.toLowerCase()} finding, then make the smallest reversible change that resolves it: ${finding.detail}`,
        acceptance:
          "The same Growth OS check no longer reports this issue after the revised page is live.",
        validate:
          "Re-run the exact source check, retain its URL and timestamp, and keep any unavailable external metric marked not measured.",
      })),
      ...data.tasks.map((task) => ({
        id: `command:${task.id}`,
        priority: task.priority,
        title: task.title,
        evidence: task.rationale,
        instruction: task.rationale,
        acceptance:
          "The command has a live URL, recorded result, or owner completion note and does not depend on an invented metric.",
        validate:
          "Compare the current result with the retained scan baseline before marking it complete.",
      })),
      ...data.campaignTasks.map((task) => ({
        id: `campaign:${task.id}`,
        priority: task.priority,
        title: task.title,
        evidence: taskEvidenceSource(task),
        instruction: task.description,
        acceptance:
          task.executionMode === "automatic"
            ? "A reviewable draft exists and is waiting for explicit approval."
            : "The guided action has been completed and recorded by the operator.",
        validate:
          "Use the task verification contract and never treat a draft, submitted edit, or outreach attempt as a completed result.",
      })),
    ];
    const seen = new Set<string>();
    return rows
      .filter((row) => {
        const key = `${row.title.toLowerCase()}|${row.instruction.toLowerCase()}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 40);
  }, [data.campaignTasks, data.findings, data.tasks]);
  const scoreEvidence = data.metrics
    .slice(0, 16)
    .map(
      (metric) =>
        `${metric.metric}: ${metric.value} (${metric.evidenceState}, ${metric.capturedAt})`,
    )
    .join("\n");
  const dossier = useMemo(
    () => buildDossierPresentation(business, data),
    [business, data],
  );
  const commandById = new Map(commands.map((command) => [command.id, command]));
  const packPrompts = dossier.implementationPacks.map((pack) => {
    const assigned = pack.commandIds
      .map((id) => commandById.get(id))
      .filter((command): command is (typeof commands)[number] => Boolean(command));
    const packCommands =
      pack.id === "content-authority"
        ? [
            ...assigned,
            ...commands.filter((command) => command.id.startsWith("campaign:")),
          ].filter(
            (command, index, all) =>
              all.findIndex((candidate) => candidate.id === command.id) === index,
          )
        : assigned;
    const prompt = [
      `IMPLEMENTATION PACK: ${pack.title}`,
      `Purpose: ${pack.purpose}`,
      `Business: ${business.name} · ${business.category} · ${business.city}, ${business.country}`,
      `Official website candidate: ${business.website || "not captured — verify before editing"}`,
      `Evidence snapshot: ${dossier.metadata.evidenceHash || "unavailable"} · revision ${dossier.metadata.revision} · ${dossier.metadata.coveragePercent}% coverage (${dossier.metadata.confidence})`,
      `Preflight: CMS ${dossier.preflight.cms}; final URL ${dossier.pages[0]?.finalUrl || business.website || "not captured"}; HTTPS ${dossier.preflight.https ? "observed" : "not observed"}; rendered DOM ${dossier.preflight.renderedDomRequired ? "required" : "no extra signal"}.`,
      "",
      "PACK COMMANDS:",
      ...(packCommands.length
        ? packCommands.map(
            (command, index) =>
              `${index + 1}. [${command.priority}] ${command.title}\nEvidence: ${command.evidence}\nChange: ${command.instruction}\nAcceptance: ${command.acceptance}\nValidate: ${command.validate}`,
          )
        : ["No source-grounded command belongs in this pack yet. Report it as blocked; do not invent work."]),
      "",
      "REPEAT THESE THREE HARD RULES:",
      "1. Inspect the live page, rendered DOM, real CMS/repository and deployment path before changing anything.",
      "2. Use only the locked evidence. Never invent files, selectors, business facts, rankings, traffic, keywords, backlinks, contacts or credentials.",
      "3. Make a reversible private revision, test it, and do not deploy, publish, call or message without explicit owner approval.",
      "",
      "RETURN: preflight result, exact files or CMS surfaces found, change set, tests, before/after evidence, blocked items, approvals, and rollback path.",
    ].join("\n");
    return { ...pack, commands: packCommands, prompt };
  });
  const masterPrompt = [
    "ROLE: You are orchestrating three isolated, evidence-locked implementation packs. Complete one pack at a time and re-read its three hard rules before starting the next.",
    `BUSINESS: ${business.name} · ${business.category} · ${business.city}, ${business.country}`,
    `OFFICIAL WEBSITE CANDIDATE: ${business.website || "not captured — verify before editing"}`,
    `DOSSIER REVISION: ${dossier.metadata.revision} · HASH ${dossier.metadata.evidenceHash || "unavailable"}`,
    `EVIDENCE COVERAGE: ${dossier.metadata.coveragePercent}% · ${dossier.metadata.confidence} confidence · ${dossier.metadata.provisional ? "provisional" : "complete"}`,
    "",
    "PREFLIGHT:",
    `CMS: ${dossier.preflight.cms}; HTTPS: ${dossier.preflight.https}; canonical: ${dossier.preflight.canonical || "not observed"}; robots: ${dossier.preflight.robotsStatus}; sitemap: ${dossier.preflight.sitemapStatus}; rendered DOM inspection: ${dossier.preflight.renderedDomRequired ? "required" : "still verify before editing"}.`,
    "",
    "RUN IN THIS ORDER:",
    ...packPrompts.map(
      (pack, index) =>
        `${index + 1}. ${pack.title} — ${pack.commands.length} evidence-bound command${pack.commands.length === 1 ? "" : "s"}. Stop and validate before the next pack.`,
    ),
    "",
    "Use the separate pack prompts below. Never merge them into one mega-prompt; long-context completion is not verification.",
    scoreEvidence ? `Measured/calculated ledger available: ${data.metrics.length} records.` : "No numeric evidence is available. Do not estimate it.",
  ].join("\n");
  const copy = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1800);
  };
  return (
    <section className="implementation-kit">
      <header className="implementation-kit-hero">
        <div>
          <p className="eyebrow">Copy-ready execution</p>
          <h1>Skip from diagnosis to an inspect-first implementation brief.</h1>
          <p>
            The dossier is split into three smaller AI hand-offs so platform,
            local/entity, and content/authority rules remain visible. Nothing
            edits, publishes, calls or messages by itself.
          </p>
        </div>
        <aside>
          <strong>{commands.length}</strong>
          <span>evidence-bound commands</span>
          <button
            type="button"
            className="button primary"
            onClick={() => copy("all", masterPrompt)}
          >
            {copied === "all" ? "Copied" : "Copy 3-pack runbook"}
          </button>
        </aside>
      </header>
      <pre className="implementation-master-prompt">{masterPrompt}</pre>
      <div className="implementation-pack-grid">
        {packPrompts.map((pack, index) => (
          <article key={pack.id}>
            <span>Pack {index + 1} · {pack.commands.length} commands</span>
            <h2>{pack.title}</h2>
            <p>{pack.purpose}</p>
            <small>
              Repeats live inspection, evidence-only, and reversible-draft rules.
            </small>
            <button
              type="button"
              className="button primary"
              onClick={() => copy(`pack:${pack.id}`, pack.prompt)}
            >
              {copied === `pack:${pack.id}` ? "Copied" : `Copy pack ${index + 1}`}
            </button>
          </article>
        ))}
      </div>
      <div className="implementation-command-grid">
        {commands.map((command, index) => {
          const prompt = [
            `IMPLEMENTATION COMMAND ${index + 1}: ${command.title}`,
            `Business: ${business.name}`,
            `Website: ${business.website || "Inspect and verify first"}`,
            `Priority: ${command.priority}`,
            `Evidence: ${command.evidence}`,
            `Instruction: ${command.instruction}`,
            `Acceptance criteria: ${command.acceptance}`,
            `Validation: ${command.validate}`,
            "",
            "Inspect the actual implementation first. Preserve working features, use a reversible revision, run the relevant tests, report unsupported assumptions, and do not deploy or publish without owner approval.",
          ].join("\n");
          return (
            <article key={command.id}>
              <div>
                <span>{command.priority}</span>
                <small>inspect-first</small>
              </div>
              <h3>{command.title}</h3>
              <p>{command.instruction}</p>
              <dl>
                <div><dt>Evidence</dt><dd>{command.evidence}</dd></div>
                <div><dt>Acceptance</dt><dd>{command.acceptance}</dd></div>
                <div><dt>Validate</dt><dd>{command.validate}</dd></div>
              </dl>
              <button
                type="button"
                className="button secondary small"
                onClick={() => copy(command.id, prompt)}
              >
                {copied === command.id ? "Copied" : "Copy this command"}
              </button>
            </article>
          );
        })}
      </div>
      <div className="truth-boundary">
        <strong>Implementation boundary</strong>
        <span>
          Missing external evidence remains unavailable. This hand-off never
          upgrades a hypothesis, draft, submitted edit, or outreach attempt into
          a measured result.
        </span>
      </div>
    </section>
  );
}

function SearchEvidenceLab({
  business,
  workspace,
  competitors,
  hasScan,
  aiConnection,
  generate,
  record,
  importGemini,
  busy,
}: {
  business: Business;
  workspace: DossierPresentation["searchEvidence"];
  competitors: DossierPresentation["competitors"];
  hasScan: boolean;
  aiConnection: WorkspaceSnapshot["aiProviderConnection"];
  generate: () => void;
  record: (input: Record<string, string>) => void;
  importGemini: (input: { reportText: string; sourceUrls: string }) => void;
  busy: string;
}) {
  const [recordingQueryId, setRecordingQueryId] = useState("");
  const [geminiReport, setGeminiReport] = useState("");
  const [geminiSourceUrls, setGeminiSourceUrls] = useState("");
  const [geminiPromptCopied, setGeminiPromptCopied] = useState(false);
  const previewWorkspace = useMemo<NonNullable<DossierPresentation["searchEvidence"]>>(() => {
    const category = business.category.trim() || "local business";
    const city = business.city.trim() || business.country.trim() || "local area";
    const isLithuania = /^(?:lithuania|lietuva|lt)$/i.test(business.country.trim());
    const isFood =
      /restaurant|cafe|coffee|food|pizza|burger|bakery|bistro|bar|grill|sushi|kebab|pasta|steak|dessert|ice cream|restoran|kavin|maist|picer|kepykl|baras|suši/i.test(
        category,
      );
    const language = isLithuania ? "lt" : "en";
    const countryCode = isLithuania ? "lt" : "us";
    const seeds = [
      { query: `${category} ${city}`, intent: "category", language: "local" },
      { query: `best ${category} in ${city}`, intent: "quality", language: "en" },
      { query: `top rated ${category} in ${city}`, intent: "recommendation", language: "en" },
      { query: `most recommended ${category} in ${city}`, intent: "recommendation", language: "en" },
      { query: `${category} near ${city}`, intent: "nearby", language: "en" },
      { query: `${business.name} vs ${category} ${city}`, intent: "comparison", language: "en" },
      ...(isFood
        ? [
            { query: `tastiest ${category} in ${city}`, intent: "taste", language: "en" },
            { query: `most delicious ${category} in ${city}`, intent: "taste", language: "en" },
            { query: `where to eat in ${city}`, intent: "recommendation", language: "en" },
          ]
        : [
            { query: `most trusted ${category} in ${city}`, intent: "quality", language: "en" },
            { query: `which ${category} to choose in ${city}`, intent: "comparison", language: "en" },
          ]),
      ...(isLithuania
        ? [
            { query: `geriausi ${category} ${city}`, intent: "quality", language: "lt" },
            { query: `geriausiai įvertinti ${category} ${city}`, intent: "recommendation", language: "lt" },
            { query: `kur rasti ${category} ${city}`, intent: "nearby", language: "lt" },
            isFood
              ? { query: `skaniausi ${category} ${city}`, intent: "taste", language: "lt" }
              : { query: `patikimiausi ${category} ${city}`, intent: "quality", language: "lt" },
            isFood
              ? { query: `kur pavalgyti ${city}`, intent: "recommendation", language: "lt" }
              : { query: `kaip išsirinkti ${category} ${city}`, intent: "comparison", language: "lt" },
          ]
        : []),
    ].filter(
      (row, index, all) =>
        all.findIndex(
          (candidate) => candidate.query.toLowerCase() === row.query.toLowerCase(),
        ) === index,
    );
    const generatedAt = business.updatedAt;
    return {
      schemaVersion: "1.0",
      status: "manual-ready",
      generatedAt,
      generator: "local-rules",
      aiProvider: "auto",
      providerLabel: "No grounded AI provider connected",
      groundingMode: "manual",
      groundingProvider: "Operator verification",
      citationPolicy: "No AI citations are present. Record only sources you open and observe.",
      model: "Immediate manual verification",
      market: [business.city, business.country].filter(Boolean).join(", "),
      locale: isLithuania ? "lt-LT" : "en",
      summary:
        "Growth OS prepared buyer-language Google and Maps searches immediately from the business category and market. Open any query to see the same public result page your client can repeat.",
      analysisState: "calculated",
      evidenceBoundary:
        "These links are search hypotheses, not keyword-volume, rank, traffic, quality, taste, or superiority claims. Run a real scan before AI grounding, then record only a result you actually observe.",
      providerEvidenceHash: "",
      providerDatasetIds: [],
      groundingQueries: [],
      queries: seeds.slice(0, 20).map((row, index) => ({
        id: `preview-search-query-${index + 1}`,
        query: row.query,
        intent: row.intent as NonNullable<DossierPresentation["searchEvidence"]>["queries"][number]["intent"],
        language: row.language === "local" ? language : row.language,
        source: "growth-os-rules",
        googleSearchUrl: `https://www.google.com/search?${new URLSearchParams({ q: row.query, hl: language, gl: countryCode }).toString()}`,
        googleMapsUrl: `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: row.query }).toString()}`,
        evidenceState: "not-measured",
        generatedAt,
        observations: [],
      })),
      citations: [],
    };
  }, [business]);
  const displayedWorkspace = workspace || previewWorkspace;
  const isPreview = !workspace;
  const geminiPrompt = useMemo(
    () =>
      [
        "Use Gemini Deep Research with Google Search if it is available in this account. If it is unavailable, run the same research in regular Gemini and say so.",
        "",
        `TARGET BUSINESS: ${business.name}`,
        `BUSINESS TYPE: ${business.category || "local business"}`,
        `LOCAL MARKET: ${[business.city, business.country].filter(Boolean).join(", ")}`,
        `KNOWN WEBSITE: ${business.website || "not supplied"}`,
        "",
        "RESEARCH GOAL",
        `Find source-backed local competitors and assess whether ${business.name} is mentioned in this single Gemini research run for buyer questions such as “best ${business.category || "local business"} in ${business.city || "this area"}”.`,
        "",
        "QUERIES TO CHECK",
        ...displayedWorkspace.queries.map(
          (query, index) => `${index + 1}. ${query.query}`,
        ),
        "",
        "RETURN THESE SECTIONS",
        "1. MARKET SNAPSHOT — local demand themes and service/restaurant patterns supported by sources.",
        "2. COMPETITOR TABLE — up to 10 businesses; exact public name, locality, category/service, why it appears relevant, and exact source URL(s).",
        `3. TARGET OBSERVATION — for each query, say whether ${business.name} was mentioned in this run, using “observed”, “not observed”, or “uncertain / alias review needed”.`,
        "4. AI-READINESS GAPS — public entity consistency, website content, service/location clarity, structured factual answers, reviews/profile completeness and source coverage. Separate source observations from inference.",
        "5. NEXT MANUAL CHECKS — the smallest useful checks in Google Search, Maps, the business website and official profiles.",
        "6. SOURCES — a deduplicated list of exact https URLs actually used.",
        "",
        "EVIDENCE RULES",
        "- Do not call a business best, leading, tastiest, top-ranked or most trusted as a fact. Those words are query intent only.",
        "- Do not invent rank, traffic, keyword volume, ownership, prices, ratings, reviews or contact details.",
        "- Name a competitor only when at least one exact public source supports it.",
        "- A mention/not-mentioned result applies only to this run and is not a permanent AI visibility score.",
        "- Include exact source URLs so the operator can open and verify them before importing the report into Growth OS.",
      ].join("\n"),
    [business, displayedWorkspace.queries],
  );
  const observations =
    displayedWorkspace.queries.flatMap((query) =>
      query.observations.map((observation) => ({ query, observation })),
    );
  return (
    <div className="search-evidence-lab">
      <header className="search-evidence-hero">
        <div>
          <p className="eyebrow">One main AI · source-locked verification</p>
          <h2>Search Evidence Lab</h2>
          <p>
            Test how real buyers search for {business.category} in {business.city}.
            “Best”, “top rated”, “tastiest”, and “most delicious” are query
            intents—not claims about the business.
          </p>
        </div>
        <aside>
          <span>{isPreview ? "ready now" : displayedWorkspace.status.replaceAll("-", " ")}</span>
          <strong>{displayedWorkspace.queries.length}</strong>
          <small>exact searches ready</small>
          <div className="search-evidence-provider-picker">
            <span>Main AI engine</span>
            <strong>{aiConnection?.providerLabel || "Not connected"}</strong>
            <small>
              {aiConnection?.providerId === "gemini"
                ? "Same connection can request official Search/Maps grounding and interpret the locked provider bundle. Quotas apply."
                : displayedWorkspace.providerDatasetIds?.length
                  ? `Uses ${displayedWorkspace.providerDatasetIds.length} locked provider datasets plus any Google evidence you record.`
                  : "Uses only Google evidence you explicitly record in this dossier."}
            </small>
          </div>
          {aiConnection?.status === "connected" ? (
            <button
              type="button"
              className="button primary"
              onClick={generate}
              disabled={Boolean(busy) || !hasScan}
              title={!hasScan ? "Run or import one real scan before source grounding." : undefined}
            >
              {busy === "search-evidence"
                ? "Collecting & analyzing…"
                : workspace
                  ? "Refresh with main AI"
                  : hasScan
                    ? "Run with main AI"
                    : "Scan first to ground"}
            </button>
          ) : (
            <a className="button primary" href="?view=controls">
              Connect main AI
            </a>
          )}
        </aside>
      </header>

      <>
          <section className="gemini-app-research">
            <header>
              <div>
                <p className="eyebrow">Mostly-free research handoff</p>
                <h2>Gemini App local competitor research</h2>
                <p>
                  Copy the prepared prompt, run it in Gemini (Deep Research when
                  available), then import the reviewed report and exact source URLs.
                  Growth OS does not scrape or control the Gemini consumer UI.
                </p>
              </div>
              <span>
                {displayedWorkspace.groundingMode === "gemini-app"
                  ? `Imported ${new Date(displayedWorkspace.generatedAt).toLocaleString()}`
                  : "Manual handoff ready"}
              </span>
            </header>
            <div className="gemini-app-research-actions">
              <button
                type="button"
                className="button secondary small"
                onClick={async () => {
                  await navigator.clipboard.writeText(geminiPrompt);
                  setGeminiPromptCopied(true);
                  window.setTimeout(() => setGeminiPromptCopied(false), 1_800);
                }}
              >
                {geminiPromptCopied ? "Copied" : "Copy Gemini research prompt"}
              </button>
              <a
                className="button secondary small"
                href="https://gemini.google.com/app"
                target="_blank"
                rel="noreferrer"
              >
                Open Gemini App ↗
              </a>
            </div>
            <details>
              <summary>Import the reviewed Gemini report</summary>
              <label>
                Gemini report
                <textarea
                  rows={10}
                  value={geminiReport}
                  onChange={(event) => setGeminiReport(event.target.value)}
                  placeholder="Paste the complete reviewed report here. Keep source observations separate from inference."
                />
              </label>
              <label>
                Exact cited source URLs
                <textarea
                  rows={5}
                  value={geminiSourceUrls}
                  onChange={(event) => setGeminiSourceUrls(event.target.value)}
                  placeholder="One exact https source URL per line. Do not paste only the Gemini conversation URL."
                />
              </label>
              <button
                type="button"
                className="button primary small"
                disabled={Boolean(busy) || !hasScan}
                onClick={() =>
                  importGemini({
                    reportText: geminiReport,
                    sourceUrls: geminiSourceUrls,
                  })
                }
              >
                {busy === "gemini-app-import"
                  ? "Importing reviewed evidence…"
                  : hasScan
                    ? "Import reviewed evidence"
                    : "Scan first to import"}
              </button>
              <small>
                Only public source URLs are retained. A target mention is observed
                only for this imported run; it does not become a visibility score.
              </small>
            </details>
          </section>

          <section className="search-analysis-brief">
            <div>
              <span>{displayedWorkspace.generator.replaceAll("-", " ")}</span>
              <strong>{displayedWorkspace.model}</strong>
              <small>
                {new Date(displayedWorkspace.generatedAt).toLocaleString()} · {displayedWorkspace.market}
              </small>
              <small>
                {displayedWorkspace.providerLabel || "Manual verification"} ·{" "}
                {(displayedWorkspace.groundingMode || "manual").replaceAll("-", " ")}
              </small>
              {displayedWorkspace.providerEvidenceHash && (
                <small>
                  provider lock · {displayedWorkspace.providerEvidenceHash.slice(0, 12)} ·{" "}
                  {displayedWorkspace.providerDatasetIds?.length || 0} datasets
                </small>
              )}
            </div>
            <p>{displayedWorkspace.summary}</p>
            <footer>
              <b>{displayedWorkspace.analysisState}</b>
              {displayedWorkspace.evidenceBoundary}
              {displayedWorkspace.aiAnswerObservation && (
                <span>
                  Target in this imported run: {displayedWorkspace.aiAnswerObservation.targetMentioned
                    ? "observed by exact name"
                    : "not text-matched / alias review needed"}. {displayedWorkspace.aiAnswerObservation.note}
                </span>
              )}
            </footer>
          </section>

          <section className="search-evidence-query-section">
            <header>
              <div>
                <p className="eyebrow">Buyer-language checks</p>
                <h2>Open the same searches your client can repeat.</h2>
              </div>
              <span>Search link ≠ measured position</span>
            </header>
            <div className="search-query-grid">
              {displayedWorkspace.queries.map((query, index) => (
                <article key={query.id} className="search-query-card">
                  <header>
                    <span>{String(index + 1).padStart(2, "0")} · {query.intent}</span>
                    <i>{query.language}</i>
                  </header>
                  <h3>{query.query}</h3>
                  <small>
                    {query.source.replaceAll("-", " ")} · hypothesis ·{" "}
                    {query.observations.length} recorded
                  </small>
                  <div>
                    <a href={query.googleSearchUrl} target="_blank" rel="noreferrer">
                      Google Search ↗
                    </a>
                    <a href={query.googleMapsUrl} target="_blank" rel="noreferrer">
                      Google Maps ↗
                    </a>
                    <button
                      type="button"
                      disabled={isPreview}
                      title={isPreview ? "Run or import a real scan before recording evidence." : undefined}
                      onClick={() =>
                        setRecordingQueryId((current) =>
                          current === query.id ? "" : query.id,
                        )
                      }
                    >
                      {recordingQueryId === query.id ? "Close" : "Record result"}
                    </button>
                  </div>
                  {recordingQueryId === query.id && (
                    <form
                      className="search-observation-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const values = Object.fromEntries(
                          new FormData(event.currentTarget),
                        ) as Record<string, string>;
                        record({ ...values, queryId: query.id });
                      }}
                    >
                      <label>
                        Visible business name
                        <input name="businessName" required placeholder="Exact name shown" />
                      </label>
                      <label>
                        Result type
                        <select name="resultType" defaultValue="organic">
                          <option value="organic">Organic result</option>
                          <option value="local-pack">Local pack</option>
                          <option value="maps">Google Maps</option>
                          <option value="ai-overview">AI Overview mention</option>
                          <option value="other">Other visible result</option>
                        </select>
                      </label>
                      <label>
                        Visible position
                        <input
                          name="positionLabel"
                          required
                          placeholder="Organic #3, Maps #1…"
                        />
                      </label>
                      <label>
                        Exact result URL
                        <input name="resultUrl" type="url" required placeholder="https://…" />
                      </label>
                      <label>
                        Visible source title
                        <input name="sourceTitle" placeholder="Optional exact title shown by Google" />
                      </label>
                      <label>
                        Visible Google AI answer
                        <textarea
                          name="answerExcerpt"
                          rows={4}
                          placeholder="Optional: paste only the answer text you can actually see. Do not add or rewrite claims."
                        />
                      </label>
                      <button className="button primary small" disabled={Boolean(busy)}>
                        {busy === "search-observation" ? "Saving…" : "Save observed evidence"}
                      </button>
                      <small>
                        Save only what is visible on the opened result page. Growth OS
                        stores the query, source link, operator, and timestamp.
                      </small>
                    </form>
                  )}
                </article>
              ))}
            </div>
          </section>

          <section className="grounded-source-section">
            <header>
              <div>
                <p className="eyebrow">Grounded source trail</p>
                <h2>Sources the main engine was allowed to use.</h2>
              </div>
              <span>{displayedWorkspace.citations.length} cited sources</span>
            </header>
            {displayedWorkspace.citations.length ? (
              <div className="grounded-source-grid">
                {displayedWorkspace.citations.map((citation, index) => (
                  <a
                    key={`${citation.url}-${index}`}
                    href={citation.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span translate="no">{citation.provider}</span>
                    <strong>{citation.title}</strong>
                    <small>observed · {new Date(citation.capturedAt).toLocaleString()}</small>
                  </a>
                ))}
              </div>
            ) : (
              <div className="dossier-studio-unavailable">
                No grounded sources are stored. The prepared Google and Maps
                links still work for manual verification; their positions remain not
                measured until you record one.
              </div>
            )}
          </section>

          <section className="observed-competitor-section">
            <header>
              <div>
                <p className="eyebrow">Exact observations</p>
                <h2>Competitor results with a repeatable source.</h2>
              </div>
              <span>{observations.length || competitors.length} records</span>
            </header>
            {observations.length ? (
              <div className="observed-competitor-list">
                {observations.map(({ query, observation }) => (
                  <article key={observation.id}>
                    <span>{observation.positionLabel}</span>
                    <div>
                      <strong>{observation.businessName}</strong>
                      <small>{query.query} · {observation.resultType}</small>
                    </div>
                    <a href={observation.resultUrl} target="_blank" rel="noreferrer">
                      Result ↗
                    </a>
                    <a href={observation.sourceUrl} target="_blank" rel="noreferrer">
                      Repeat search ↗
                    </a>
                  </article>
                ))}
              </div>
            ) : (
              <div className="dossier-studio-unavailable">
                Open a prepared query and record the exact visible result, or connect
                DataForSEO for measured positions. AI citations alone are not a rank.
              </div>
            )}
          </section>
        </>
    </div>
  );
}

function DossierView({
  business,
  data,
  act,
  managedReleaseAction,
  generateCampaign,
  generateCampaignImage,
  generateContentRevision,
  reviewContentRevision,
  prepareDelivery,
  deliveryAction,
  prepareProfilePost,
  profilePostAction,
  syncProfileReviews,
  prepareProfileReviewReply,
  profileReviewReplyAction,
  createOutreach,
  outreachAction,
  createAuthorityTarget,
  reviewAuthorityTarget,
  verifyAuthorityPlacement,
  authorityFollowUpAction,
  confirmRegistry,
  runSurgicalWebsiteEvidence,
  runEntityConsistencyEvidence,
  runPerformanceEvidence,
  saveBusinessEconomics,
  refreshBusinessConstraints,
  compileNextBestAction,
  augmentStrategyWithAI,
  refreshConnectorCapabilities,
  saveGrowthPolicySettings,
  evaluatePolicyAuthorization,
  approveCurrentActionPolicy,
  revokeCurrentActionPolicy,
  workflowOperation,
  verificationOperation,
  experimentOperation,
  outcomeLearningOperation,
  outcomeLearning,
  marketMemoryOperation,
  marketMemory,
  monitoringOperation,
  canonicalEvidence,
  runProviderBlueprint,
  generateSearchEvidence,
  recordSearchObservation,
  importGeminiResearch,
  share,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction, taskId?: string) => void;
  managedReleaseAction: (input: ManagedReleaseActionInput) => void;
  generateCampaign: (
    horizonDays?: CampaignHorizonDays,
    startDay?: number,
  ) => void;
  generateCampaignImage: (campaignId: string, articleKey: string) => void;
  generateContentRevision: (contentItemId: string) => void;
  reviewContentRevision: (
    contentRevisionId: string,
    action: "approve" | "reject",
  ) => void;
  prepareDelivery: (contentItemId: string) => void;
  deliveryAction: (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish-draft",
  ) => void;
  prepareProfilePost: (input: Record<string, string>) => void;
  profilePostAction: (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish",
  ) => void;
  syncProfileReviews: () => void;
  prepareProfileReviewReply: (input: Record<string, string>) => void;
  profileReviewReplyAction: (
    profileReviewId: string,
    action: "approve" | "reject" | "publish",
  ) => void;
  createOutreach: (input: Record<string, string>) => void;
  outreachAction: (
    outreachDraftId: string,
    action: "approve" | "reject" | "mark-sent-manual",
  ) => void;
  createAuthorityTarget: (input: Record<string, string>) => void;
  reviewAuthorityTarget: (
    authorityTargetId: string,
    action: "qualify" | "reject",
    qualification: Record<string, boolean>,
    note: string,
  ) => void;
  verifyAuthorityPlacement: (input: Record<string, string>) => void;
  authorityFollowUpAction: (
    followUpId: string,
    action: "mark-sent-manual" | "skip",
  ) => void;
  confirmRegistry: (input: Record<string, string>) => void;
  runSurgicalWebsiteEvidence: () => void;
  runEntityConsistencyEvidence: () => void;
  runPerformanceEvidence: () => void;
  saveBusinessEconomics: (input: Record<string, unknown>) => void;
  refreshBusinessConstraints: () => void;
  compileNextBestAction: () => void;
  augmentStrategyWithAI: () => void;
  refreshConnectorCapabilities: () => void;
  saveGrowthPolicySettings: (input: Record<string, unknown>) => void;
  evaluatePolicyAuthorization: () => void;
  approveCurrentActionPolicy: (note?: string) => void;
  revokeCurrentActionPolicy: (note?: string) => void;
  workflowOperation: (operation: "enqueue-current" | "execute-once" | "resume" | "complete-human" | "cancel" | "request-rollback", input?: { workflowId?: string; note?: string; reconciled?: boolean }) => void;
  verificationOperation: (operation: "verify-workflow" | "measure-receipt", input?: { workflowId?: string; receiptId?: string }) => void;
  experimentOperation: (operation: "create-from-receipt" | "evaluate", input?: { experimentId?: string; receiptId?: string; hypothesis?: string; sampleMetric?: string; aggregation?: "count" | "rate"; goalDirection?: "increase" | "decrease"; decisionRule?: Record<string, number | null> }) => void;
  outcomeLearningOperation: (operation: "save-policy" | "record-experiment" | "rebuild-statistics" | "compile-playbook", input?: { experimentId?: string; actionId?: string; contributeAnonymizedOutcomes?: boolean }) => void;
  outcomeLearning: OutcomeLearningState | null;
  marketMemoryOperation: (operation: "get" | "refresh") => void;
  marketMemory: MarketMemoryState | null;
  monitoringOperation: (operation: "run-now" | "save-profile", input?: { profile?: Record<string, unknown> }) => void;
  canonicalEvidence: { claims: Array<{ id: string; field: string; valueText: string; valueJson: string; provider: string; provenance: string; qualityState: string; confidence: number; observedAt: string; scopeJson: string }>; resolved?: Record<string, unknown>; twin?: Record<string, unknown> | null } | null;
  runProviderBlueprint: (
    profile: "credit-saver" | "complete",
    budgetLimitUsd: number,
  ) => void;
  generateSearchEvidence: () => void;
  recordSearchObservation: (input: Record<string, string>) => void;
  importGeminiResearch: (input: { reportText: string; sourceUrls: string }) => void;
  share: () => void;
  busy: string;
}) {
  const [section, setSection] = useState<
    | "control"
    | "overview"
    | "blueprint"
    | "evidence"
    | "market"
    | "search-proof"
    | "plan"
    | "implementation"
    | "strategy"
    | "website"
    | "campaign"
    | "authority"
    | "delivery"
  >("control");
  const [evidenceFocusId, setEvidenceFocusId] = useState("");
  const openEvidence = (claimId: string) => {
    if (!claimId) return;
    setEvidenceFocusId(claimId);
    setSection("evidence");
    window.setTimeout(() => document.getElementById(`evidence-${claimId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  };
  const [providerProfile, setProviderProfile] = useState<
    "credit-saver" | "complete"
  >("credit-saver");
  const [blueprintMode, setBlueprintMode] = useState<"guidance" | "assisted" | "governed">("assisted");
  const [providerBudget, setProviderBudget] = useState("0.20");
  const [policyApprovalNote, setPolicyApprovalNote] = useState("");
  const [workflowOperatorNote, setWorkflowOperatorNote] = useState("");
  const [workflowReconciled, setWorkflowReconciled] = useState(false);
  const [experimentHypothesis, setExperimentHypothesis] = useState("");
  const [experimentAggregation, setExperimentAggregation] = useState<"count" | "rate">("rate");
  const [experimentGoalDirection, setExperimentGoalDirection] = useState<"increase" | "decrease">("increase");
  const [experimentSampleMetric, setExperimentSampleMetric] = useState("");
  const [experimentMinimumSample, setExperimentMinimumSample] = useState("20");
  const [experimentMinimumAbsolute, setExperimentMinimumAbsolute] = useState("1");
  const [experimentMinimumRelative, setExperimentMinimumRelative] = useState("10");
  const [experimentNeutralAbsolute, setExperimentNeutralAbsolute] = useState("0.5");
  const [experimentNeutralRelative, setExperimentNeutralRelative] = useState("5");
  const dossier = useMemo(
    () => buildDossierPresentation(business, data),
    [business, data],
  );
  const growthBlueprint = useMemo(() => {
    const twin = canonicalEvidence?.twin || {};
    const strategy = recordObject(twin, "strategy");
    const rawOpportunities = Array.isArray(strategy.opportunities)
      ? strategy.opportunities
      : [];
    const canonicalActions = rawOpportunities.flatMap((raw: unknown) => {
      const opportunity = raw && typeof raw === "object" && !Array.isArray(raw)
        ? raw as Record<string, unknown>
        : {};
      const action = recordObject(opportunity, "action");
      const actionId = String(action.id || "");
      if (!actionId) return [];
      return [{
        id: actionId,
        compilerRunId: String(strategy.runId || ""),
        opportunityId: String(opportunity.id || ""),
        actionType: String(action.actionType || ""),
        target: String(action.target || ""),
        objective: String(action.objective || opportunity.objective || opportunity.title || ""),
        reason: String(action.reason || opportunity.reason || opportunity.problem || ""),
        evidenceClaimIds: Array.isArray(action.evidenceClaimIds) ? action.evidenceClaimIds.map(String) : [],
        confidence: Number(action.confidence || 0),
        dependencies: Array.isArray(action.dependencies) ? action.dependencies.map(String) : [],
        status: String(action.status || "ready"),
        priorityScore: Number(opportunity.priorityScore || 0),
      }];
    });
    return compileUnifiedGrowthBlueprint({
      business,
      dossier,
      authorityTargets: data.authorityTargets,
      evidenceClaims: (canonicalEvidence?.claims || []).map((claim) => ({
        claimId: claim.id,
        field: claim.field,
        value: claim.valueText || claim.valueJson || "",
        provider: claim.provider,
        sourceUrl: "",
        observedAt: claim.observedAt,
        confidence: claim.confidence,
        provenance: claim.provenance,
        qualityState: claim.qualityState,
      })),
      canonicalTwin: canonicalEvidence?.twin || null,
      canonicalActions,
      canonicalActionContext: strategy.runId ? { compilerRunId: String(strategy.runId), nextBestActionId: String(recordObject(strategy, "nextBestAction").id || "") } : undefined,
    });
  }, [business, dossier, data.authorityTargets, canonicalEvidence]);
  const guidedSetup = useMemo(
    () => compileGuidedGrowthSetup({
      business,
      blueprint: growthBlueprint,
      dossier,
      providerConnections: data.providerConnections.filter((row) => row.businessId === business.id),
      connectionChecks: data.connectionChecks.filter((row) => !row.businessId || row.businessId === business.id),
      providerMeasurements: data.providerMeasurements.filter((row) => row.businessId === business.id),
      aiRouter: data.aiRouter,
      activity: data.activity,
    }),
    [business, growthBlueprint, dossier, data.providerConnections, data.connectionChecks, data.providerMeasurements, data.aiRouter, data.activity],
  );
  const growthControl = useMemo(
    () => compileUnifiedGrowthControlCenter({
      business,
      blueprint: growthBlueprint,
      guidedSetup,
      activity: data.activity,
      evidence: (canonicalEvidence?.claims || []).map((claim) => ({
        claimId: claim.id, field: claim.field, value: claim.valueText || claim.valueJson || "", provider: claim.provider, sourceUrl: "", observedAt: claim.observedAt,
      })),
    }),
    [business, growthBlueprint, guidedSetup, data.activity, canonicalEvidence],
  );
  const done = dossier.commands.filter((task) => task.status === "done").length;
  const canonicalSearch = (canonicalEvidence?.twin as {
    search?: {
      property?: string;
      periodStart?: string;
      periodEnd?: string;
      searchType?: string;
      clicks?: number | null;
      impressions?: number | null;
      ctr?: number | null;
      averagePosition?: number | null;
      detailCoverage?: {
        queryCount?: number;
        pageCount?: number;
        deviceCount?: number;
        countryCount?: number;
        queryPageCount?: number;
        mode?: string;
      } | null;
    };
  } | null)?.search || null;
  const canonicalPerformance = (canonicalEvidence?.twin as {
    performance?: {
      lab?: {
        status?: string;
        measurementType?: string;
        strategy?: string;
        url?: string;
        lighthouseVersion?: string;
        measuredAt?: string;
        mobileScore?: number | null;
        lcpMs?: number | null;
        tbtMs?: number | null;
        cls?: number | null;
        fcpMs?: number | null;
        speedIndexMs?: number | null;
      };
      field?: {
        preferredGranularity?: "url" | "origin" | "none";
        url?: {
          status?: string; identifier?: string; formFactor?: string;
          collectionPeriodStart?: string; collectionPeriodEnd?: string;
          lcpP75Ms?: number | null; inpP75Ms?: number | null; clsP75?: number | null;
          coreWebVitals?: { lcp?: string; inp?: string; cls?: string; passes?: boolean | null } | null;
        };
        origin?: {
          status?: string; identifier?: string; formFactor?: string;
          collectionPeriodStart?: string; collectionPeriodEnd?: string;
          lcpP75Ms?: number | null; inpP75Ms?: number | null; clsP75?: number | null;
          coreWebVitals?: { lcp?: string; inp?: string; cls?: string; passes?: boolean | null } | null;
        };
      };
      boundary?: string;
    };
  } | null)?.performance || null;
  const canonicalExternal = (canonicalEvidence?.twin as {
    external?: {
      run?: {
        profile?: string;
        targetDomain?: string;
        market?: string;
        query?: string;
        primarySerpProvider?: string;
        totalCostUsd?: number;
        budgetLimitUsd?: number;
        requestCount?: number;
        measuredDatasetIds?: string[];
        missingDatasetIds?: string[];
      } | null;
      serp?: {
        query?: string;
        location?: string;
        language?: string;
        device?: string;
        snapshotAt?: string;
        targetFound?: boolean | null;
        targetPosition?: number | null;
        resultWindow?: number | null;
      };
      keywords?: {
        databaseKeywordCount?: number | null;
        returnedKeywords?: number | null;
        returnedSampleSearchVolume?: number | null;
        snapshotAt?: string;
      };
      authority?: {
        providerRank?: number | null;
        backlinks?: number | null;
        referringDomains?: number | null;
        brokenBacklinks?: number | null;
        newBacklinks30d?: number | null;
        lostBacklinks30d?: number | null;
        snapshotAt?: string;
      };
      onPageVerification?: {
        statusCode?: number | null;
        providerScore?: number | null;
        failedCheckCount?: number | null;
        url?: string;
        snapshotAt?: string;
      };
    };
  } | null)?.external || null;
  const canonicalEconomics = (canonicalEvidence?.twin as {
    economics?: {
      profile?: {
        updatedAt?: string; currency?: string; averageTransactionValue?: number | null; grossProfitPerSale?: number | null;
        leadToSaleRate?: number | null; visitorToLeadRate?: number | null; phoneCallCloseRate?: number | null; bookingCloseRate?: number | null;
        repeatPurchaseRate?: number | null; repeatPurchaseValue?: number | null; customerLifetimeValue?: number | null; currentWeeklyLeads?: number | null;
        weeklyLeadCapacity?: number | null; monthlyMarketingBudget?: number | null; geographicRadiusKm?: number | null; highestMarginServices?: string[];
        priorityServices?: string[]; undesirableServices?: string[]; seasonality?: string; growthObjective?: string;
        targets?: { organicAveragePosition?: number | null; organicCtr?: number | null; visitorToLeadRate?: number | null; phoneCallCloseRate?: number | null; bookingCloseRate?: number | null; leadToSaleRate?: number | null; repeatPurchaseRate?: number | null };
      } | null;
      scenarios?: Array<{ id?: string; label?: string; value?: number; unit?: "currency" | "rate" | "count"; currency?: string; formula?: string; basis?: string; evidenceClaimIds?: string[]; inputProvenance?: string[] }>;
      currency?: string; boundary?: string;
    };
  } | null)?.economics || null;
  const canonicalConstraints = (canonicalEvidence?.twin as {
    constraints?: {
      generatedAt?: string; sufficientlyEvidencedStages?: number; coveragePercent?: number;
      primaryBottleneck?: { id?: string; label?: string; score?: number | null; note?: string } | null;
      primaryBottleneckReason?: string;
      stages?: Array<{ id?: string; label?: string; status?: "sufficient" | "partial" | "unknown"; score?: number | null; current?: number | null; target?: number | null; unit?: string; formula?: string; note?: string; evidenceClaimIds?: string[]; providers?: string[] }>;
      boundary?: string;
    };
  } | null)?.constraints || null;

  const canonicalStrategy = (canonicalEvidence?.twin as {
    strategy?: {
      runId?: string; generatedAt?: string; opportunityCount?: number; nextBestOpportunityId?: string;
      nextBestAction?: { id?: string; actionType?: string; target?: string; objective?: string; reason?: string; confidence?: number; risk?: number; effort?: number; evidenceClaimIds?: string[]; implementation?: Record<string, unknown>; cost?: Record<string, unknown>; verificationPlan?: Record<string, unknown>; measurementPlan?: Record<string, unknown>; rollback?: Record<string, unknown>; reversible?: boolean; executionConnector?: string; status?: string } | null;
      opportunities?: Array<{ id?: string; ruleId?: string; category?: string; title?: string; objective?: string; problem?: string; reason?: string; componentCoveragePercent?: number; opportunityScore?: number; executionModifier?: number; priorityScore?: number; expectedValue?: { low?: number | null; high?: number | null; currency?: string; basis?: string; period?: string; formula?: string; scenarioKind?: string }; evidenceProviders?: string[]; action?: { id?: string; actionType?: string; target?: string; confidence?: number; risk?: number; effort?: number; status?: string } }>;
      aiAugmentation?: { actionId?: string; opportunityId?: string; provider?: string; model?: string; role?: string; promptVersion?: string; evidencePacketHash?: string; actionContractHash?: string; augmentation?: { executiveExplanation?: string; implementationSteps?: Array<{ order?: number; title?: string; instruction?: string; basis?: string; evidenceIds?: string[]; humanApprovalRequired?: boolean }>; draftArtifacts?: Array<{ kind?: string; title?: string; content?: string; draftOnly?: boolean; evidenceIds?: string[] }>; assumptions?: Array<{ statement?: string; verificationState?: string; evidenceIds?: string[] }>; questionsForHuman?: string[]; warnings?: string[] }; validation?: { protectedActionFieldsUnchanged?: boolean; evidenceReferencesLocked?: boolean; executionAttempted?: boolean; canonicalEvidenceMutated?: boolean }; boundary?: string; observedAt?: string; provenance?: string; qualityState?: string } | null;
      boundary?: string; legacyBoundary?: string; missingEvidence?: string[];
    };
  } | null)?.strategy || null;
  const aiAugmentation = canonicalStrategy?.aiAugmentation || null;

  const canonicalConnectors = (canonicalEvidence?.twin as {
    connectors?: {
      runId?: string;
      generatedAt?: string;
      frameworkVersion?: string;
      nextBestActionId?: string;
      nextBestActionType?: string;
      currentStrategyActionId?: string;
      staleForCurrentAction?: boolean;
      counts?: { ready?: number; degraded?: number; notConfigured?: number; manualOnly?: number; directReadyMatches?: number; partialMatches?: number } | null;
      states?: Array<{
        id?: string; label?: string; kind?: string; health?: string; configured?: boolean; executionMode?: string; frameworkExecutionEnabled?: boolean;
        capabilities?: Array<{ id?: string; label?: string; mode?: string; actionTypes?: string[]; description?: string; externalEffect?: boolean; approvalRequired?: boolean; reversible?: boolean }>;
        blockers?: string[]; evidence?: string[]; boundary?: string;
      }>;
      actionMatches?: Array<{
        actionId?: string; actionType?: string; connectorId?: string; connectorLabel?: string; capabilityIds?: string[]; state?: string;
        frameworkExecutionEnabled?: boolean; automationReady?: boolean; blockers?: string[]; reason?: string;
      }>;
      boundary?: string;
      evidenceClaimIds?: string[];
    };
  } | null)?.connectors || null;

  const canonicalPolicy = (canonicalEvidence?.twin as {
    policy?: {
      policyId?: string;
      profile?: {
        autonomyLevel?: number;
        maxMonthlySpend?: number | null;
        currency?: string;
        maxRiskForAutomaticExecution?: number;
        minConfidenceForAutomaticExecution?: number;
        requireReversibleForAutomaticExecution?: boolean;
        externalEffectsRequireApproval?: boolean;
        unknownCostBlocksAutomaticExecution?: boolean;
        forbiddenActionTypes?: string[];
        protectedTargets?: string[];
        updatedBy?: string;
        updatedAt?: string;
      };
      currentStrategyActionId?: string;
      currentConnectorRunId?: string;
      staleForCurrentAction?: boolean;
      authorization?: {
        runId?: string; actionId?: string; actionType?: string; actionContractHash?: string; connectorRunId?: string;
        connectorId?: string; connectorLabel?: string; connectorMatchState?: string; approvalId?: string; approvalStatus?: string;
        state?: string; autonomyLevel?: number; autonomyLabel?: string; futureAutomaticEligibility?: boolean; frameworkExecutionEnabled?: boolean;
        gates?: Array<{ id?: string; label?: string; state?: string; hardBlock?: boolean; note?: string }>;
        blockers?: string[]; reasons?: string[]; boundary?: string;
      } | null;
      approval?: { id?: string; decision?: string; actionId?: string; actionContractHash?: string; actor?: string; note?: string; updatedAt?: string } | null;
      frameworkExecutionEnabled?: boolean;
      boundary?: string;
      evidenceClaimIds?: string[];
    };
  } | null)?.policy || null;

  const canonicalExecution = (canonicalEvidence?.twin as {
    execution?: {
      workflowId?: string;
      currentStrategyActionId?: string;
      staleForCurrentAction?: boolean;
      state?: string;
      authorizationRunId?: string;
      authorizationSnapshotHash?: string;
      connectorId?: string;
      orchestration?: {
        id?: string; workflowId?: string; mode?: "cloudflare-native" | "d1-fallback"; status?: string;
        nativeInstanceId?: string; coordinatorKey?: string; queueAttemptCount?: number; workflowInstanceId?: string;
        lastError?: string; startedAt?: string | null; completedAt?: string | null; updatedAt?: string; boundary?: string;
      } | null;
      verificationRequired?: boolean;
      boundary?: string;
      workflow?: {
        id?: string; actionId?: string; actionType?: string; state?: string; desiredState?: string; connectorId?: string;
        retrySafety?: string; attemptCount?: number; maxAttempts?: number; waitingReason?: string; reconciliationRequired?: boolean;
        lastError?: string; authorizationRunId?: string; authorizationSnapshotHash?: string; actionContractHash?: string;
        actionSnapshot?: { implementation?: Record<string, unknown>; rollback?: Record<string, unknown> };
        input?: Record<string, unknown>;
        correlationId?: string; createdAt?: string; updatedAt?: string; completedAt?: string | null;
      } | null;
      events?: Array<{ sequence?: number; eventType?: string; fromState?: string; toState?: string; actor?: string; note?: string; createdAt?: string }>;
      evidenceClaimIds?: string[];
    };
  } | null)?.execution || null;

  const canonicalVerification = (canonicalEvidence?.twin as {
    verification?: {
      receiptId?: string; workflowId?: string; actionId?: string; status?: string; verifierType?: string; checkedAt?: string | null;
      implementationPostconditionVerified?: boolean; staleForCurrentWorkflow?: boolean; boundary?: string; evidenceClaimIds?: string[];
      precondition?: Record<string, unknown> | null; expectedPostcondition?: Record<string, unknown> | null; observedPostcondition?: Record<string, unknown> | null;
      checks?: Array<{ id?: string; label?: string; state?: string; required?: boolean; expected?: unknown; observed?: unknown; note?: string }>;
      measurement?: { status?: string; method?: string; immediate?: string; delayed?: string; causality?: string; implementationPostconditionStatus?: string; checkedAt?: string; earliestMeasureAt?: string; baseline?: Record<string, number>; outcome?: Record<string, number>; direction?: string; metricNames?: string[]; primaryMetric?: string; baselineWindow?: { start?: string; end?: string }; outcomeWindow?: { start?: string; end?: string } } | null;
    };
  } | null)?.verification || null;

  const canonicalExperiment = (canonicalEvidence?.twin as {
    experiment?: {
      id?: string; experimentId?: string; workflowId?: string; actionId?: string; verificationReceiptId?: string;
      status?: string; outcome?: string; hypothesis?: string; primaryMetric?: string; sampleMetric?: string; aggregation?: string;
      goalDirection?: string; baselineWindow?: { start?: string; end?: string }; outcomeWindow?: { start?: string; end?: string };
      decisionRule?: { minimumSamplePerWindow?: number; minimumAbsoluteChange?: number; minimumRelativeChange?: number | null; neutralBandAbsolute?: number; neutralBandRelative?: number | null };
      result?: { baselineValue?: number | null; outcomeValue?: number | null; baselineSampleSize?: number; outcomeSampleSize?: number; absoluteDelta?: number | null; relativeDelta?: number | null; reasons?: string[]; attribution?: string; overlapWorkflowIds?: string[] };
      baselineObservation?: { id?: string; observationHash?: string; metricValues?: Record<string, number>; primaryValue?: number | null; sampleSize?: number; unit?: string; observedAt?: string } | null;
      outcomeObservation?: { id?: string; observationHash?: string; metricValues?: Record<string, number>; primaryValue?: number | null; sampleSize?: number; unit?: string; observedAt?: string } | null;
      overlapWorkflowIds?: string[]; evaluatedAt?: string | null; staleForCurrentWorkflow?: boolean; boundary?: string;
    };
  } | null)?.experiment || null;
  const experimentMetricNames = canonicalVerification?.measurement?.metricNames || [];
  const experimentPrimaryMetric = canonicalVerification?.measurement?.primaryMetric || experimentMetricNames[0] || "";
  const resolvedExperimentSampleMetric = experimentSampleMetric || (experimentMetricNames.includes("page_view") ? "page_view" : experimentMetricNames.find((name) => name !== experimentPrimaryMetric) || experimentPrimaryMetric);
  const defaultExperimentHypothesis = `After ${canonicalStrategy?.nextBestAction?.actionType || canonicalExecution?.workflow?.actionType || "the verified action"}, ${experimentPrimaryMetric || "the primary metric"} will ${experimentGoalDirection} during the locked outcome window compared with the locked baseline window.`;

  const canonicalLearning = (canonicalEvidence?.twin as {
    learning?: {
      engineVersion?: string;
      record?: NonNullable<OutcomeLearningState["privateRecords"]>[number];
      recordId?: string;
      experimentId?: string;
      actionId?: string;
      recordStaleForCurrentExperiment?: boolean;
      recommendation?: NonNullable<OutcomeLearningState["recommendations"]>[number];
      recommendationId?: string;
      recommendationStaleForCurrentAction?: boolean;
      boundary?: string;
      evidenceClaimIds?: string[];
    };
  } | null)?.learning || null;
  const privateOutcomeRecords = outcomeLearning?.privateRecords || [];
  const eligibleOutcomePatterns = outcomeLearning?.eligiblePatterns || [];
  const outcomePlaybookRecommendations = outcomeLearning?.recommendations || [];
  const marketMemoryProjection = marketMemory?.memory || null;
  const recurringMarketSignals = marketMemoryProjection?.localHistory?.recurringSignals || [];
  const marketCategoryPatterns = marketMemoryProjection?.categoryMemory?.patterns || [];
  const marketPrivateActionPatterns = marketMemoryProjection?.privateLearning?.actionPatterns || [];
  const currentLearningRecord = canonicalLearning?.record || privateOutcomeRecords.find((item) => item.experimentId === canonicalExperiment?.experimentId) || null;
  const currentPlaybookRecommendation = canonicalLearning?.recommendation || outcomePlaybookRecommendations.find((item) => item.actionId === canonicalStrategy?.nextBestAction?.id) || null;

  const canonicalMonitoring = (canonicalEvidence?.twin as {
    monitoring?: {
      runId?: string; profileId?: string; previousRunId?: string; snapshotHash?: string; sources?: string[];
      profile?: { enabled?: boolean; cadenceHours?: number; paidExternalEnabled?: boolean; continuousAutopilotEnabled?: boolean; thresholds?: Record<string, number> } | null;
      pointCount?: number; changeCount?: number; regressionCount?: number; recoveryCount?: number; criticalCount?: number; highCount?: number;
      baseline?: boolean; verificationRegressed?: boolean; requiresStrategyRecompile?: boolean; requiresPolicyReevaluation?: boolean;
      refresh?: Record<string, { status?: string; error?: string; reason?: string } | unknown>;
      changes?: Array<{ id?: string; source?: string; field?: string; changeType?: string; severity?: string; previousValue?: unknown; currentValue?: unknown; invalidatesVerification?: boolean; requiresStrategyRecompile?: boolean; requiresPolicyReevaluation?: boolean; note?: string }>;
      autopilot?: { status?: string; decision?: string; policyDecision?: string; executionDisposition?: string; workflowId?: string; dispatchId?: string; note?: string; engineVersion?: string; boundary?: string } | null;
      boundary?: string; evidenceClaimIds?: string[];
    };
  } | null)?.monitoring || null;

  const policyNumber = (value: FormDataEntryValue | null) => {
    const text = String(value || "").trim();
    if (!text) return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  };
  const policyList = (value: FormDataEntryValue | null) =>
    Array.from(new Set(String(value || "").split(/[\n,]+/).map((item) => item.trim()).filter(Boolean)));

  const canonicalNextOpportunity = canonicalStrategy?.nextBestOpportunityId
    ? canonicalStrategy.opportunities?.find((item) => item.id === canonicalStrategy.nextBestOpportunityId) || null
    : null;

  const economicsProfile = canonicalEconomics?.profile || null;
  const economicsPercent = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : String(Math.round(Number(value) * 10_000) / 100);
  const economicsNumber = (value: FormDataEntryValue | null) => {
    const text = String(value || "").trim();
    if (!text) return null;
    const number = Number(text);
    return Number.isFinite(number) ? number : null;
  };
  const economicsRate = (value: FormDataEntryValue | null) => {
    const number = economicsNumber(value);
    return number === null ? null : Math.max(0, Math.min(100, number)) / 100;
  };

  const canonicalEntity = (canonicalEvidence?.twin as {
    entity?: {
      runId?: string;
      generatedAt?: string;
      counts?: { MATCH?: number; MISMATCH?: number; MISSING?: number; UNKNOWN?: number } | null;
      comparisons?: Array<{
        id?: string;
        dimension?: string;
        status?: "MATCH" | "MISMATCH" | "MISSING" | "UNKNOWN";
        left?: { label?: string; values?: unknown[]; providers?: string[]; claimIds?: string[] };
        right?: { label?: string; values?: unknown[]; providers?: string[]; claimIds?: string[] };
        normalization?: string;
        note?: string;
        evidenceClaimIds?: string[];
      }>;
      boundary?: string;
    };
  } | null)?.entity || null;

  return (
    <>
    <UnifiedDossier businessId={business.id} />
    <details className="ud-chapter"><summary>Advanced implementation controls</summary>
    <section className="dossier-studio" aria-label="Advanced dossier implementation tools">
      <header className="dossier-studio-cover">
        <div>
          <p className="eyebrow">Advanced implementation tools · compatibility panels</p>
          <h1>{dossier.identity.name}</h1>
          <p className="dossier-studio-identity">
            {dossier.identity.category} · {dossier.identity.market}
          </p>
          <div className="dossier-studio-goal">
            <span>Primary growth decision</span>
            <strong>{dossier.identity.primaryGoal}</strong>
          </div>
          <div className="button-row">
            <button
              className="button primary"
              onClick={share}
              disabled={Boolean(busy)}
            >
              Share client dossier
            </button>
            <a
              className="button secondary"
              href={LOCAL_PRODUCT_DOWNLOAD_URL}
            >
              Download unified Growth OS
            </a>
            <button
              type="button"
              className="button secondary"
              onClick={() => window.print()}
            >
              Print / save PDF
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                const exportPayload = {
                  schemaVersion: dossier.schemaVersion,
                  metadata: dossier.metadata,
                  identity: dossier.identity,
                  scores: dossier.scores,
                  preflight: dossier.preflight,
                  pages: dossier.pages,
                  contacts: dossier.contacts,
                  registry: dossier.registry,
                  providerEvidence: dossier.providerEvidence,
                  searchEvidence: dossier.searchEvidence,
                  competitors: dossier.competitors,
                  findings: dossier.findings,
                  commands: dossier.commands,
                  missingEvidence: dossier.missingEvidence,
                  growthBlueprint,
                };
                const blob = new Blob(
                  [JSON.stringify(exportPayload, null, 2)],
                  { type: "application/json" },
                );
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.target = "_blank"; link.rel = "noopener noreferrer"; link.download = `${business.name
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, "-")
                  .replace(/^-|-$/g, "") || "growth-os"}-evidence-v${dossier.metadata.revision}.json`;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              }}
            >
              Download evidence JSON
            </button>
          </div>
        </div>
        <aside>
          <span>Execution progress</span>
          <strong>
            {done}/{dossier.commands.length}
          </strong>
          <small>growth commands completed</small>
          <i>
            v{dossier.metadata.revision || "—"} · {dossier.metadata.coveragePercent}%
            coverage · {dossier.metadata.confidence} confidence
          </i>
        </aside>
      </header>

      <div className="dossier-studio-scores">
        {dossier.scores.map((score) => (
          <ScoreRing
            key={score.key}
            value={score.value}
            label={score.label}
            state={score.evidenceState}
          />
        ))}
      </div>

      <section className="dossier-studio-summary">
        <div>
          <p className="eyebrow">Executive summary</p>
          <h2>{dossier.headline}</h2>
          <p>{dossier.executiveSummary}</p>
        </div>
        <dl>
          <div>
            <dt>Findings</dt>
            <dd>{dossier.findings.length}</dd>
          </div>
          <div>
            <dt>Open commands</dt>
            <dd>{dossier.commands.length - done}</dd>
          </div>
          <div>
            <dt>Evidence records</dt>
            <dd>{dossier.evidence.length}</dd>
          </div>
        </dl>
      </section>

      <nav className="dossier-studio-tabs dossier-studio-tabs-simple" aria-label="Primary dossier sections">
        {([
          ["control", "Monday Morning"],
          ["blueprint", "Blueprint"],
          ["evidence", "Evidence"],
          ["implementation", "Implement"],
          ["delivery", "Delivery"],
        ] as const).map(([key, label]) => <button key={key} className={section === key ? "active" : ""} onClick={() => setSection(key)}>{label}</button>)}
      </nav>
      <details className="dossier-studio-more-tabs"><summary>More analysis</summary><div>{([
        ["overview", "Overview"], ["market", "Market"], ["search-proof", "Search proof"], ["plan", "Plan"], ["strategy", "Strategy"], ["website", "Website"], ["campaign", "90-day growth"], ["authority", "Authority"],
      ] as const).map(([key, label]) => <button key={key} className={section === key ? "active" : ""} onClick={() => setSection(key)}>{label}</button>)}</div></details>

      {section !== "control" && DOSSIER_SECTION_GUIDES[section] ? (
        <aside className="dossier-interpretation-guide" aria-label="How to read this dossier section">
          <div><span>What this answers</span><p>{DOSSIER_SECTION_GUIDES[section].answers}</p></div>
          <div><span>How to interpret</span><p>{DOSSIER_SECTION_GUIDES[section].interpret}</p></div>
          <div><span>What to do next</span><p>{DOSSIER_SECTION_GUIDES[section].next}</p></div>
        </aside>
      ) : null}

      {dossier.searchEvidence && (
        <section className="dossier-search-proof-print">
          <p className="eyebrow">Repeatable search proof</p>
          <h2>Queries the client can verify in Google</h2>
          <p>{dossier.searchEvidence.summary}</p>
          <div>
            {dossier.searchEvidence.queries.slice(0, 12).map((query) => (
              <article key={query.id}>
                <span>{query.intent} · {query.language}</span>
                <strong>{query.query}</strong>
                <small>
                  {query.observations.length
                    ? `${query.observations.length} exact observation${query.observations.length === 1 ? "" : "s"}`
                    : "Position not measured"}
                </small>
              </article>
            ))}
          </div>
          <footer>{dossier.searchEvidence.evidenceBoundary}</footer>
        </section>
      )}

      {dossier.providerEvidence && (
        <section className="dossier-provider-proof-print">
          <p className="eyebrow">Locked provider evidence</p>
          <h2>External datasets the AI was allowed to interpret</h2>
          <p>
            {dossier.providerEvidence.measuredDatasetIds.length}/
            {dossier.providerEvidence.datasetOrder.length} datasets measured ·{" "}
            {dossier.providerEvidence.profile} · reported API cost $ 
            {dossier.providerEvidence.totalCostUsd.toFixed(4)}
          </p>
          <div>
            {dossier.providerEvidence.datasets.map((dataset) => (
              <article key={dataset.id}>
                <span>{dataset.providerLabel} · {dataset.status}</span>
                <strong>{dataset.label}</strong>
                <small>
                  {dataset.status === "measured"
                    ? Object.entries(dataset.metrics)
                        .slice(0, 4)
                        .map(([key, value]) => `${key}: ${String(value)}`)
                        .join(" · ") || `${dataset.itemCount} rows`
                    : dataset.note}
                </small>
              </article>
            ))}
          </div>
          <footer>{dossier.providerEvidence.acquisitionBoundary}</footer>
        </section>
      )}

      {section === "overview" && (
        <div className="dossier-studio-grid">
          <article className="dossier-studio-block maps-profile-facts">
            <p className="eyebrow">Google Maps profile · observed</p>
            <h2>Business profile facts</h2>
            <dl>
              <div><dt>Address</dt><dd>{dossier.identity.address || "Not exposed"}</dd></div>
              <div><dt>Phone</dt><dd>{dossier.identity.phone || "Not exposed"}</dd></div>
              <div><dt>Working hours</dt><dd>{dossier.identity.hours || "Not exposed"}</dd></div>
              <div><dt>Website on Maps</dt><dd>{dossier.identity.mapsWebsite || "Not exposed"}</dd></div>
              {dossier.identity.suggestedWebsite && (
                <div><dt>Likely website from Google top 3</dt><dd>{dossier.identity.suggestedWebsite}</dd></div>
              )}
              <div><dt>Rating</dt><dd>{dossier.identity.rating ?? "Not exposed"}</dd></div>
              <div><dt>Reviews</dt><dd>{dossier.identity.reviewCount ?? "Not exposed"}</dd></div>
            </dl>
            {dossier.identity.mapsUrl && (
              <a href={dossier.identity.mapsUrl} target="_blank" rel="noreferrer">Open captured Google Maps profile</a>
            )}
          </article>
          <article className="dossier-studio-block money-leaks">
            <p className="eyebrow">Biggest growth leaks</p>
            <h2>What is holding the business back.</h2>
            <div className="dossier-studio-finding-list">
              {dossier.findings.slice(0, 4).map((finding, index) => (
                <article key={finding.id}>
                  <span>0{index + 1}</span>
                  <div>
                    <small>
                      {finding.pillar} · {finding.evidenceState}
                    </small>
                    <h3>{finding.title}</h3>
                    <p>{finding.detail}</p>
                  </div>
                </article>
              ))}
              {!dossier.findings.length && (
                <Empty
                  title="No evidence-led leaks yet"
                  copy="Run the guided scan to create the diagnosis."
                />
              )}
            </div>
          </article>
          <article className="dossier-studio-block next-move">
            <p className="eyebrow">{canonicalStrategy?.nextBestAction ? "Canonical Next Best Action · v9.43" : "Legacy next move"}</p>
            <h2>{canonicalNextOpportunity?.title || dossier.commands[0]?.title || "Compile the first evidence-backed action"}</h2>
            <p>
              {canonicalStrategy?.nextBestAction?.reason || dossier.commands[0]?.rationale ||
                "Capture the business evidence, then compile Next Best Action. No generic recommendation is substituted when the evidence gate is not met."}
            </p>
            {canonicalStrategy?.nextBestAction ? (
              <div><span>Evidence</span><b>{canonicalStrategy.nextBestAction.confidence == null ? "—" : `${Number(canonicalStrategy.nextBestAction.confidence).toFixed(1)}% confidence`}</b></div>
            ) : null}
            <div>
              <span>Strategy</span>
              <b>{dossier.delivery.strategyStatus}</b>
            </div>
            <div>
              <span>Website</span>
              <b>{dossier.delivery.websiteStatus}</b>
            </div>
            <div>
              <span>Content briefs</span>
              <b>{dossier.delivery.contentCount}</b>
            </div>
            <div>
              <span>Authority prospects</span>
              <b>{dossier.delivery.authorityCount}</b>
            </div>
          </article>
          <article className="dossier-studio-block privacy-analytics-block">
            <div>
              <p className="eyebrow">Growth Analytics · last 30 days</p>
              <h2>First-party measurement after consent.</h2>
              <p>
                No advertising identifier or raw IP address is stored. Events
                begin only after the visitor allows analytics.
              </p>
            </div>
            <dl>
              <div><dt>Page views</dt><dd>{data.analytics.pageViews}</dd></div>
              <div><dt>Sessions</dt><dd>{data.analytics.sessions}</dd></div>
              <div><dt>CTA clicks</dt><dd>{data.analytics.ctaClicks}</dd></div>
              <div><dt>Form submits</dt><dd>{data.analytics.formSubmits}</dd></div>
            </dl>
          </article>
        </div>
      )}


      {section === "control" && (
        <div className="dossier-studio-section growth-control-panel monday-morning-panel">
          <header className="growth-blueprint-hero monday-morning-hero">
            <div>
              <p className="eyebrow">rc.28 · Monday Morning + Market Memory</p>
              <h2>{business.name} · What is wrong, where is the opportunity, and what should happen this week?</h2>
              <p>This is a disposable projection over canonical evidence, Strategy Compiler opportunities and canonical GrowthActions. It does not create a second plan or grant execution authority.</p>
            </div>
            <div className="growth-blueprint-summary-grid">
              <div><strong>{growthBlueprint.mondayMorning.evidenceCoveragePercent}%</strong><span>evidence</span></div>
              <div><strong>{growthBlueprint.mondayMorning.topProblems.length}</strong><span>top problems</span></div>
              <div><strong>{growthBlueprint.mondayMorning.topOpportunities.length}</strong><span>opportunities</span></div>
              <div><strong>{growthBlueprint.mondayMorning.thisWeekActions.length}</strong><span>actions this week</span></div>
            </div>
          </header>

          <div className="monday-morning-columns">
            <section className="monday-morning-block problem">
              <header><div><p className="eyebrow">What is wrong?</p><h2>Top 3 problems</h2></div></header>
              <div className="growth-blueprint-card-grid compact">
                {growthBlueprint.mondayMorning.topProblems.map((item, index) => <article key={item.id}>
                  <header><div><small>#{index + 1} · {item.category} · priority {Math.round(item.priorityScore)}</small><h3>{item.title}</h3></div><i className="truth calculated">CALCULATED</i></header>
                  <p>{item.detail}</p>
                  <footer className="monday-evidence-links">{item.evidenceRefs.slice(0,4).map((ref) => <button key={ref} type="button" onClick={() => openEvidence(ref)}>Evidence {ref}</button>)}</footer>
                </article>)}
                {!growthBlueprint.mondayMorning.topProblems.length ? <div className="dossier-studio-unavailable">No canonical Strategy Compiler problem is available yet. Compile strategy from current evidence first.</div> : null}
              </div>
            </section>

            <section className="monday-morning-block opportunity">
              <header><div><p className="eyebrow">What is the upside?</p><h2>Top 3 opportunities</h2></div></header>
              <div className="growth-blueprint-card-grid compact">
                {growthBlueprint.mondayMorning.topOpportunities.map((item, index) => <article key={item.id}>
                  <header><div><small>#{index + 1} · {item.category} · priority {Math.round(item.priorityScore)}</small><h3>{item.title}</h3></div><i className="truth calculated">CALCULATED</i></header>
                  <p>{item.reason}</p>
                  {item.expectedValue?.basis ? <small>{item.expectedValue.basis}</small> : null}
                  <footer className="monday-evidence-links">{item.evidenceRefs.slice(0,4).map((ref) => <button key={ref} type="button" onClick={() => openEvidence(ref)}>Evidence {ref}</button>)}</footer>
                </article>)}
                {!growthBlueprint.mondayMorning.topOpportunities.length ? <div className="dossier-studio-unavailable">No evidence-qualified opportunity is available yet.</div> : null}
              </div>
            </section>
          </div>

          <section className="growth-blueprint-next monday-morning-actions">
            <header><div><p className="eyebrow">What do I do this week?</p><h2>Up to 5 canonical actions</h2><p>{growthBlueprint.mondayMorning.recommendationGate.boundary}</p></div><span>{growthBlueprint.mondayMorning.thisWeekActions.length}</span></header>
            {growthBlueprint.mondayMorning.thisWeekActions.length ? growthBlueprint.mondayMorning.thisWeekActions.map((action, index) => (
              <article key={action.id} className="growth-blueprint-next-card">
                <span>{index + 1}</span>
                <div>
                  <small>Priority {Math.round(action.priorityScore)} · {action.areaLabel} · {action.evidenceConfidence} evidence · {action.status} · verification {action.verificationState}</small>
                  <h3>{action.title}</h3>
                  <p>{action.why}</p>
                  <div className="action-api-guidance"><strong>Optional precision upgrades</strong><small>{actionApiGuidance(action.areaLabel).join(" · ")}</small><em>Growth OS can collect public evidence without these APIs.</em></div>
                  <b>Canonical GrowthAction {action.canonicalGrowthActionId}{action.verifiedAt ? ` · checked ${new Date(action.verifiedAt).toLocaleString()}` : ""}</b>
                  <footer className="monday-evidence-links">{action.observedEvidenceRefs.slice(0,4).map((ref) => <button key={ref} type="button" onClick={() => openEvidence(ref)}>Evidence {ref}</button>)}</footer>
                </div>
              </article>
            )) : <div className="dossier-studio-unavailable">No action passes L20 yet. A canonical GrowthAction must be ready and cite at least one source-observed evidence claim before it can appear here.</div>}
          </section>

          <section className="monday-morning-movement">
            <div>
              <p className="eyebrow">Movement since last scan</p><h2>Delta history</h2><p>{growthBlueprint.mondayMorning.movement.message}</p>
              {growthBlueprint.mondayMorning.movement.state === "measured-delta" && growthBlueprint.mondayMorning.movement.items.length ? <div className="growth-blueprint-card-grid compact">{growthBlueprint.mondayMorning.movement.items.slice(0,6).map((item) => <article key={item.id}><header><div><small>{item.source} · {item.field}</small><h3>{item.changeType}</h3></div><i className={`truth ${item.changeType === "regression" ? "not-measured" : "calculated"}`}>{item.severity}</i></header><p>{item.note}</p></article>)}</div> : null}
            </div>
            <i className={`truth ${growthBlueprint.mondayMorning.movement.truthClass === "CALCULATED" ? "calculated" : "not-measured"}`}>{growthBlueprint.mondayMorning.movement.truthClass}</i>
          </section>

          <section className="monday-morning-movement">
            <div>
              <p className="eyebrow">Market Memory</p><h2>{String(growthBlueprint.mondayMorning.marketMemory.readiness).replaceAll("-", " ")}</h2><p>{growthBlueprint.mondayMorning.marketMemory.message}</p>
              <small>Local trend: {growthBlueprint.mondayMorning.marketMemory.localTrend} · monitoring runs {growthBlueprint.mondayMorning.marketMemory.monitoringRunCount} · private verified outcomes {growthBlueprint.mondayMorning.marketMemory.privateLearningRecordCount} · eligible category patterns {growthBlueprint.mondayMorning.marketMemory.eligibleCategoryPatternCount}.</small>
              {growthBlueprint.mondayMorning.marketMemory.currentActionMemoryStatus !== "no-memory-match" ? <p><strong>Current action memory:</strong> {growthBlueprint.mondayMorning.marketMemory.currentActionMemoryStatus}{growthBlueprint.mondayMorning.marketMemory.currentActionPatternScore == null ? "" : ` · aggregate pattern ${growthBlueprint.mondayMorning.marketMemory.currentActionPatternScore.toFixed(1)}/100`}</p> : null}
            </div>
            <i className={`truth ${growthBlueprint.mondayMorning.marketMemory.truthClass === "CALCULATED" ? "calculated" : "not-measured"}`}>{growthBlueprint.mondayMorning.marketMemory.truthClass}</i>
          </section>

          <details className="monday-morning-drilldown">
            <summary>Operating flow, setup and manual completion ledger</summary>
            <div className="monday-morning-drilldown-body">
              <section className="growth-control-next"><p className="eyebrow">Operator control</p><h2>{growthControl.next.title}</h2><p>{growthControl.next.detail}</p><span>{growthControl.next.kind}</span></section>
              <section className="growth-control-stages"><header><div><p className="eyebrow">5-step operating flow</p><h2>Scan → Review → Setup → Implement → Re-scan</h2></div></header><div>{growthControl.stages.map((stage) => <article key={stage.key}><div><strong>{stage.label}</strong><p>{stage.detail}</p><small>{stage.next}</small></div><i className={`truth ${stage.status === "complete" ? "observed" : stage.status === "blocked" ? "not-measured" : "calculated"}`}>{stage.status}</i></article>)}</div></section>
              <section className="growth-control-queue"><header><div><p className="eyebrow">Manual completion ledger</p><h2>Highest-value actions with current state</h2></div><span>{growthControl.queue.length}</span></header><div>{growthControl.queue.slice(0,12).map((row) => <article key={row.action.id}><div><small>{row.action.priority} · {row.action.areaLabel}</small><h3>{row.action.title}</h3><p>{row.action.why}</p><b>{row.action.where.join(" · ")}</b></div><i className={`truth ${row.ledger.status === "observed-complete" ? "observed" : row.ledger.status === "blocked" || row.ledger.status === "still-missing" ? "not-measured" : "calculated"}`}>{row.ledger.status}</i></article>)}</div></section>
              <section className="growth-control-setup"><header><div><p className="eyebrow">Data required to reach high-confidence guidance</p><h2>Only connect what the next decision needs</h2></div><span>{guidedSetup.summary.requiredSetupRemaining} required remaining</span></header>{guidedSetup.nextSetupSteps.slice(0,6).map((step) => <article key={step.id}><div><strong>{step.title}</strong><p>{step.why}</p><small>Manual fallback: {step.manualFallback}</small></div><i className={`truth ${step.status === "complete" ? "observed" : step.status === "blocked" ? "not-measured" : "calculated"}`}>{step.status}</i></article>)}</section>
            </div>
          </details>
          <div className="dossier-studio-boundary growth-blueprint-boundary"><strong>L20 recommendation boundary</strong><p>{growthBlueprint.mondayMorning.recommendationGate.boundary}</p><strong>Projection boundary</strong><p>{growthBlueprint.mondayMorning.boundary}</p></div>
        </div>
      )}


      {section === "blueprint" && (
        <div className="dossier-studio-section growth-blueprint-panel">
          <header className="growth-blueprint-hero">
            <div>
              <p className="eyebrow">Phase 10C · unified guided growth blueprint</p>
              <h2>What, where and how to improve next.</h2>
              <p>
                This layer translates the dossier’s observed/measured evidence into exact manual implementation guidance and draft-ready assets. It does not guarantee rankings or mutate the website, DNS, GBP, outreach or any other external system.
              </p>
              <div className="button-row">
                <button type="button" className="button secondary" onClick={() => {
                  const blob = new Blob([JSON.stringify(growthBlueprint, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.target = "_blank"; link.rel = "noopener noreferrer"; link.download = `${business.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "growth-os"}-growth-blueprint-v10c.json`;
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 5000);
                }}>Download Growth Blueprint JSON</button>
              </div>
            </div>
            <div className="growth-blueprint-summary-grid">
              <div><strong>{growthBlueprint.summary.readyActionCount}</strong><span>ready actions</span></div>
              <div><strong>{growthBlueprint.summary.blockedActionCount}</strong><span>need evidence/access</span></div>
              <div><strong>{growthBlueprint.summary.keywordCount}</strong><span>keyword/intents</span></div>
              <div><strong>{growthBlueprint.summary.authorityOpportunityCount}</strong><span>authority candidates</span></div>
            </div>
          </header>

          <div className="growth-blueprint-modebar">
            <div><strong>Working mode</strong><small>{growthBlueprint.modeGuide[blueprintMode]}</small></div>
            <div className="growth-blueprint-modebuttons">
              {(["guidance", "assisted", "governed"] as const).map((mode) => (
                <button key={mode} className={blueprintMode === mode ? "active" : ""} onClick={() => setBlueprintMode(mode)}>{mode}</button>
              ))}
            </div>
          </div>

          <section className="growth-blueprint-setup">
            <header><div><p className="eyebrow">Phase 10D · universal setup navigator</p><h2>Scan → AI review → integrations → assisted completion</h2><p>Works for any selected business. Each integration is optional unless the current Blueprint genuinely needs it; manual completion remains a first-class path.</p></div><span>{guidedSetup.summary.completeLayers}/{guidedSetup.summary.totalLayers} layers complete</span></header>
            <div className="growth-blueprint-setup-next">
              {guidedSetup.nextSetupSteps.map((step, index) => <article key={step.id}>
                <div><small>{index + 1} · {step.layerLabel} · {step.status}</small><h3>{step.title}</h3><p>{step.why}</p></div>
                <details><summary>Phone setup steps</summary><ol>{step.phoneSteps.map((item) => <li key={item}>{item}</li>)}</ol></details>
                <details><summary>What this unlocks</summary><ul>{step.whatItUnlocks.map((item) => <li key={item}>{item}</li>)}</ul></details>
                {step.blockers.length ? <div className="growth-blueprint-blockers"><strong>Blockers</strong><ul>{step.blockers.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
                <p className="growth-blueprint-fallback"><strong>Manual fallback:</strong> {step.manualFallback}</p>
              </article>)}
            </div>
            <div className="growth-blueprint-setup-layers">
              {guidedSetup.layers.map((layer) => <article key={layer.key}><div><strong>{layer.label}</strong><small>{layer.reason}</small></div><i className={`truth ${layer.status === "complete" ? "observed" : layer.status === "blocked" ? "not-measured" : "calculated"}`}>{layer.status}</i></article>)}
            </div>
            <p className="growth-blueprint-boundary">{guidedSetup.aiReviewOverlay.rule}</p>
          </section>

          <section className="growth-blueprint-assets">
            <header><div><p className="eyebrow">Assisted asset packs</p><h2>Prepare everything possible before you touch the external system</h2></div><span>{guidedSetup.summary.assetPacksReady} ready</span></header>
            <div className="growth-blueprint-card-grid">
              {guidedSetup.assetPacks.filter((pack) => pack.state === "ready-to-prepare").slice(0,12).map((pack) => <article key={pack.id} className="ready">
                <header><div><small>{pack.priority} · {pack.area}</small><h3>{pack.title}</h3></div><i className="truth observed">{pack.state}</i></header>
                <details open><summary>Prepare</summary><ul>{pack.assets.map((asset) => <li key={asset.key}><strong>{asset.label}</strong> — {asset.purpose} <em>({asset.preparationMode})</em></li>)}</ul></details>
                {pack.recommendedRecipeIds.length ? <p><strong>AI recipes:</strong> {pack.recommendedRecipeIds.join(" · ")}</p> : <p><strong>AI:</strong> not required for this pack.</p>}
                <details><summary>Manual completion</summary><ol>{pack.manualCompletion.map((item) => <li key={item}>{item.replace(/^\d+\.\s*/, "")}</li>)}</ol></details>
                <details><summary>Verify after applying</summary><ul>{pack.verification.map((item) => <li key={item}>{item}</li>)}</ul></details>
              </article>)}
            </div>
          </section>

          <section className="growth-blueprint-next">
            <header><div><p className="eyebrow">Master question</p><h2>What must be done next?</h2></div><span>{growthBlueprint.nextActions.length}</span></header>
            {growthBlueprint.nextActions.length ? growthBlueprint.nextActions.map((action, index) => (
              <article key={action.id} className="growth-blueprint-next-card">
                <span>{index + 1}</span>
                <div>
                  <small>{action.priority} · {action.areaLabel} · {action.evidenceConfidence} evidence</small>
                  <h3>{action.title}</h3>
                  <p>{action.why}</p>
                  <b>{action.where.join(" · ")}</b>
                </div>
              </article>
            )) : <div className="dossier-studio-unavailable">No implementation action is evidence-ready yet. Close the listed evidence gaps first.</div>}
          </section>

          <section className="growth-blueprint-matrix">
            <header><div><p className="eyebrow">Completion matrix</p><h2>Evidence → blueprint → manual completion → re-scan</h2></div><span>{growthBlueprint.summary.completionSystemsReady}/{growthBlueprint.summary.completionSystemsTotal} blueprint-ready</span></header>
            <div>
              {growthBlueprint.completionMatrix.map((row) => (
                <article key={row.key}>
                  <div><strong>{row.label}</strong><small>{row.next}</small></div>
                  <span>{row.evidencePercent}% evidence</span>
                  <span>{row.blueprintActionCount} actions</span>
                  <i className={`truth ${row.status === "blueprint-ready" ? "observed" : row.status === "collecting" ? "calculated" : "not-measured"}`}>{row.status}</i>
                </article>
              ))}
            </div>
          </section>

          <section className="growth-blueprint-actions">
            <header><div><p className="eyebrow">Action cards</p><h2>Exact implementation guidance</h2></div><span>{growthBlueprint.actions.length}</span></header>
            <div className="growth-blueprint-card-grid">
              {growthBlueprint.actions.slice(0, 30).map((action) => (
                <article key={action.id} className={action.blockers.length ? "blocked" : "ready"}>
                  <header><div><small>{action.priority} · {action.areaLabel}</small><h3>{action.title}</h3></div><i className={`truth ${action.evidenceConfidence === "high" ? "observed" : action.evidenceConfidence === "medium" ? "calculated" : "not-measured"}`}>{action.evidenceConfidence}</i></header>
                  <div className="action-api-guidance"><strong>Optional precision upgrades</strong><small>{actionApiGuidance(action.areaLabel).join(" · ")}</small><em>Use these to improve measurement, not to unblock the recommendation.</em></div>
                  <dl>
                    <div><dt>Observed</dt><dd>{action.observed}</dd></div>
                    <div><dt>Why</dt><dd>{action.why}</dd></div>
                    <div><dt>Where</dt><dd>{action.where.join(" · ")}</dd></div>
                    <div><dt>Outcome</dt><dd>{action.businessOutcome}</dd></div>
                  </dl>
                  {action.blockers.length ? <div className="growth-blueprint-blockers"><strong>Before implementation</strong><ul>{action.blockers.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
                  <details open={blueprintMode === "guidance"}>
                    <summary>Manual steps</summary>
                    <ol>{action.manualSteps.map((step) => <li key={step}>{step.replace(/^\d+\.\s*/, "")}</li>)}</ol>
                  </details>
                  {blueprintMode !== "guidance" ? <details open={blueprintMode === "assisted"}>
                    <summary>Growth OS can prepare</summary>
                    <ul>{action.assistedAssets.map((asset) => <li key={asset}>{asset}</li>)}</ul>
                  </details> : null}
                  {blueprintMode === "governed" ? <div className="growth-blueprint-governed"><strong>{action.governedExecutionEligible ? "Governed handoff eligible" : "Guidance only for now"}</strong><p>{action.governedExecutionEligible ? "This item is linked to approved Program work, but execution still requires the existing canonical GrowthAction → Policy/Approval → Workflow path." : "Collect/align Program scope first. Blueprint never creates execution authority by itself."}</p></div> : null}
                  <details>
                    <summary>Verification checklist</summary>
                    <ul>{action.verification.map((item) => <li key={item}>{item}</li>)}</ul>
                  </details>
                  {action.sourceUrls.length ? <footer>{action.sourceUrls.slice(0,3).map((url) => <a key={url} href={url} target="_blank" rel="noreferrer">Source</a>)}</footer> : null}
                </article>
              ))}
            </div>
          </section>

          <section className="growth-blueprint-keywords">
            <header><div><p className="eyebrow">Keyword → page → CTA</p><h2>Intent architecture</h2></div><span>{growthBlueprint.keywords.length}</span></header>
            {growthBlueprint.keywords.length ? <div className="growth-blueprint-table-wrap"><table><thead><tr><th>Query</th><th>Evidence</th><th>Intent</th><th>Destination</th><th>Asset</th><th>Measured volume</th></tr></thead><tbody>{growthBlueprint.keywords.slice(0,30).map((item) => <tr key={item.id}><td><strong>{item.keyword}</strong><small>{item.note}</small></td><td>{item.evidenceState}</td><td>{item.intent}</td><td>{item.destination}</td><td>{item.recommendedAsset}</td><td>{item.searchVolume == null ? "Unavailable" : item.searchVolume}</td></tr>)}</tbody></table></div> : <div className="dossier-studio-unavailable">No keyword/query evidence is available yet. Use Search Proof, Search Console or a measured provider dataset instead of inventing demand.</div>}
          </section>

          <section className="growth-blueprint-content">
            <header><div><p className="eyebrow">Search + gaps + authority → content</p><h2>Recommended pages/articles to prepare</h2></div><span>{growthBlueprint.contentRecommendations.length}</span></header>
            <div className="growth-blueprint-card-grid compact">
              {growthBlueprint.contentRecommendations.map((item) => <article key={item.id}><header><div><small>{item.format} · {item.evidenceState}</small><h3>{item.title}</h3></div></header><p>{item.whyNow}</p><dl><div><dt>Destination</dt><dd>{item.targetDestination}</dd></div><div><dt>Queries</dt><dd>{item.targetQueries.join(" · ") || "Authority/resource-led"}</dd></div></dl><details><summary>Required structure</summary><ul>{item.requiredSections.map((section) => <li key={section}>{section}</li>)}</ul></details>{item.authoritySynergy.length ? <small>Authority synergy: {item.authoritySynergy.join(" · ")}</small> : null}</article>)}
            </div>
          </section>

          <section className="growth-blueprint-authority">
            <header><div><p className="eyebrow">Backlinks / citations / partnerships</p><h2>Authority opportunity graph</h2></div><span>{growthBlueprint.authorityOpportunities.length}</span></header>
            {growthBlueprint.authorityOpportunities.length ? <div className="growth-blueprint-card-grid compact">{growthBlueprint.authorityOpportunities.map((item) => <article key={item.id}><header><div><small>{item.source} · {item.evidenceState}</small><h3>{item.publisher}</h3></div><i className={`truth ${item.risk === "low" ? "observed" : "calculated"}`}>{item.risk}</i></header><p>{item.relevance}</p><dl><div><dt>Content angle</dt><dd>{item.contentAngle}</dd></div><div><dt>Next step</dt><dd>{item.manualNextStep}</dd></div></dl>{item.url ? <a href={item.url} target="_blank" rel="noreferrer">Open candidate</a> : null}</article>)}</div> : <div className="dossier-studio-unavailable">No measured/qualified authority candidates are available yet. Research relevant local/topical publishers or run the provider backlink/link-gap datasets.</div>}
          </section>

          <div className="dossier-studio-boundary growth-blueprint-boundary"><strong>Ranking / GEO boundary</strong><p>{growthBlueprint.rankingBoundary}</p><strong>Execution boundary</strong><p>{growthBlueprint.boundary}</p></div>
        </div>
      )}

      {section === "market" && (
        <div className="dossier-studio-section">
          <header>
            <p className="eyebrow">Legacy diagnosis · compatibility</p>
            <h2>Historical findings</h2>
          </header>
          <div className="dossier-studio-findings">
            {dossier.findings.map((finding, index) => (
              <article key={finding.id}>
                <span>0{index + 1}</span>
                <small>{finding.pillar}</small>
                <h3>{finding.title}</h3>
                <p>{finding.detail}</p>
                <i className={`truth ${finding.evidenceState}`}>
                  {finding.evidenceState} · {finding.source}
                </i>
              </article>
            ))}
          </div>
          <header className="dossier-studio-subhead">
            <p className="eyebrow">Market context</p>
            <h2>Competitors</h2>
          </header>
          {dossier.competitors.length ? (
            <div className="dossier-studio-competitors">
              {dossier.competitors.map((competitor) => (
                <article key={`${competitor.name}-${competitor.position}`}>
                  <span>{competitor.position}</span>
                  <div>
                    <strong>{competitor.name}</strong>
                    <small>{competitor.url || "No URL captured"}</small>
                  </div>
                  <i className={`truth ${competitor.evidenceState}`}>
                    {competitor.evidenceState}
                  </i>
                </article>
              ))}
            </div>
          ) : (
            <div className="dossier-studio-unavailable">
              Competitor positions are not measured until a live SERP provider
              run succeeds.
            </div>
          )}
        </div>
      )}

      {section === "search-proof" && (
        <div className="dossier-studio-section search-proof-panel">
          <SearchEvidenceLab
            business={business}
            workspace={dossier.searchEvidence}
            competitors={dossier.competitors}
            hasScan={data.scans.length > 0}
            aiConnection={data.aiProviderConnection}
            generate={generateSearchEvidence}
            record={recordSearchObservation}
            importGemini={importGeminiResearch}
            busy={busy}
          />
        </div>
      )}

      {section === "plan" && (
        <div className="dossier-studio-section">
          <header>
            <p className="eyebrow">Legacy task queue · compatibility</p>
            <h2>Historical implementation commands</h2>
            <p className="muted">Canonical v9.43 Next Best Action is authoritative for current prioritization; this queue remains for existing downstream workflows.</p>
          </header>
          <div className="dossier-studio-command-list">
            {dossier.commands.map((task, index) => (
              <button
                key={task.id}
                className={task.status === "done" ? "done" : ""}
                onClick={() => act("complete-task", task.id)}
                disabled={Boolean(busy)}
              >
                <span>{task.status === "done" ? "✓" : `0${index + 1}`}</span>
                <div>
                  <small>
                    {task.priority} · {task.owner} · {task.status}
                  </small>
                  <h3>{task.title}</h3>
                  <p>{task.rationale}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {section === "evidence" && (
        <div className="dossier-studio-section">
          <header>
            <p className="eyebrow">Proof and delivery</p>
            <h2>Evidence registry</h2>
          </header>
          <div className="dossier-studio-evidence">
            {(canonicalEvidence?.claims || []).slice().sort((a,b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)).slice(0,120).map((claim) => (
              <article key={claim.id} id={`evidence-${claim.id}`} className={evidenceFocusId === claim.id ? "evidence-focused" : ""}>
                <div><strong>{claim.field}</strong><small>{claim.id} · {new Date(claim.observedAt).toLocaleString()}</small></div>
                <b>{(claim.valueText || claim.valueJson || "Observed structured evidence").slice(0,800)}</b>
                <i className={`truth ${["calculated","ai-inference"].includes(claim.provenance) ? "calculated" : claim.provenance === "unknown" ? "not-measured" : "observed"}`}>{claim.provenance}</i>
              </article>
            ))}
            {dossier.evidence.map((item, index) => (
              <article key={`${item.label}-${item.capturedAt}-${index}`}>
                <div>
                  <strong>{item.label}</strong>
                  <small>{new Date(item.capturedAt).toLocaleString()}</small>
                </div>
                <b>{item.value}</b>
                <i className={`truth ${item.evidenceState}`}>
                  {item.evidenceState}
                </i>
              </article>
            ))}
          </div>
          {canonicalSearch?.property ? (
            <section className="provider-blueprint-panel">
              <header>
                <div>
                  <p className="eyebrow">Google first-party evidence · v9.22</p>
                  <h2>Search Console canonical baseline</h2>
                  <p>
                    Property <strong>{canonicalSearch.property}</strong> · {canonicalSearch.periodStart || "?"}–{canonicalSearch.periodEnd || "?"}. Aggregate totals come from an ungrouped Search Analytics query; detail rows are stored as bounded scoped evidence and are never described as exhaustive.
                  </p>
                </div>
              </header>
              <div className="provider-measurement-table">
                <article>
                  <div><span>Google Search</span><strong>Clicks</strong></div>
                  <b>{Number(canonicalSearch.clicks || 0).toLocaleString()}</b>
                  <small>Measured · Google first-party</small>
                </article>
                <article>
                  <div><span>Google Search</span><strong>Impressions</strong></div>
                  <b>{Number(canonicalSearch.impressions || 0).toLocaleString()}</b>
                  <small>Measured · Google first-party</small>
                </article>
                <article>
                  <div><span>Google Search</span><strong>CTR</strong></div>
                  <b>{canonicalSearch.ctr === null || canonicalSearch.ctr === undefined ? "—" : `${(Number(canonicalSearch.ctr) * 100).toFixed(1)}%`}</b>
                  <small>Measured · aggregate property baseline</small>
                </article>
                <article>
                  <div><span>Google Search</span><strong>Average position</strong></div>
                  <b>{canonicalSearch.averagePosition === null || canonicalSearch.averagePosition === undefined ? "—" : Number(canonicalSearch.averagePosition).toFixed(1)}</b>
                  <small>Measured · aggregate property baseline</small>
                </article>
              </div>
              {canonicalSearch.detailCoverage ? (
                <p className="muted">
                  Scoped detail retained: {canonicalSearch.detailCoverage.queryCount || 0} queries · {canonicalSearch.detailCoverage.pageCount || 0} pages · {canonicalSearch.detailCoverage.deviceCount || 0} devices · {canonicalSearch.detailCoverage.countryCount || 0} countries · {canonicalSearch.detailCoverage.queryPageCount || 0} query/page pairs. Coverage: {canonicalSearch.detailCoverage.mode || "bounded"}.
                </p>
              ) : null}
            </section>
          ) : null}
          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Business economics + constraint engine · v9.26</p>
                <h2>Commercial inputs stay explicit; bottlenecks require evidence</h2>
                <p>Every value below is owner-reported unless a future first-party business system supplies a stronger measured claim. Leave anything unknown blank. Growth OS does not insert industry averages. Calculated scenarios expose their formulas and evidence dependencies.</p>
              </div>
              <button type="button" className="button secondary" disabled={Boolean(busy) || !business?.id} onClick={refreshBusinessConstraints}>
                {busy === "constraints" ? "Recalculating…" : "Recalculate constraints"}
              </button>
            </header>
            <form
              key={economicsProfile?.updatedAt || "economics-empty"}
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                saveBusinessEconomics({
                  currency: String(form.get("currency") || "EUR"),
                  averageTransactionValue: economicsNumber(form.get("averageTransactionValue")),
                  grossProfitPerSale: economicsNumber(form.get("grossProfitPerSale")),
                  leadToSaleRate: economicsRate(form.get("leadToSaleRate")),
                  visitorToLeadRate: economicsRate(form.get("visitorToLeadRate")),
                  phoneCallCloseRate: economicsRate(form.get("phoneCallCloseRate")),
                  bookingCloseRate: economicsRate(form.get("bookingCloseRate")),
                  repeatPurchaseRate: economicsRate(form.get("repeatPurchaseRate")),
                  repeatPurchaseValue: economicsNumber(form.get("repeatPurchaseValue")),
                  customerLifetimeValue: economicsNumber(form.get("customerLifetimeValue")),
                  currentWeeklyLeads: economicsNumber(form.get("currentWeeklyLeads")),
                  weeklyLeadCapacity: economicsNumber(form.get("weeklyLeadCapacity")),
                  monthlyMarketingBudget: economicsNumber(form.get("monthlyMarketingBudget")),
                  geographicRadiusKm: economicsNumber(form.get("geographicRadiusKm")),
                  highestMarginServices: String(form.get("highestMarginServices") || ""),
                  priorityServices: String(form.get("priorityServices") || ""),
                  undesirableServices: String(form.get("undesirableServices") || ""),
                  seasonality: String(form.get("seasonality") || ""),
                  growthObjective: String(form.get("growthObjective") || ""),
                  targets: {
                    organicAveragePosition: economicsNumber(form.get("targetOrganicAveragePosition")),
                    organicCtr: economicsRate(form.get("targetOrganicCtr")),
                    visitorToLeadRate: economicsRate(form.get("targetVisitorToLeadRate")),
                    phoneCallCloseRate: economicsRate(form.get("targetPhoneCallCloseRate")),
                    bookingCloseRate: economicsRate(form.get("targetBookingCloseRate")),
                    leadToSaleRate: economicsRate(form.get("targetLeadToSaleRate")),
                    repeatPurchaseRate: economicsRate(form.get("targetRepeatPurchaseRate")),
                  },
                });
              }}
            >
              <label>Currency<input name="currency" defaultValue={economicsProfile?.currency || "EUR"} maxLength={8} /></label>
              <label>Average transaction value<input name="averageTransactionValue" type="number" min="0" step="0.01" defaultValue={economicsProfile?.averageTransactionValue ?? ""} placeholder="Unknown" /></label>
              <label>Gross profit per sale<input name="grossProfitPerSale" type="number" min="0" step="0.01" defaultValue={economicsProfile?.grossProfitPerSale ?? ""} placeholder="Unknown" /></label>
              <label>Current qualified leads / week<input name="currentWeeklyLeads" type="number" min="0" step="0.1" defaultValue={economicsProfile?.currentWeeklyLeads ?? ""} placeholder="Unknown" /></label>
              <label>Maximum lead capacity / week<input name="weeklyLeadCapacity" type="number" min="0" step="0.1" defaultValue={economicsProfile?.weeklyLeadCapacity ?? ""} placeholder="Unknown" /></label>
              <label>Visitor → lead %<input name="visitorToLeadRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.visitorToLeadRate)} placeholder="Unknown" /></label>
              <label>Lead → sale %<input name="leadToSaleRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.leadToSaleRate)} placeholder="Unknown" /></label>
              <label>Phone-call close %<input name="phoneCallCloseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.phoneCallCloseRate)} placeholder="Unknown" /></label>
              <label>Booking/enquiry close %<input name="bookingCloseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.bookingCloseRate)} placeholder="Unknown" /></label>
              <label>Repeat-purchase %<input name="repeatPurchaseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.repeatPurchaseRate)} placeholder="Unknown" /></label>
              <label>Repeat-purchase value<input name="repeatPurchaseValue" type="number" min="0" step="0.01" defaultValue={economicsProfile?.repeatPurchaseValue ?? ""} placeholder="Unknown" /></label>
              <label>Customer lifetime value<input name="customerLifetimeValue" type="number" min="0" step="0.01" defaultValue={economicsProfile?.customerLifetimeValue ?? ""} placeholder="Unknown" /></label>
              <label>Monthly marketing budget<input name="monthlyMarketingBudget" type="number" min="0" step="0.01" defaultValue={economicsProfile?.monthlyMarketingBudget ?? ""} placeholder="Unknown" /></label>
              <label>Geographic radius km<input name="geographicRadiusKm" type="number" min="0" step="0.1" defaultValue={economicsProfile?.geographicRadiusKm ?? ""} placeholder="Unknown" /></label>
              <label className="wide">Highest-margin services<input name="highestMarginServices" defaultValue={(economicsProfile?.highestMarginServices || []).join(", ")} placeholder="Comma separated; leave blank if unknown" /></label>
              <label className="wide">Priority services<input name="priorityServices" defaultValue={(economicsProfile?.priorityServices || []).join(", ")} placeholder="What the business actually wants more of" /></label>
              <label className="wide">Services not to prioritize<input name="undesirableServices" defaultValue={(economicsProfile?.undesirableServices || []).join(", ")} placeholder="Optional exclusions" /></label>
              <label className="wide">Seasonality<input name="seasonality" defaultValue={economicsProfile?.seasonality || ""} placeholder="Owner-reported seasonal constraints; no inferred seasonality" /></label>
              <label className="wide">Growth objective<input name="growthObjective" defaultValue={economicsProfile?.growthObjective || business.primaryGoal || ""} placeholder="Example: more Tuesday–Thursday reservations" /></label>
              <label>Target organic position<input name="targetOrganicAveragePosition" type="number" min="1" step="0.1" defaultValue={economicsProfile?.targets?.organicAveragePosition ?? ""} placeholder="No default" /></label>
              <label>Target organic CTR %<input name="targetOrganicCtr" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.organicCtr)} placeholder="No default" /></label>
              <label>Target visitor → lead %<input name="targetVisitorToLeadRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.visitorToLeadRate)} placeholder="No default" /></label>
              <label>Target phone close %<input name="targetPhoneCallCloseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.phoneCallCloseRate)} placeholder="No default" /></label>
              <label>Target booking close %<input name="targetBookingCloseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.bookingCloseRate)} placeholder="No default" /></label>
              <label>Target lead → sale %<input name="targetLeadToSaleRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.leadToSaleRate)} placeholder="No default" /></label>
              <label>Target repeat-purchase %<input name="targetRepeatPurchaseRate" type="number" min="0" max="100" step="0.1" defaultValue={economicsPercent(economicsProfile?.targets?.repeatPurchaseRate)} placeholder="No default" /></label>
              <button className="button primary" disabled={Boolean(busy)}>
                {busy === "economics" ? "Saving economics…" : "Save owner economics + calculate"}
              </button>
            </form>
            {canonicalConstraints ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Constraint coverage</span><strong>Sufficient stages</strong></div><b>{canonicalConstraints.sufficientlyEvidencedStages ?? 0}/8</b><small>{canonicalConstraints.coveragePercent ?? 0}% deterministic coverage</small></article>
                  <article><div><span>Primary constraint</span><strong>Bottleneck</strong></div><b>{canonicalConstraints.primaryBottleneck?.label || "Not proven"}</b><small>{canonicalConstraints.primaryBottleneck?.score == null ? "Requires more evidence" : `${canonicalConstraints.primaryBottleneck.score}/100`}</small></article>
                  <article><div><span>Commercial model</span><strong>Scenarios</strong></div><b>{canonicalEconomics?.scenarios?.length || 0}</b><small>Calculated only when every dependency exists</small></article>
                  <article><div><span>Input source</span><strong>Owner profile</strong></div><b>{economicsProfile ? "Saved" : "Missing"}</b><small>{economicsProfile?.updatedAt ? new Date(economicsProfile.updatedAt).toLocaleString() : "Unknown values stay unknown"}</small></article>
                </div>
                <p className="muted">{canonicalConstraints.primaryBottleneckReason || "No constraint run exists yet."}</p>
                <div className="dossier-studio-evidence">
                  {(canonicalConstraints.stages || []).map((item) => (
                    <article key={item.id || item.label}>
                      <div><strong>{item.label || item.id}</strong><small>{item.formula || "No formula"} · {(item.evidenceClaimIds || []).length} evidence claim(s)</small></div>
                      <b>{item.score == null ? item.status?.toUpperCase() || "UNKNOWN" : `${item.score}/100`}</b>
                      <i className={`truth ${item.status === "sufficient" ? "observed" : "not-measured"}`}>{item.status || "unknown"}</i>
                      <small>{item.note || "No stage note."}</small>
                    </article>
                  ))}
                </div>
                {canonicalEconomics?.scenarios?.length ? (
                  <>
                    <header className="dossier-studio-subhead"><p className="eyebrow">Calculated economics</p><h2>Transparent commercial scenarios</h2></header>
                    <div className="dossier-studio-evidence">
                      {canonicalEconomics.scenarios.map((item) => (
                        <article key={item.id}>
                          <div><strong>{item.label || item.id}</strong><small>{item.formula} · {(item.evidenceClaimIds || []).length} dependency claim(s)</small></div>
                          <b>{item.unit === "rate" ? `${(Number(item.value || 0) * 100).toFixed(1)}%` : item.unit === "count" ? Number(item.value || 0).toFixed(1) : `${item.currency || canonicalEconomics.currency || "EUR"} ${Number(item.value || 0).toFixed(2)}`}</b>
                          <i className="truth calculated">calculated</i>
                          <small>{item.basis || "Scenario only."}</small>
                        </article>
                      ))}
                    </div>
                  </>
                ) : <p className="muted">No economic scenario can be calculated yet because required inputs are still unknown.</p>}
                <p className="muted">{canonicalEconomics?.boundary}</p>
                <p className="muted">{canonicalConstraints.boundary}</p>
              </>
            ) : <p className="muted">No canonical economics/constraint run exists yet. Save only values the business actually knows; leave the rest blank.</p>}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Market Memory · rc.28 / v9.61</p>
                <h2>Remember what changed, what worked here, and what anonymous category evidence supports</h2>
                <p>Market Memory joins this business&apos;s own dated monitoring history with its private verified outcome records and only anonymity-qualified aggregate patterns. It never exposes another client&apos;s raw evidence and never changes GrowthAction priority or execution authority.</p>
              </div>
              <div className="button-row">
                <button type="button" className="button primary" disabled={Boolean(busy)} onClick={() => marketMemoryOperation("refresh")}>
                  {busy === "market-memory:refresh" ? "Refreshing memory…" : "Refresh Market Memory"}
                </button>
              </div>
            </header>
            <div className="provider-measurement-table">
              <article><div><span>Private history</span><strong>Monitoring runs</strong></div><b>{marketMemoryProjection?.localHistory?.runCount || 0}</b><small>{marketMemoryProjection?.localHistory?.comparisonCount || 0} dated comparison(s)</small></article>
              <article><div><span>Private learning</span><strong>Verified outcomes</strong></div><b>{marketMemoryProjection?.privateLearning?.recordCount || 0}</b><small>{marketMemoryProjection?.privateLearning?.winnerCount || 0} winner(s) · {marketMemoryProjection?.privateLearning?.regressionCount || 0} regression(s)</small></article>
              <article><div><span>Category memory</span><strong>Eligible patterns</strong></div><b>{marketMemoryProjection?.categoryMemory?.eligiblePatternCount || 0}</b><small>Anonymous aggregates only</small></article>
              <article><div><span>Memory state</span><strong>Readiness</strong></div><b>{String(marketMemoryProjection?.readiness || "empty").toUpperCase()}</b><small>{marketMemoryProjection?.localHistory?.trend || "not-measured"} local trend</small></article>
            </div>
            {marketMemoryProjection?.currentActionMemory ? (
              <article className="provider-blueprint-summary">
                <p className="eyebrow">CURRENT ACTION MEMORY</p>
                <h3>{marketMemoryProjection.currentActionMemory.actionType || "Current GrowthAction"} · {String(marketMemoryProjection.currentActionMemory.status || "no-memory-match").replaceAll("-", " ")}</h3>
                <p>{marketMemoryProjection.currentActionMemory.note || "No matching memory context exists yet."}</p>
                <small>Private same-type samples: {marketMemoryProjection.currentActionMemory.privateSameTypeSamples || 0}{marketMemoryProjection.currentActionMemory.exactPatternScore == null ? "" : ` · anonymous pattern score ${Number(marketMemoryProjection.currentActionMemory.exactPatternScore).toFixed(1)}/100`}</small>
              </article>
            ) : null}
            {recurringMarketSignals.length ? (
              <div className="dossier-studio-evidence">
                {recurringMarketSignals.slice(0, 6).map((signal) => (
                  <article key={signal.key || `${signal.source}-${signal.field}`}>
                    <div><strong>{signal.field || "Observed field"}</strong><small>{signal.source || "monitoring"} · {signal.state || "changed"}</small></div>
                    <b>{signal.observations || 0}×</b>
                    <i className="truth calculated">private calculated history</i>
                    <small>{signal.regressions || 0} regression(s) · {signal.recoveries || 0} recovery event(s). This is recurrence evidence, not a causal diagnosis.</small>
                  </article>
                ))}
              </div>
            ) : <p className="muted">No recurring private monitoring signal exists yet. A baseline alone can establish current state, but memory needs dated comparisons before it can describe recurrence.</p>}
            {marketPrivateActionPatterns.length ? (
              <article className="provider-blueprint-summary">
                <p className="eyebrow">THIS BUSINESS&apos;S PRIVATE PLAYBOOK HISTORY</p>
                <h3>{marketPrivateActionPatterns.length} action type(s) have verified outcome history</h3>
                <p>{marketPrivateActionPatterns.slice(0, 5).map((pattern) => `${pattern.actionType}: ${pattern.sampleCount || 0} sample(s), ${pattern.winners || 0} winner(s), ${pattern.regressions || 0} regression(s)`).join(" · ")}</p>
              </article>
            ) : null}
            {marketCategoryPatterns.length ? (
              <div className="dossier-studio-evidence">
                {marketCategoryPatterns.slice(0, 6).map((pattern) => (
                  <article key={pattern.patternId || `${pattern.actionType}-${pattern.primaryMetric}`}>
                    <div><strong>{pattern.actionType || "action"} · {pattern.primaryMetric || "metric"}</strong><small>{pattern.startingStateBand || "unknown starting state"}</small></div>
                    <b>{Number(pattern.playbookScore || 0).toFixed(1)}/100</b>
                    <i className="truth calculated">anonymous aggregate</i>
                    <small>{pattern.sampleCount || 0} samples · {pattern.distinctBusinessCount || 0} businesses · {pattern.distinctWorkspaceCount || 0} workspaces · observed winners {((pattern.observedWinnerRate || 0) * 100).toFixed(1)}% · regressions {((pattern.regressionRate || 0) * 100).toFixed(1)}%.</small>
                  </article>
                ))}
              </div>
            ) : <p className="muted">No anonymity-qualified category pattern is available yet. Growth OS will not broaden, deanonymize, or fabricate a playbook to fill the gap.</p>}
            <p className="muted"><strong>Market Memory boundary:</strong> {marketMemoryProjection?.boundary || marketMemory?.boundary || "Private histories stay private; cross-business context is aggregate-only and advisory."}</p>
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Outcome Learning + Playbook Statistics · v9.38</p>
                <h2>Learn from verified outcomes without pooling client identities or inventing causality</h2>
                <p>Completed experiments become immutable private records. Cross-business statistics are opt-in, categorical and invisible until minimum sample, business, workspace and directional thresholds all pass. A matched playbook is advisory only—it cannot authorize or execute anything.</p>
              </div>
              <div className="button-row">
                {canonicalExperiment?.status === "evaluated" && !currentLearningRecord ? (
                  <button type="button" className="button primary" disabled={Boolean(busy)} onClick={() => outcomeLearningOperation("record-experiment", { experimentId: canonicalExperiment.experimentId })}>
                    {busy === "outcome-learning:record-experiment" ? "Locking private outcome…" : "Record evaluated experiment"}
                  </button>
                ) : null}
                <button type="button" className="button secondary" disabled={Boolean(busy) || !privateOutcomeRecords.length} onClick={() => outcomeLearningOperation("rebuild-statistics")}>
                  {busy === "outcome-learning:rebuild-statistics" ? "Rebuilding aggregate…" : "Rebuild eligible statistics"}
                </button>
                <button type="button" className="button secondary" disabled={Boolean(busy) || !canonicalStrategy?.nextBestAction?.id || !privateOutcomeRecords.length} onClick={() => outcomeLearningOperation("compile-playbook", { actionId: canonicalStrategy?.nextBestAction?.id })}>
                  {busy === "outcome-learning:compile-playbook" ? "Matching exact pattern…" : "Compile outcome-backed playbook"}
                </button>
              </div>
            </header>
            <div className="provider-measurement-table">
              <article><div><span>Private ledger</span><strong>Outcome records</strong></div><b>{privateOutcomeRecords.length}</b><small>Scoped to this business and workspace</small></article>
              <article><div><span>Anonymous network</span><strong>Eligible exact patterns</strong></div><b>{eligibleOutcomePatterns.length}</b><small>Suppressed patterns are never returned</small></article>
              <article><div><span>Playbook engine</span><strong>Advisories</strong></div><b>{outcomePlaybookRecommendations.length}</b><small>No autonomy or authorization effect</small></article>
              <article><div><span>Contribution policy</span><strong>Workspace</strong></div><b>{outcomeLearning?.policy?.contributeAnonymizedOutcomes ? "OPTED IN" : "PRIVATE"}</b><small>Default is private / disabled</small></article>
            </div>
            <article className="provider-blueprint-summary">
              <p className="eyebrow">EXPLICIT WORKSPACE CONSENT</p>
              <h3>{outcomeLearning?.policy?.contributeAnonymizedOutcomes ? "Anonymized contribution is enabled" : "Private records are not contributing"}</h3>
              <p>{outcomeLearning?.policy?.contributeAnonymizedOutcomes
                ? "Only category bands, action/metric dimensions and aggregate outcomes can enter the network projection. Business names, cities, raw events, record ids and evidence payloads are excluded."
                : "Nothing from this workspace is included in cross-business statistics. Enabling contribution is optional and can be reversed; the projection is rebuilt after either choice."}</p>
              <button
                type="button"
                className={outcomeLearning?.policy?.contributeAnonymizedOutcomes ? "button secondary" : "button primary"}
                disabled={Boolean(busy)}
                onClick={() => outcomeLearningOperation("save-policy", { contributeAnonymizedOutcomes: !outcomeLearning?.policy?.contributeAnonymizedOutcomes })}
              >
                {busy === "outcome-learning:save-policy"
                  ? "Applying privacy choice…"
                  : outcomeLearning?.policy?.contributeAnonymizedOutcomes
                    ? "Disable anonymized contribution"
                    : "Enable anonymized contribution"}
              </button>
            </article>
            {currentLearningRecord ? (
              <article className="provider-blueprint-summary">
                <p className="eyebrow">CURRENT PRIVATE LEARNING RECORD</p>
                <h3>{String(currentLearningRecord.outcome || "inconclusive").toUpperCase()} · {currentLearningRecord.actionType || "action"}</h3>
                <p>{currentLearningRecord.primaryMetric || "metric"}: {currentLearningRecord.baselineValue ?? "unknown"} → {currentLearningRecord.outcomeValue ?? "unknown"} · starting band {currentLearningRecord.startingStateBand || "unknown"} · {currentLearningRecord.timeHorizonDays || "?"} day(s).</p>
                <small>Volume {currentLearningRecord.baselineSampleSize ?? 0} → {currentLearningRecord.outcomeSampleSize ?? 0} · evidence-confidence band {currentLearningRecord.confidenceBand || "unknown"} · lock {String(currentLearningRecord.learningHash || "").slice(0, 16)}.</small>
                <p className="muted">{currentLearningRecord.attribution || "Observed after the action; causality is not claimed."}</p>
              </article>
            ) : <div className="dossier-studio-unavailable"><strong>No private outcome-learning record yet.</strong><p>Evaluate a formal experiment after its complete outcome window. The server records only the locked experiment result—it never accepts caller-supplied baseline, outcome or result labels.</p></div>}
            {eligibleOutcomePatterns.length ? (
              <div className="dossier-studio-evidence">
                {eligibleOutcomePatterns.slice(0, 6).map((pattern) => (
                  <article key={pattern.patternId || pattern.patternHash}>
                    <div><strong>{pattern.actionType || "action"} · {pattern.primaryMetric || "metric"}</strong><small>{pattern.vertical || "unknown vertical"} · {pattern.startingStateBand || "unknown starting state"}</small></div>
                    <b>{Number(pattern.playbookScore || 0).toFixed(1)}/100</b>
                    <i className="truth calculated">anonymized aggregate</i>
                    <small>{pattern.sampleCount || 0} samples · {pattern.distinctBusinessCount || 0} businesses · {pattern.distinctWorkspaceCount || 0} workspaces · observed winners {((pattern.observedWinnerRate || 0) * 100).toFixed(1)}% · regressions {((pattern.regressionRate || 0) * 100).toFixed(1)}%.</small>
                    <small>95% Wilson interval among directional observations: {pattern.wilsonLowerBound == null ? "unknown" : `${(pattern.wilsonLowerBound * 100).toFixed(1)}%`}–{pattern.wilsonUpperBound == null ? "unknown" : `${(pattern.wilsonUpperBound * 100).toFixed(1)}%`}.</small>
                  </article>
                ))}
              </div>
            ) : <p className="muted">No exact anonymous pattern is visible yet. Required minimums: {outcomeLearning?.privacyThresholds?.minimumSamples ?? 5} samples, {outcomeLearning?.privacyThresholds?.minimumDistinctBusinesses ?? 5} businesses, {outcomeLearning?.privacyThresholds?.minimumDistinctWorkspaces ?? 3} workspaces and {outcomeLearning?.privacyThresholds?.minimumDirectionalSamples ?? 3} winner/regression observations.</p>}
            {currentPlaybookRecommendation ? (
              <article className="provider-blueprint-summary">
                <p className="eyebrow">OUTCOME-BACKED PLAYBOOK · ADVISORY</p>
                <h3>{currentPlaybookRecommendation.actionType || "Current action"} · score {Number(currentPlaybookRecommendation.score || 0).toFixed(1)}/100</h3>
                <p>{currentPlaybookRecommendation.explanation || "An eligible exact observational pattern matched the current action context."}</p>
                <small>Pattern {currentPlaybookRecommendation.sourcePatternId || "—"} · recommendation lock {String(currentPlaybookRecommendation.recommendationHash || "").slice(0, 16)}.</small>
                {(currentPlaybookRecommendation.riskRules || []).map((rule) => <p className="muted" key={rule}><strong>Guard:</strong> {rule}</p>)}
              </article>
            ) : <p className="muted">No advisory playbook matches the current immutable action and exact learning dimensions. Growth OS will not broaden or fabricate a pattern to fill the gap.</p>}
            <p className="muted"><strong>Learning boundary:</strong> {canonicalLearning?.boundary || outcomeLearning?.boundary || "Observed association is not causality; playbooks never grant execution permission."}</p>
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Formal Experiments + Outcome Measurement · v9.37</p>
                <h2>Lock the hypothesis, baseline and decision rule before judging movement</h2>
                <p>One verified action becomes one business-specific observational experiment. Baseline and outcome observations are immutable, overlapping interventions block naive attribution, and only the deterministic rule can return WINNER / NEUTRAL / REGRESSION / INCONCLUSIVE.</p>
              </div>
              {canonicalExperiment?.experimentId && !canonicalExperiment.staleForCurrentWorkflow ? (
                <button
                  type="button"
                  className="button primary"
                  disabled={Boolean(busy) || canonicalExperiment.status === "evaluated"}
                  onClick={() => experimentOperation("evaluate", { experimentId: canonicalExperiment.experimentId })}
                >
                  {busy === "experiment:evaluate" ? "Evaluating locked windows…" : canonicalExperiment.status === "evaluated" ? "Experiment evaluated" : "Evaluate / check collection window"}
                </button>
              ) : null}
            </header>
            {canonicalExperiment?.experimentId && !canonicalExperiment.staleForCurrentWorkflow ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Experiment</span><strong>Status</strong></div><b>{String(canonicalExperiment.status || "collecting").toUpperCase()}</b><small>{canonicalExperiment.experimentId}</small></article>
                  <article><div><span>Decision rule</span><strong>Outcome</strong></div><b>{String(canonicalExperiment.outcome || "not-evaluated").toUpperCase()}</b><small>{canonicalExperiment.evaluatedAt || canonicalExperiment.outcomeWindow?.end || "Collection window not available"}</small></article>
                  <article><div><span>Metric</span><strong>{canonicalExperiment.aggregation === "rate" ? "Rate" : "Count"}</strong></div><b>{canonicalExperiment.primaryMetric || "—"}</b><small>sample: {canonicalExperiment.sampleMetric || "—"} · goal: {canonicalExperiment.goalDirection || "—"}</small></article>
                  <article><div><span>Volume</span><strong>Baseline → outcome</strong></div><b>{canonicalExperiment.baselineObservation?.sampleSize ?? 0} → {canonicalExperiment.outcomeObservation?.sampleSize ?? "—"}</b><small>minimum {canonicalExperiment.decisionRule?.minimumSamplePerWindow ?? "—"} per window</small></article>
                </div>
                <p><strong>Hypothesis:</strong> {canonicalExperiment.hypothesis}</p>
                <p className="muted"><strong>Immutable windows:</strong> baseline {canonicalExperiment.baselineWindow?.start || "—"} → {canonicalExperiment.baselineWindow?.end || "—"}; outcome {canonicalExperiment.outcomeWindow?.start || "—"} → {canonicalExperiment.outcomeWindow?.end || "—"}.</p>
                <p className="muted"><strong>Locked observations:</strong> baseline {canonicalExperiment.baselineObservation?.observationHash || "missing"}; outcome {canonicalExperiment.outcomeObservation?.observationHash || "not captured before window close"}. Raw analytics events are not copied into the experiment.</p>
                {canonicalExperiment.result?.baselineValue !== undefined ? <p className="muted"><strong>Rule values:</strong> baseline {canonicalExperiment.result.baselineValue ?? "unknown"} · outcome {canonicalExperiment.result.outcomeValue ?? "unknown"} · absolute Δ {canonicalExperiment.result.absoluteDelta ?? "unknown"} · relative Δ {canonicalExperiment.result.relativeDelta === null || canonicalExperiment.result.relativeDelta === undefined ? "unknown" : `${(canonicalExperiment.result.relativeDelta * 100).toFixed(2)}%`}.</p> : null}
                {(canonicalExperiment.result?.reasons || []).map((reason) => <p className="muted" key={reason}><strong>Decision:</strong> {reason}</p>)}
                {(canonicalExperiment.overlapWorkflowIds || canonicalExperiment.result?.overlapWorkflowIds || []).length ? <p className="muted"><strong>Overlapping interventions:</strong> {(canonicalExperiment.overlapWorkflowIds || canonicalExperiment.result?.overlapWorkflowIds || []).join(", ")}. The result must remain inconclusive.</p> : null}
                <p className="muted"><strong>Causality boundary:</strong> {canonicalExperiment.result?.attribution || canonicalExperiment.boundary}</p>
              </>
            ) : canonicalExperiment?.staleForCurrentWorkflow ? (
              <div className="dossier-studio-unavailable"><strong>The latest experiment is historical.</strong><p>It belongs to an older workflow/action and is not projected onto the current verified receipt.</p></div>
            ) : canonicalVerification?.status === "verified" && canonicalVerification?.measurement?.method === "privacy-analytics-window-comparison" ? (
              <form
                className="economics-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const rateDivisor = experimentAggregation === "rate" ? 100 : 1;
                  experimentOperation("create-from-receipt", {
                    receiptId: canonicalVerification.receiptId,
                    hypothesis: experimentHypothesis.trim() || defaultExperimentHypothesis,
                    sampleMetric: resolvedExperimentSampleMetric,
                    aggregation: experimentAggregation,
                    goalDirection: experimentGoalDirection,
                    decisionRule: {
                      minimumSamplePerWindow: Number(experimentMinimumSample),
                      minimumAbsoluteChange: Number(experimentMinimumAbsolute) / rateDivisor,
                      minimumRelativeChange: experimentMinimumRelative.trim() ? Number(experimentMinimumRelative) / 100 : null,
                      neutralBandAbsolute: Number(experimentNeutralAbsolute) / rateDivisor,
                      neutralBandRelative: experimentNeutralRelative.trim() ? Number(experimentNeutralRelative) / 100 : null,
                    },
                  });
                }}
              >
                <label className="economics-wide"><span>Hypothesis</span><textarea value={experimentHypothesis} onChange={(event) => setExperimentHypothesis(event.target.value)} placeholder={defaultExperimentHypothesis} /></label>
                <label><span>Primary metric</span><input value={experimentPrimaryMetric} readOnly /></label>
                <label><span>Sample / denominator metric</span><select value={resolvedExperimentSampleMetric} onChange={(event) => setExperimentSampleMetric(event.target.value)}>{experimentMetricNames.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
                <label><span>Aggregation</span><select value={experimentAggregation} onChange={(event) => setExperimentAggregation(event.target.value as "count" | "rate")}><option value="rate">Rate</option><option value="count">Event count</option></select></label>
                <label><span>Goal direction</span><select value={experimentGoalDirection} onChange={(event) => setExperimentGoalDirection(event.target.value as "increase" | "decrease")}><option value="increase">Increase</option><option value="decrease">Decrease</option></select></label>
                <label><span>Minimum sample / window</span><input type="number" min="1" step="1" value={experimentMinimumSample} onChange={(event) => setExperimentMinimumSample(event.target.value)} /></label>
                <label><span>Winner/regression absolute threshold {experimentAggregation === "rate" ? "(percentage points)" : "(events)"}</span><input type="number" min="0.000001" step="0.01" value={experimentMinimumAbsolute} onChange={(event) => setExperimentMinimumAbsolute(event.target.value)} /></label>
                <label><span>Winner/regression relative threshold (%)</span><input type="number" min="0" step="0.1" value={experimentMinimumRelative} onChange={(event) => setExperimentMinimumRelative(event.target.value)} /></label>
                <label><span>Neutral absolute band {experimentAggregation === "rate" ? "(percentage points)" : "(events)"}</span><input type="number" min="0" step="0.01" value={experimentNeutralAbsolute} onChange={(event) => setExperimentNeutralAbsolute(event.target.value)} /></label>
                <label><span>Neutral relative band (%)</span><input type="number" min="0" step="0.1" value={experimentNeutralRelative} onChange={(event) => setExperimentNeutralRelative(event.target.value)} /></label>
                <div className="economics-wide dossier-action-row"><button type="submit" className="button primary" disabled={Boolean(busy) || !resolvedExperimentSampleMetric || (experimentAggregation === "rate" && resolvedExperimentSampleMetric === experimentPrimaryMetric)}>{busy === "experiment:create-from-receipt" ? "Locking experiment…" : "Lock experiment + immutable baseline"}</button></div>
                <p className="economics-wide muted">Thresholds are persisted visibly inside this experiment. A result label describes the rule outcome only; it never becomes a revenue or causality claim.</p>
              </form>
            ) : (
              <div className="dossier-studio-unavailable"><strong>No experiment-ready verified action.</strong><p>First complete an action, independently verify its implementation postconditions, and ensure its locked measurement plan contains supported first-party metrics and equal-duration windows.</p></div>
            )}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Deterministic Opportunity Compiler · v9.43</p>
                <h2>One evidence-linked Next Best Action</h2>
                <p>Compiles only from canonical evidence. AI does not create triggers. Missing priority dimensions are excluded rather than replaced with zero, benchmarks, or model guesses. Action-specific commercial value is calculated only when measured evidence, an explicit business target and owner-reported economics are all present; those values remain scenarios, not forecasts or causal claims.</p>
              </div>
              <div className="button-row">
                <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={compileNextBestAction}>
                  {busy === "opportunities" ? "Compiling evidence…" : "Compile Next Best Action"}
                </button>
                <button type="button" className="button secondary" disabled={Boolean(busy) || !canonicalStrategy?.nextBestAction?.id} onClick={augmentStrategyWithAI}>
                  {busy === "ai-strategist" ? "Augmenting locked action…" : "Augment with AI Strategist"}
                </button>
              </div>
            </header>
            {canonicalStrategy?.runId ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Compiler run</span><strong>Opportunities</strong></div><b>{canonicalStrategy.opportunityCount ?? canonicalStrategy.opportunities?.length ?? 0}</b><small>Deterministic rules only</small></article>
                  <article><div><span>Next Best Action</span><strong>Action</strong></div><b>{canonicalStrategy.nextBestAction?.actionType || "Not proven"}</b><small>{canonicalStrategy.nextBestAction?.status || "No action passed evidence gate"}</small></article>
                  <article><div><span>Evidence gate</span><strong>Confidence</strong></div><b>{canonicalStrategy.nextBestAction?.confidence == null ? "—" : `${Number(canonicalStrategy.nextBestAction.confidence).toFixed(1)}%`}</b><small>{(canonicalStrategy.nextBestAction?.evidenceClaimIds || []).length} supporting claim(s)</small></article>
                  <article><div><span>Execution contract</span><strong>Risk / effort</strong></div><b>{canonicalStrategy.nextBestAction ? `${Math.round(Number(canonicalStrategy.nextBestAction.risk || 0) * 100)}% / ${Math.round(Number(canonicalStrategy.nextBestAction.effort || 0) * 100)}%` : "—"}</b><small>Policy constants, not market estimates</small></article>
                  <article><div><span>Commercial scenario</span><strong>Addressable GP</strong></div><b>{(() => { const value = canonicalStrategy.opportunities?.find((item) => item.id === canonicalStrategy.nextBestOpportunityId)?.expectedValue; return value?.high == null ? "Not quantified" : `${value.currency || "EUR"} ${Number(value.high).toLocaleString()} / mo`; })()}</b><small>{canonicalStrategy.opportunities?.find((item) => item.id === canonicalStrategy.nextBestOpportunityId)?.expectedValue?.scenarioKind === "addressable-target-gap" ? "Target-gap scenario · not a forecast" : "Requires action-specific commercial evidence"}</small></article>
                </div>
                {canonicalStrategy.nextBestAction ? (
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">NEXT BEST ACTION</p>
                    <h3>{canonicalStrategy.opportunities?.find((item) => item.id === canonicalStrategy.nextBestOpportunityId)?.title || canonicalStrategy.nextBestAction.objective || canonicalStrategy.nextBestAction.actionType}</h3>
                    <p>{canonicalStrategy.nextBestAction.reason}</p>
                    <small>Target: {canonicalStrategy.nextBestAction.target || "business"} · connector: {canonicalStrategy.nextBestAction.executionConnector || "manual-operator"} · reversible: {canonicalStrategy.nextBestAction.reversible ? "yes, exact rollback locked" : "no"}.</small>
                    {(() => { const value = canonicalStrategy.opportunities?.find((item) => item.id === canonicalStrategy.nextBestOpportunityId)?.expectedValue; return value?.high == null ? null : <p><strong>Addressable commercial scenario:</strong> {value.currency || "EUR"} {Number(value.low || 0).toLocaleString()}–{Number(value.high).toLocaleString()} monthly-equivalent. <span className="muted">{value.basis}</span></p>; })()}
                    {canonicalStrategy.nextBestAction.implementation ? <p><strong>Locked implementation:</strong> {JSON.stringify(canonicalStrategy.nextBestAction.implementation)}</p> : null}
                    {canonicalStrategy.nextBestAction.cost ? <p><strong>Locked cost:</strong> {JSON.stringify(canonicalStrategy.nextBestAction.cost)}</p> : null}
                  </article>
                ) : <div className="dossier-studio-unavailable"><strong>No evidence-ready action is proven.</strong>{(canonicalStrategy.missingEvidence || []).length ? <ul>{canonicalStrategy.missingEvidence?.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Collect or refresh the missing evidence rather than inventing a recommendation.</p>}</div>}
                {aiAugmentation && aiAugmentation.actionId === canonicalStrategy.nextBestAction?.id ? (
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">AI Strategist · v9.28 · {aiAugmentation.provenance || "ai-inference"}</p>
                    <h3>Evidence-locked implementation augmentation</h3>
                    <p>{aiAugmentation.augmentation?.executiveExplanation || "No explanation returned."}</p>
                    <small>{aiAugmentation.provider || "AI"} · {aiAugmentation.model || "model"} · action lock {String(aiAugmentation.actionContractHash || "").slice(0, 12)} · evidence packet {String(aiAugmentation.evidencePacketHash || "").slice(0, 12)}</small>
                    <div className="dossier-studio-evidence">
                      {(aiAugmentation.augmentation?.implementationSteps || []).map((step, index) => (
                        <article key={`${step.order || index}-${step.title || "step"}`}>
                          <div><strong>{step.order || index + 1}. {step.title || "Implementation step"}</strong><small>{step.basis || "implementation-judgment"} · {(step.evidenceIds || []).length} locked evidence claim(s)</small></div>
                          <b>{step.humanApprovalRequired === false ? "DRAFT" : "APPROVAL"}</b>
                          <i className="truth not-measured">AI draft</i>
                          <small>{step.instruction}</small>
                        </article>
                      ))}
                    </div>
                    {(aiAugmentation.augmentation?.assumptions || []).length ? <p className="muted">Unverified assumptions: {aiAugmentation.augmentation?.assumptions?.map((item) => item.statement).join(" · ")}</p> : null}
                    {(aiAugmentation.augmentation?.questionsForHuman || []).length ? <p className="muted">Human questions: {aiAugmentation.augmentation?.questionsForHuman?.join(" · ")}</p> : null}
                    <p className="muted">{aiAugmentation.boundary}</p>
                  </article>
                ) : canonicalStrategy.nextBestAction ? <p className="muted">No AI augmentation exists for this exact locked action yet. The deterministic action remains complete without AI.</p> : null}
                <div className="dossier-studio-evidence">
                  {(canonicalStrategy.opportunities || []).slice(0, 8).map((item, index) => (
                    <article key={item.id || `${item.ruleId}-${index}`}>
                      <div><strong>{item.title || item.ruleId || "Opportunity"}</strong><small>{item.ruleId || "rule"} · {(item.evidenceProviders || []).join(" + ") || "canonical evidence"}</small></div>
                      <b>{item.priorityScore == null ? "—" : `${Number(item.priorityScore).toFixed(1)}/100`}</b>
                      <i className="truth calculated">calculated</i>
                      <small>{item.componentCoveragePercent == null ? "" : `${Number(item.componentCoveragePercent).toFixed(1)}% score-component coverage`} · {item.expectedValue?.high == null ? item.expectedValue?.basis || "No action-specific value claim." : `${item.expectedValue.currency || "EUR"} ${Number(item.expectedValue.low || 0).toLocaleString()}–${Number(item.expectedValue.high).toLocaleString()} monthly-equivalent · ${item.expectedValue.basis}`}</small>
                    </article>
                  ))}
                </div>
                <p className="muted">{canonicalStrategy.boundary}</p>
                <p className="muted">{canonicalStrategy.legacyBoundary}</p>
              </>
            ) : <p className="muted">No canonical strategy run exists yet. Compile after the evidence, economics and constraint layers you actually have are current.</p>}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Connector Capability Framework · v9.29</p>
                <h2>Can this environment support the current action?</h2>
                <p>Discovers existing governed capabilities without executing them. A READY connector means the capability/environment exists; it does not mean Policy has authorized execution. Broad actions are never relabelled as executable when an adapter only supports a narrower operation.</p>
              </div>
              <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={refreshConnectorCapabilities}>
                {busy === "connectors" ? "Inspecting connector environment…" : "Refresh connector capabilities"}
              </button>
            </header>
            {canonicalConnectors?.runId ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Connector health</span><strong>Ready</strong></div><b>{canonicalConnectors.counts?.ready ?? 0}</b><small>Existing environment/capability is available</small></article>
                  <article><div><span>Connector health</span><strong>Degraded</strong></div><b>{canonicalConnectors.counts?.degraded ?? 0}</b><small>Implementation exists but a prerequisite/check is incomplete</small></article>
                  <article><div><span>Current action</span><strong>Direct matches</strong></div><b>{canonicalConnectors.counts?.directReadyMatches ?? 0}</b><small>Discovery itself is execution disabled; an authorized durable workflow may consume an exact ready adapter</small></article>
                  <article><div><span>Current action</span><strong>Partial matches</strong></div><b>{canonicalConnectors.counts?.partialMatches ?? 0}</b><small>Additional generation/configuration is required</small></article>
                </div>
                {canonicalConnectors.staleForCurrentAction ? (
                  <div className="dossier-studio-unavailable"><strong>Connector match is stale.</strong><p>The deterministic Next Best Action changed after this connector run. Refresh capabilities before relying on action-specific matches. No execution is possible from this panel.</p></div>
                ) : canonicalConnectors.nextBestActionId ? (
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">CURRENT CANONICAL ACTION</p>
                    <h3>{canonicalConnectors.nextBestActionType || "Action type unavailable"}</h3>
                    <p>Action {canonicalConnectors.nextBestActionId}. Connector discovery is scoped to this exact current Next Best Action; rerun after strategy changes.</p>
                  </article>
                ) : <div className="dossier-studio-unavailable"><strong>No current canonical action.</strong><p>Connector health is still recorded, but action-specific matching requires a compiled Next Best Action.</p></div>}
                <div className="dossier-studio-evidence">
                  {(canonicalConnectors.actionMatches || []).map((item) => (
                    <article key={`${item.actionId}-${item.connectorId}`}>
                      <div><strong>{item.connectorLabel || item.connectorId}</strong><small>{(item.capabilityIds || []).join(" · ") || "No direct capability"}</small></div>
                      <b>{String(item.state || "unknown").toUpperCase()}</b>
                      <i className={`truth ${item.state === "ready" ? "observed" : "not-measured"}`}>{item.automationReady ? "workflow adapter ready" : "execution disabled"}</i>
                      <small>{item.reason || "No match explanation."}{(item.blockers || []).length ? ` · Blockers: ${(item.blockers || []).join(" · ")}` : ""}</small>
                    </article>
                  ))}
                </div>
                <header className="dossier-studio-subhead"><p className="eyebrow">Connector inventory</p><h2>Existing capabilities only</h2></header>
                <div className="dossier-studio-evidence">
                  {(canonicalConnectors.states || []).map((item) => (
                    <article key={item.id || item.label}>
                      <div><strong>{item.label || item.id}</strong><small>{item.kind || "connector"} · {(item.capabilities || []).length} declared capability/ies</small></div>
                      <b>{String(item.health || "unknown").toUpperCase()}</b>
                      <i className={`truth ${item.health === "ready" ? "observed" : "not-measured"}`}>{item.executionMode || "framework-disabled"}</i>
                      <small>{item.boundary || "No connector boundary recorded."}</small>
                    </article>
                  ))}
                </div>
                <p className="muted">{canonicalConnectors.boundary}</p>
              </>
            ) : <p className="muted">Connector capabilities have not been refreshed for this business yet. Refreshing performs discovery only; it cannot publish, deploy, send, approve, or roll back anything.</p>}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Policy + Autonomy Engine · v9.30</p>
                <h2>Are we allowed to progress this exact action?</h2>
                <p>Evaluates the protected Next Best Action against the current connector run, owner/admin policy, action-scoped approval, risk, confidence, reversibility, budget certainty, forbidden action types and protected targets. This panel authorizes nothing by itself and cannot execute a connector.</p>
              </div>
              <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={evaluatePolicyAuthorization}>
                {busy === "policy:evaluate" ? "Evaluating policy…" : "Evaluate current authorization"}
              </button>
            </header>

            <form
              key={canonicalPolicy?.profile?.updatedAt || canonicalPolicy?.policyId || "policy-default"}
              className="provider-blueprint-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const maxMonthlySpend = policyNumber(form.get("maxMonthlySpend"));
                const maxRiskPercent = policyNumber(form.get("maxRiskPercent"));
                const minConfidence = policyNumber(form.get("minConfidence"));
                saveGrowthPolicySettings({
                  autonomyLevel: Number(form.get("autonomyLevel") || 2),
                  maxMonthlySpend,
                  currency: String(form.get("currency") || "EUR").trim().toUpperCase(),
                  maxRiskForAutomaticExecution: Math.max(0, Math.min(100, maxRiskPercent ?? 15)) / 100,
                  minConfidenceForAutomaticExecution: Math.max(0, Math.min(100, minConfidence ?? 90)),
                  requireReversibleForAutomaticExecution: form.get("requireReversible") === "on",
                  externalEffectsRequireApproval: form.get("externalApproval") === "on",
                  unknownCostBlocksAutomaticExecution: form.get("unknownCostBlocks") === "on",
                  forbiddenActionTypes: policyList(form.get("forbiddenActionTypes")),
                  protectedTargets: policyList(form.get("protectedTargets")),
                });
              }}
            >
              <label>
                Autonomy ceiling
                <select name="autonomyLevel" defaultValue={String(canonicalPolicy?.profile?.autonomyLevel ?? 2)}>
                  <option value="0">0 · Observe</option>
                  <option value="1">1 · Advisor</option>
                  <option value="2">2 · Copilot</option>
                  <option value="3">3 · Approval Autopilot</option>
                  <option value="4">4 · Safe Autopilot</option>
                  <option value="5">5 · Managed Autopilot</option>
                </select>
              </label>
              <label>
                Monthly automatic-execution ceiling
                <input name="maxMonthlySpend" type="number" min="0" step="0.01" defaultValue={canonicalPolicy?.profile?.maxMonthlySpend ?? ""} placeholder="Leave blank = no configured ceiling" />
              </label>
              <label>
                Currency
                <input name="currency" defaultValue={canonicalPolicy?.profile?.currency || "EUR"} maxLength={3} />
              </label>
              <label>
                Maximum automatic risk (%)
                <input name="maxRiskPercent" type="number" min="0" max="100" step="0.1" defaultValue={Math.round(Number(canonicalPolicy?.profile?.maxRiskForAutomaticExecution ?? 0.15) * 1000) / 10} />
              </label>
              <label>
                Minimum automatic confidence (%)
                <input name="minConfidence" type="number" min="0" max="100" step="0.1" defaultValue={canonicalPolicy?.profile?.minConfidenceForAutomaticExecution ?? 90} />
              </label>
              <label className="checkbox-row"><input name="requireReversible" type="checkbox" defaultChecked={canonicalPolicy?.profile?.requireReversibleForAutomaticExecution ?? true} /> Require reversible action for future automatic eligibility</label>
              <label className="checkbox-row"><input name="externalApproval" type="checkbox" defaultChecked={canonicalPolicy?.profile?.externalEffectsRequireApproval ?? true} /> Require human approval for external-effect connector actions</label>
              <label className="checkbox-row"><input name="unknownCostBlocks" type="checkbox" defaultChecked={canonicalPolicy?.profile?.unknownCostBlocksAutomaticExecution ?? true} /> Unknown action cost blocks future automatic eligibility</label>
              <label className="wide">
                Forbidden action types
                <textarea name="forbiddenActionTypes" rows={3} defaultValue={(canonicalPolicy?.profile?.forbiddenActionTypes || []).join("\n")} placeholder={"Examples:\ngbp.*\nwebsite.release.activate"} />
              </label>
              <label className="wide">
                Protected targets
                <textarea name="protectedTargets" rows={3} defaultValue={(canonicalPolicy?.profile?.protectedTargets || []).join("\n")} placeholder={"Exact target or prefix ending *\nexample.lt/checkout*"} />
              </label>
              <div className="wide dossier-action-row">
                <button type="submit" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove}>
                  {busy === "policy:save-policy" ? "Saving policy…" : "Save policy + re-evaluate"}
                </button>
                {!data.access?.canApprove ? <small>Only workspace owners/admins can change policy or approve actions.</small> : null}
              </div>
            </form>

            {canonicalPolicy?.staleForCurrentAction ? (
              <div className="dossier-studio-unavailable"><strong>Policy authorization is stale.</strong><p>The Next Best Action or connector discovery changed after the last policy run. Re-evaluate before treating any authorization state as current.</p></div>
            ) : canonicalPolicy?.authorization ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Authorization</span><strong>Decision</strong></div><b>{String(canonicalPolicy.authorization.state || "unknown").toUpperCase()}</b><small>Policy evaluation execution remains disabled; an authorized durable workflow consumes the locked snapshot.</small></article>
                  <article><div><span>Policy</span><strong>Autonomy</strong></div><b>{canonicalPolicy.authorization.autonomyLevel ?? canonicalPolicy.profile?.autonomyLevel ?? 2}</b><small>{canonicalPolicy.authorization.autonomyLabel || "Policy ceiling"}</small></article>
                  <article><div><span>Connector</span><strong>Selected match</strong></div><b>{canonicalPolicy.authorization.connectorLabel || "—"}</b><small>{canonicalPolicy.authorization.connectorMatchState || "No ready connector"}</small></article>
                  <article><div><span>Human approval</span><strong>Status</strong></div><b>{String(canonicalPolicy.authorization.approvalStatus || "none").toUpperCase()}</b><small>Approval is hash-bound to the protected action contract</small></article>
                </div>
                <article className="provider-blueprint-summary">
                  <p className="eyebrow">CURRENT PROTECTED ACTION</p>
                  <h3>{canonicalPolicy.authorization.actionType || canonicalStrategy?.nextBestAction?.actionType || "No action"}</h3>
                  <p>Action {canonicalPolicy.authorization.actionId || "—"} · contract {canonicalPolicy.authorization.actionContractHash ? `${canonicalPolicy.authorization.actionContractHash.slice(0, 16)}…` : "unavailable"} · connector run {canonicalPolicy.authorization.connectorRunId || "none"}.</p>
                </article>
                <div className="dossier-studio-evidence">
                  {(canonicalPolicy.authorization.gates || []).map((item) => (
                    <article key={item.id || item.label}>
                      <div><strong>{item.label || item.id}</strong><small>{item.hardBlock ? "hard policy gate" : "authorization gate"}</small></div>
                      <b>{String(item.state || "unknown").toUpperCase()}</b>
                      <i className={`truth ${item.state === "pass" ? "observed" : "not-measured"}`}>{item.state || "unknown"}</i>
                      <small>{item.note || "No gate note."}</small>
                    </article>
                  ))}
                </div>
                {(canonicalPolicy.authorization.blockers || []).length ? <p className="muted"><strong>Blockers:</strong> {(canonicalPolicy.authorization.blockers || []).join(" · ")}</p> : null}
                {(canonicalPolicy.authorization.reasons || []).length ? <p className="muted"><strong>Decision basis:</strong> {(canonicalPolicy.authorization.reasons || []).join(" · ")}</p> : null}
                <div className="provider-blueprint-form">
                  <label className="wide">
                    Approval note
                    <input value={policyApprovalNote} onChange={(event) => setPolicyApprovalNote(event.target.value)} placeholder="Optional owner/admin approval note" />
                  </label>
                  <div className="wide dossier-action-row">
                    <button type="button" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove || !canonicalPolicy.authorization.actionId} onClick={() => approveCurrentActionPolicy(policyApprovalNote)}>
                      {busy === "policy:approve-action" ? "Recording approval…" : "Approve this exact action contract"}
                    </button>
                    <button type="button" className="button ghost" disabled={Boolean(busy) || !data.access?.canApprove || !canonicalPolicy.authorization.actionId} onClick={() => revokeCurrentActionPolicy(policyApprovalNote)}>
                      {busy === "policy:revoke-approval" ? "Revoking…" : "Revoke action approval"}
                    </button>
                  </div>
                </div>
                <p className="muted">{canonicalPolicy.boundary || canonicalPolicy.authorization.boundary}</p>
              </>
            ) : (
              <div className="dossier-studio-unavailable"><strong>No current policy authorization run.</strong><p>Save a business policy or evaluate the safe default policy after compiling the Next Best Action and refreshing connector capabilities. No execution is possible from this panel.</p></div>
            )}

            <section className="dossier-section-card">
              <header className="dossier-section-heading">
                <div>
                  <p className="eyebrow">Cloudflare-Native Execution Orchestration · v9.36 · D1 Audit Ledger · Governed Rollback v9.35</p>
                  <h3>Dispatch the authorized action through one business coordinator</h3>
                  <p>Queue delivery is at-least-once, one named Durable Object serializes each business, and a Cloudflare Workflow applies only bounded retries permitted by the immutable D1 action and authorization snapshot. The Durable Workflow + Execution Orchestration · v9.31 state machine remains the D1 source of truth beneath v9.36. If the complete native binding set is absent, Growth OS reports the fallback and lets the operator Run one leased execution attempt.</p>
                </div>
                <button type="button" className="button secondary" disabled={Boolean(busy) || !canonicalPolicy?.authorization?.actionId} onClick={() => workflowOperation("enqueue-current")}>
                  {busy === "workflow:enqueue-current" ? "Creating workflow…" : "Create / recover durable workflow"}
                </button>
              </header>
              {canonicalExecution?.staleForCurrentAction ? (
                <div className="dossier-studio-unavailable"><strong>Workflow belongs to an older action.</strong><p>Historical execution state is preserved, but it is not projected onto the current Next Best Action. Create a new workflow after the current action is authorized.</p></div>
              ) : canonicalExecution?.workflow ? (
                <>
                  <div className="provider-measurement-table">
                    <article><div><span>Workflow</span><strong>State</strong></div><b>{String(canonicalExecution.workflow.state || canonicalExecution.state || "unknown").toUpperCase()}</b><small>{canonicalExecution.workflow.id || canonicalExecution.workflowId}</small></article>
                    <article><div><span>Connector</span><strong>Frozen adapter</strong></div><b>{canonicalExecution.workflow.connectorId || canonicalExecution.connectorId || "manual"}</b><small>Connector/policy are not recomputed inside execution</small></article>
                    <article><div><span>Attempts</span><strong>Lease-safe retries</strong></div><b>{canonicalExecution.workflow.attemptCount || 0}/{canonicalExecution.workflow.maxAttempts || 1}</b><small>{canonicalExecution.workflow.retrySafety || "manual"}</small></article>
                    <article><div><span>Delivery plane</span><strong>Dispatch</strong></div><b>{String(canonicalExecution.orchestration?.mode || "not-dispatched").toUpperCase()}</b><small>{canonicalExecution.orchestration ? `${String(canonicalExecution.orchestration.status || "created").toUpperCase()} · ${canonicalExecution.orchestration.nativeInstanceId || "D1 fallback"}` : "Binding readiness is evaluated when execution is dispatched"}</small></article>
                    <article><div><span>Verification</span><strong>Required</strong></div><b>{canonicalExecution.verificationRequired ? "YES" : "PENDING"}</b><small>v9.31 success ≠ verified postcondition</small></article>
                  </div>
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">IMMUTABLE EXECUTION SNAPSHOT</p>
                    <h3>{canonicalExecution.workflow.actionType || canonicalStrategy?.nextBestAction?.actionType || "Canonical action"}</h3>
                    <p>Authorization run {canonicalExecution.workflow.authorizationRunId || "—"} · authorization snapshot {canonicalExecution.workflow.authorizationSnapshotHash ? `${canonicalExecution.workflow.authorizationSnapshotHash.slice(0, 16)}…` : "—"} · action hash {canonicalExecution.workflow.actionContractHash ? `${canonicalExecution.workflow.actionContractHash.slice(0, 16)}…` : "—"}.</p>
                    {canonicalExecution.workflow.actionType === "website.release.rollback" ? (
                      <p><strong>Exact rollback lock:</strong> source workflow {String(canonicalExecution.workflow.actionSnapshot?.implementation?.sourceWorkflowId || canonicalExecution.workflow.input?.sourceWorkflowId || "—")} · source release {String(canonicalExecution.workflow.actionSnapshot?.implementation?.sourceReleaseId || canonicalExecution.workflow.input?.sourceReleaseId || "—")} → target release {String(canonicalExecution.workflow.actionSnapshot?.implementation?.targetReleaseId || canonicalExecution.workflow.input?.targetReleaseId || "—")}.</p>
                    ) : null}
                    {canonicalExecution.workflow.waitingReason ? <p><strong>Waiting:</strong> {canonicalExecution.workflow.waitingReason}</p> : null}
                    {canonicalExecution.workflow.lastError ? <p><strong>Last error:</strong> {canonicalExecution.workflow.lastError}</p> : null}
                    {canonicalExecution.orchestration ? <p><strong>Orchestration receipt:</strong> {canonicalExecution.orchestration.id || "—"} · {String(canonicalExecution.orchestration.status || "created").toUpperCase()} · coordinator {canonicalExecution.orchestration.coordinatorKey || "D1 fallback"}{canonicalExecution.orchestration.lastError ? ` · ${canonicalExecution.orchestration.lastError}` : ""}</p> : null}
                  </article>
                  <div className="dossier-studio-evidence">
                    {(canonicalExecution.events || []).slice(-8).map((event) => (
                      <article key={`${event.sequence}-${event.eventType}`}>
                        <div><strong>{event.eventType || "workflow event"}</strong><small>#{event.sequence || "?"} · {event.actor || "system"}</small></div>
                        <b>{String(event.toState || "").toUpperCase()}</b>
                        <i className="truth observed">durable</i>
                        <small>{event.note || "State transition recorded."}</small>
                      </article>
                    ))}
                  </div>
                  <div className="dossier-action-row">
                    <input value={workflowOperatorNote} onChange={(event) => setWorkflowOperatorNote(event.target.value)} placeholder="Operator note for manual completion, cancellation or rollback intent" />
                    <button type="button" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove || canonicalExecution.workflow.state !== "queued"} onClick={() => workflowOperation("execute-once", { workflowId: canonicalExecution.workflow?.id || canonicalExecution.workflowId })}>{busy === "workflow:execute-once" ? "Dispatching…" : "Dispatch governed execution"}</button>
                    {["waiting-human", "failed", "dead-letter"].includes(String(canonicalExecution.workflow.state || "")) && canonicalExecution.workflow.connectorId !== "manual-operator" ? (
                      <>
                        {canonicalExecution.workflow.reconciliationRequired || Number(canonicalExecution.workflow.attemptCount || 0) >= Number(canonicalExecution.workflow.maxAttempts || 1) ? <label className="checkbox-row"><input type="checkbox" checked={workflowReconciled} onChange={(event) => setWorkflowReconciled(event.target.checked)} /> I reconciled the external connector and confirmed a retry will not duplicate its side effect.</label> : null}
                        <button type="button" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove || ((canonicalExecution.workflow.reconciliationRequired || Number(canonicalExecution.workflow.attemptCount || 0) >= Number(canonicalExecution.workflow.maxAttempts || 1)) && !workflowReconciled)} onClick={() => workflowOperation("resume", { workflowId: canonicalExecution.workflow?.id || canonicalExecution.workflowId, note: workflowOperatorNote, reconciled: workflowReconciled })}>Re-queue immutable workflow</button>
                      </>
                    ) : null}
                    <button type="button" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove || canonicalExecution.workflow.state !== "waiting-human"} onClick={() => workflowOperation("complete-human", { workflowId: canonicalExecution.workflow?.id || canonicalExecution.workflowId, note: workflowOperatorNote })}>Record manual execution</button>
                    <button type="button" className="button ghost" disabled={Boolean(busy) || !data.access?.canApprove || ["succeeded", "rollback-requested", "rolled-back", "cancelled"].includes(String(canonicalExecution.workflow.state || ""))} onClick={() => workflowOperation("cancel", { workflowId: canonicalExecution.workflow?.id || canonicalExecution.workflowId, note: workflowOperatorNote })}>Cancel workflow</button>
                    <button type="button" className="button ghost" disabled={Boolean(busy) || !data.access?.canApprove || canonicalExecution.workflow.state !== "succeeded" || canonicalExecution.workflow.actionType !== "website.release.activate"} onClick={() => workflowOperation("request-rollback", { workflowId: canonicalExecution.workflow?.id || canonicalExecution.workflowId, note: workflowOperatorNote })}>Request rollback · compile governed action</button>
                  </div>
                  <p className="muted">{canonicalExecution.orchestration?.boundary || canonicalExecution.boundary || "Durable execution state only. Independent verification is a separate phase."}</p>
                </>
              ) : (
                <div className="dossier-studio-unavailable"><strong>No durable workflow for the current action.</strong><p>Only an authorized current action can become a workflow. Manual-only policy creates a durable WAITING-HUMAN handoff; eligible direct connector actions create a QUEUED workflow.</p></div>
              )}
            </section>
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Closed-Loop Execution Receipts · v9.34 · Governed Rollback v9.35 · Formal Verification Receipts · v9.32 foundation</p>
                <h2>Verify implementation, then measure the defined outcome window</h2>
                <p>A successful workflow is only an execution report. Growth OS performs a fresh connector/platform/public observation and returns VERIFIED / FAILED / INCONCLUSIVE, then keeps later metric movement separate and explicitly non-causal.</p>
              </div>
              <button
                type="button"
                className="button primary"
                disabled={Boolean(busy) || !business?.id || canonicalExecution?.workflow?.state !== "succeeded" || canonicalExecution?.staleForCurrentAction}
                onClick={() => verificationOperation("verify-workflow", { workflowId: canonicalExecution?.workflow?.id || canonicalExecution?.workflowId })}
              >
                {busy === "verification:verify-workflow" ? "Verifying postcondition…" : "Verify successful workflow"}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={Boolean(busy) || !business?.id || canonicalVerification?.status !== "verified" || canonicalVerification?.staleForCurrentWorkflow || canonicalVerification?.measurement?.method !== "privacy-analytics-window-comparison"}
                onClick={() => verificationOperation("measure-receipt", { receiptId: canonicalVerification?.receiptId })}
              >
                {busy === "verification:measure-receipt" ? "Measuring defined window…" : "Measure outcome window"}
              </button>
            </header>
            {canonicalVerification?.receiptId && !canonicalVerification.staleForCurrentWorkflow ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Receipt</span><strong>Status</strong></div><b>{String(canonicalVerification.status || "pending").toUpperCase()}</b><small>{canonicalVerification.receiptId}</small></article>
                  <article><div><span>Verifier</span><strong>Fresh observer</strong></div><b>{canonicalVerification.verifierType || "unknown"}</b><small>{canonicalVerification.checkedAt || "Not checked yet"}</small></article>
                  <article><div><span>Implementation</span><strong>Postcondition</strong></div><b>{canonicalVerification.implementationPostconditionVerified ? "VERIFIED" : "NOT VERIFIED"}</b><small>Independent from workflow success</small></article>
                  <article><div><span>Outcome</span><strong>Measurement</strong></div><b>{String(canonicalVerification.measurement?.status || "not-applicable").toUpperCase()}</b><small>Longer-term impact remains separate from implementation proof</small></article>
                </div>
                <div className="dossier-studio-evidence">
                  {(canonicalVerification.checks || []).map((check) => (
                    <article key={check.id || check.label}>
                      <div><strong>{check.label || check.id || "Verification check"}</strong><small>{check.required ? "required postcondition" : "informational"}</small></div>
                      <b>{String(check.state || "unknown").toUpperCase()}</b>
                      <i className={`truth ${check.state === "pass" ? "observed" : "not-measured"}`}>{check.state || "unknown"}</i>
                      <small>{check.note || `Expected ${String(check.expected ?? "")}; observed ${String(check.observed ?? "")}.`}</small>
                    </article>
                  ))}
                </div>
                {canonicalVerification.measurement?.delayed ? <p className="muted"><strong>Delayed measurement plan:</strong> {canonicalVerification.measurement.delayed}</p> : null}
                {canonicalVerification.measurement?.earliestMeasureAt ? <p className="muted"><strong>Earliest complete comparison:</strong> {String(canonicalVerification.measurement.earliestMeasureAt)}</p> : null}
                {canonicalVerification.measurement?.baseline && canonicalVerification.measurement?.outcome ? <p className="muted"><strong>Observed window counts:</strong> baseline {JSON.stringify(canonicalVerification.measurement.baseline)} · outcome {JSON.stringify(canonicalVerification.measurement.outcome)} · direction {String(canonicalVerification.measurement.direction || "unknown")}.</p> : null}
                {canonicalVerification.measurement?.causality ? <p className="muted"><strong>Causality boundary:</strong> {canonicalVerification.measurement.causality}</p> : null}
                <p className="muted">{canonicalVerification.boundary || "Verification proves implementation postconditions only; later business/search outcomes need separate measurement."}</p>
              </>
            ) : canonicalVerification?.staleForCurrentWorkflow ? (
              <div className="dossier-studio-unavailable"><strong>Verification receipt is historical.</strong><p>The latest receipt belongs to an older workflow/action and is intentionally not projected onto the current Next Best Action.</p></div>
            ) : (
              <div className="dossier-studio-unavailable"><strong>No verification receipt for the current workflow.</strong><p>Complete a durable workflow first, then run a fresh independent verifier. Manual completion without an independent observer will remain INCONCLUSIVE.</p></div>
            )}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Continuous Monitoring + Policy-Governed Autopilot · v9.57</p>
                <h2>Observe meaningful drift, then react through the existing policy boundary</h2>
                <p>Compares deterministic evidence fingerprints across website, entity, verification, connectors, first-party Google data and business outcomes. When Continuous Autopilot is explicitly enabled, material changes may recompile the canonical Next Best Action and re-evaluate policy. Paid DataForSEO/backlink/SERP refresh is never triggered by this profile.</p>
              </div>
              <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={() => monitoringOperation("run-now") }>
                {busy === "monitoring:run-now" ? "Refreshing monitored evidence…" : "Run monitoring cycle now"}
              </button>
            </header>
            <form
              className="dossier-action-row"
              key={`monitoring-profile:${canonicalMonitoring?.runId || "none"}:${(canonicalMonitoring?.sources || []).join(",")}`}
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const sources = ["website", "entity", "verification", "connectors", "search-console", "performance", "business-profile", "business-outcomes"].filter((source) => form.get(source) === "on");
                monitoringOperation("save-profile", {
                  profile: {
                    enabled: form.get("enabled") === "on",
                    cadenceHours: Number(form.get("cadenceHours") || 24),
                    sources,
                    continuousAutopilotEnabled: form.get("continuousAutopilotEnabled") === "on",
                    paidExternalEnabled: false,
                  },
                });
              }}
            >
              <label><input type="checkbox" name="enabled" defaultChecked={canonicalMonitoring?.profile?.enabled !== false} /> enabled</label>
              <label>cadence <input type="number" name="cadenceHours" min="1" max="720" defaultValue={canonicalMonitoring?.profile?.cadenceHours || 24} style={{ width: 80 }} /> h</label>
              {["website", "entity", "verification", "connectors", "search-console", "performance", "business-profile", "business-outcomes"].map((source) => (
                <label key={source}><input type="checkbox" name={source} defaultChecked={(canonicalMonitoring?.sources || ["website", "entity", "verification", "connectors", "business-outcomes"]).includes(source)} /> {source}</label>
              ))}
              <label><input type="checkbox" name="continuousAutopilotEnabled" defaultChecked={canonicalMonitoring?.profile?.continuousAutopilotEnabled === true} /> Continuous Autopilot</label>
              <button type="submit" className="button secondary" disabled={Boolean(busy) || !data.access?.canApprove}>{busy === "monitoring:save-profile" ? "Saving…" : "Save monitor profile"}</button>
            </form>
            {canonicalMonitoring?.runId ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Snapshot</span><strong>Evidence points</strong></div><b>{canonicalMonitoring.pointCount || 0}</b><small>{canonicalMonitoring.baseline ? "baseline run" : `${canonicalMonitoring.changeCount || 0} change(s)`}</small></article>
                  <article><div><span>Drift</span><strong>Regressions</strong></div><b>{canonicalMonitoring.regressionCount || 0}</b><small>{canonicalMonitoring.criticalCount || 0} critical · {canonicalMonitoring.highCount || 0} high</small></article>
                  <article><div><span>Drift</span><strong>Recoveries</strong></div><b>{canonicalMonitoring.recoveryCount || 0}</b><small>Observed recovery is not causal attribution</small></article>
                  <article><div><span>Verification</span><strong>Regression</strong></div><b>{canonicalMonitoring.verificationRegressed ? "YES" : "NO"}</b><small>Only a fresh verification receipt can invalidate VERIFIED state</small></article>
                </div>
                {(canonicalMonitoring.requiresStrategyRecompile || canonicalMonitoring.requiresPolicyReevaluation) ? (
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">FOLLOW-UP REQUIRED</p>
                    <h3>{canonicalMonitoring.requiresStrategyRecompile ? "Strategy evidence changed" : "Authorization context changed"}</h3>
                    <p>{canonicalMonitoring.requiresStrategyRecompile ? "Material monitored evidence changed. If Continuous Autopilot is enabled, Growth OS may recompile the deterministic Opportunity Compiler and then re-evaluate the existing policy; otherwise this remains an operator follow-up." : "Connector/verification state changed. Policy must be re-evaluated before relying on the old authorization result."}</p>
                    <p><strong>Monitoring never creates approval. Only an already-approved action or a Level 4/5 action proven automatic-eligible by deterministic policy can be dispatched.</strong></p>
                  </article>
                ) : null}
                {canonicalMonitoring.autopilot ? (
                  <article className="provider-blueprint-summary">
                    <p className="eyebrow">CONTINUOUS AUTOPILOT</p>
                    <h3>{String(canonicalMonitoring.autopilot.status || "observed").toUpperCase()} · {String(canonicalMonitoring.autopilot.executionDisposition || "not-requested")}</h3>
                    <p>{canonicalMonitoring.autopilot.note || "Autopilot reaction recorded from the latest monitored drift."}</p>
                    <p><strong>Policy:</strong> {canonicalMonitoring.autopilot.policyDecision || "not evaluated"}{canonicalMonitoring.autopilot.workflowId ? ` · workflow ${canonicalMonitoring.autopilot.workflowId}` : ""}{canonicalMonitoring.autopilot.dispatchId ? ` · dispatch ${canonicalMonitoring.autopilot.dispatchId}` : ""}</p>
                  </article>
                ) : null}
                <div className="dossier-studio-evidence">
                  {(canonicalMonitoring.changes || []).slice(0, 30).map((change, index) => (
                    <article key={change.id || `${change.field}-${index}`}>
                      <div><strong>{change.field || "Monitored evidence"}</strong><small>{change.source || "source"} · {String(change.changeType || "changed").toUpperCase()}</small></div>
                      <b>{String(change.severity || "low").toUpperCase()}</b>
                      <i className={`truth ${change.changeType === "recovery" ? "observed" : change.changeType === "regression" ? "not-measured" : "calculated"}`}>{change.changeType || "changed"}</i>
                      <small>{change.note || "Deterministic fingerprint changed."}</small>
                    </article>
                  ))}
                </div>
                <p className="muted">Run {canonicalMonitoring.runId} · snapshot {canonicalMonitoring.snapshotHash ? `${canonicalMonitoring.snapshotHash.slice(0, 16)}…` : "—"}. {canonicalMonitoring.boundary}</p>
              </>
            ) : (
              <div className="dossier-studio-unavailable"><strong>No monitoring baseline yet.</strong><p>Run the first cycle to establish a deterministic baseline. The first run creates no historical drift claim. Search Console, GBP and performance are opt-in; rolling business outcomes are enabled by default. Continuous Autopilot remains off until you explicitly enable it.</p></div>
            )}
          </section>

          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Deterministic entity consistency · v9.25</p>
                <h2>Maps ↔ website ↔ JSON-LD identity checks</h2>
                <p>Refreshes the existing surgical website observer, then compares only stored source evidence. Results are MATCH / MISMATCH / MISSING / UNKNOWN. This is not a GEO ranking or AI-citation score.</p>
              </div>
              <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={runEntityConsistencyEvidence}>
                {busy === "entity-evidence" ? "Checking entity consistency…" : "Check entity consistency"}
              </button>
            </header>
            {canonicalEntity?.comparisons?.length ? (
              <>
                <div className="provider-measurement-table">
                  <article><div><span>Entity checks</span><strong>MATCH</strong></div><b>{canonicalEntity.counts?.MATCH ?? 0}</b><small>Observed values agree after deterministic normalization</small></article>
                  <article><div><span>Entity checks</span><strong>MISMATCH</strong></div><b>{canonicalEntity.counts?.MISMATCH ?? 0}</b><small>Both sides exist and disagree</small></article>
                  <article><div><span>Entity checks</span><strong>MISSING</strong></div><b>{canonicalEntity.counts?.MISSING ?? 0}</b><small>Expected comparison side is absent</small></article>
                  <article><div><span>Entity checks</span><strong>UNKNOWN</strong></div><b>{canonicalEntity.counts?.UNKNOWN ?? 0}</b><small>Insufficient or unsafe-to-normalize evidence</small></article>
                </div>
                <div className="dossier-studio-evidence">
                  {canonicalEntity.comparisons.map((item, index) => (
                    <article key={item.id || `${item.dimension}-${index}`}>
                      <div>
                        <strong>{item.dimension || item.id || "Entity comparison"}</strong>
                        <small>{item.left?.label || "left"} ↔ {item.right?.label || "right"} · {(item.evidenceClaimIds || []).length} source claim(s)</small>
                      </div>
                      <b>{item.status || "UNKNOWN"}</b>
                      <i className={`truth ${item.status === "MATCH" ? "observed" : "not-measured"}`}>{item.status || "UNKNOWN"}</i>
                      <small>{item.note || item.normalization || "Deterministic comparison."}</small>
                    </article>
                  ))}
                </div>
                <p className="muted">{canonicalEntity.boundary || "Entity consistency boundary enforced."}</p>
              </>
            ) : (
              <p className="muted">No canonical entity-comparison run exists yet. Maps evidence can remain available while website/schema sides are missing or unknown.</p>
            )}
          </section>
          {canonicalPerformance ? (
            <section className="provider-blueprint-panel">
              <header>
                <div>
                  <p className="eyebrow">Canonical performance evidence · v9.24</p>
                  <h2>Lab diagnostics and real-user field data stay separate</h2>
                  <p>
                    Lighthouse is a controlled mobile lab run. CrUX is aggregated real-user phone field data. TBT is lab-only and is never substituted for INP. Missing CrUX remains unknown.
                  </p>
                </div>
                <button
                  type="button"
                  className="button primary"
                  disabled={Boolean(busy) || !business?.id}
                  onClick={runPerformanceEvidence}
                >
                  {busy === "performance-evidence" ? "Measuring performance…" : "Measure performance evidence"}
                </button>
              </header>
              <div className="provider-measurement-table">
                <article>
                  <div><span>Lighthouse lab</span><strong>Mobile score</strong></div>
                  <b>{canonicalPerformance.lab?.mobileScore ?? "—"}</b>
                  <small>{canonicalPerformance.lab?.status || "unknown"} · {canonicalPerformance.lab?.url || "No current lab run"}</small>
                </article>
                <article>
                  <div><span>Lighthouse lab</span><strong>LCP / TBT / CLS</strong></div>
                  <b>{canonicalPerformance.lab?.lcpMs == null ? "—" : `${Math.round(Number(canonicalPerformance.lab.lcpMs))} ms`}</b>
                  <small>TBT {canonicalPerformance.lab?.tbtMs == null ? "—" : `${Math.round(Number(canonicalPerformance.lab.tbtMs))} ms`} · CLS {canonicalPerformance.lab?.cls == null ? "—" : Number(canonicalPerformance.lab.cls).toFixed(3)}</small>
                </article>
                {(() => {
                  const preferred = canonicalPerformance.field?.preferredGranularity === "url" ? canonicalPerformance.field.url : canonicalPerformance.field?.preferredGranularity === "origin" ? canonicalPerformance.field.origin : canonicalPerformance.field?.url || canonicalPerformance.field?.origin;
                  return (
                    <>
                      <article>
                        <div><span>CrUX field · {canonicalPerformance.field?.preferredGranularity || "none"}</span><strong>LCP p75</strong></div>
                        <b>{preferred?.lcpP75Ms == null ? "—" : `${Math.round(Number(preferred.lcpP75Ms))} ms`}</b>
                        <small>{preferred?.status || "unknown"} · phone · {preferred?.collectionPeriodStart || "?"}–{preferred?.collectionPeriodEnd || "?"}</small>
                      </article>
                      <article>
                        <div><span>CrUX field</span><strong>INP p75</strong></div>
                        <b>{preferred?.inpP75Ms == null ? "—" : `${Math.round(Number(preferred.inpP75Ms))} ms`}</b>
                        <small>Real-user responsiveness; never inferred from TBT</small>
                      </article>
                      <article>
                        <div><span>CrUX field</span><strong>CLS p75</strong></div>
                        <b>{preferred?.clsP75 == null ? "—" : Number(preferred.clsP75).toFixed(3)}</b>
                        <small>Real-user visual stability</small>
                      </article>
                      <article>
                        <div><span>Core Web Vitals</span><strong>Field assessment</strong></div>
                        <b>{preferred?.coreWebVitals?.passes === true ? "PASS" : preferred?.coreWebVitals?.passes === false ? "NOT PASSING" : "UNKNOWN"}</b>
                        <small>LCP {preferred?.coreWebVitals?.lcp || "unknown"} · INP {preferred?.coreWebVitals?.inp || "unknown"} · CLS {preferred?.coreWebVitals?.cls || "unknown"}</small>
                      </article>
                    </>
                  );
                })()}
              </div>
              <p className="muted">{canonicalPerformance.boundary || "Performance evidence boundary enforced."}</p>
            </section>
          ) : (
            <section className="provider-blueprint-panel">
              <header>
                <div>
                  <p className="eyebrow">Canonical performance evidence · v9.24</p>
                  <h2>Measure Lighthouse + CrUX without mixing lab and field</h2>
                  <p>Runs server-side performance evidence for the confirmed business website. CrUX absence remains unknown rather than receiving a synthetic field score.</p>
                </div>
                <button type="button" className="button primary" disabled={Boolean(busy) || !business?.id} onClick={runPerformanceEvidence}>
                  {busy === "performance-evidence" ? "Measuring performance…" : "Measure performance evidence"}
                </button>
              </header>
            </section>
          )}
          {canonicalExternal?.run ? (
            <section className="provider-blueprint-panel">
              <header>
                <div>
                  <p className="eyebrow">Canonical external evidence · v9.23</p>
                  <h2>Third-party market and authority baseline</h2>
                  <p>
                    External provider values are stored as scoped <strong>external-dataset</strong> evidence. They remain separate from Search Console first-party data, direct website observations and AI inference.
                  </p>
                </div>
              </header>
              <div className="provider-measurement-table">
                <article>
                  <div><span>SERP</span><strong>Target position</strong></div>
                  <b>{canonicalExternal.serp?.targetPosition ?? (canonicalExternal.serp?.targetFound === false ? `Not in top ${canonicalExternal.serp?.resultWindow || "window"}` : "—")}</b>
                  <small>{canonicalExternal.serp?.query || "No measured query"} · {canonicalExternal.serp?.location || "scope unavailable"}</small>
                </article>
                <article>
                  <div><span>Keyword database</span><strong>Ranking keywords</strong></div>
                  <b>{canonicalExternal.keywords?.databaseKeywordCount ?? "—"}</b>
                  <small>Returned sample: {canonicalExternal.keywords?.returnedKeywords ?? 0} rows · sample volume {canonicalExternal.keywords?.returnedSampleSearchVolume ?? 0}</small>
                </article>
                <article>
                  <div><span>Backlink index</span><strong>Referring domains</strong></div>
                  <b>{canonicalExternal.authority?.referringDomains ?? "—"}</b>
                  <small>{canonicalExternal.authority?.backlinks ?? "—"} backlinks · provider rank {canonicalExternal.authority?.providerRank ?? "—"}</small>
                </article>
                <article>
                  <div><span>30-day backlink index</span><strong>New / lost</strong></div>
                  <b>{canonicalExternal.authority?.newBacklinks30d ?? "—"} / {canonicalExternal.authority?.lostBacklinks30d ?? "—"}</b>
                  <small>Index movement only; source URLs still require verification</small>
                </article>
                <article>
                  <div><span>External OnPage</span><strong>Provider check</strong></div>
                  <b>{canonicalExternal.onPageVerification?.statusCode ?? "—"}</b>
                  <small>Provider score {canonicalExternal.onPageVerification?.providerScore ?? "—"} · failed checks {canonicalExternal.onPageVerification?.failedCheckCount ?? "—"}; not the Growth OS website truth score</small>
                </article>
                <article>
                  <div><span>Provider run</span><strong>Measured datasets</strong></div>
                  <b>{canonicalExternal.run.measuredDatasetIds?.length || 0}</b>
                  <small>{canonicalExternal.run.profile || "unknown"} · ${Number(canonicalExternal.run.totalCostUsd || 0).toFixed(4)} reported cost · {canonicalExternal.run.requestCount || 0} requests</small>
                </article>
              </div>
              <p className="muted">
                Search volume is provider database data, not exact people or Search Console impressions. Backlink counts are provider-index observations, not links created by Growth OS. SERP positions apply only to their stored query/location/language/device/capture scope.
              </p>
            </section>
          ) : null}
          {canonicalEvidence?.claims?.length ? (
            <>
              <header className="dossier-studio-subhead">
                <p className="eyebrow">Canonical truth registry</p>
                <h2>Scoped evidence claims</h2>
              </header>
              <div className="dossier-studio-evidence">
                {canonicalEvidence.claims.slice(0, 80).map((claim) => (
                  <article key={claim.id}>
                    <div>
                      <strong>{claim.field}</strong>
                      <small>{claim.provider} · {claim.provenance} · {Math.round(claim.confidence)}% confidence</small>
                    </div>
                    <b>{claim.valueText || claim.valueJson.slice(0, 240)}</b>
                    <i className={`truth ${claim.qualityState === "verified" || claim.qualityState === "supported" ? "observed" : "not-measured"}`}>
                      {claim.qualityState}
                    </i>
                  </article>
                ))}
              </div>
            </>
          ) : null}
          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Surgical Website Evidence · v9.21</p>
                <h2>Observe the website without inventing an SEO score</h2>
                <p>
                  Fetches only public website evidence: HTTP delivery, redirects, robots, sitemap,
                  title/meta/H1, canonical, indexability, language, schema types, links, images,
                  forms, click-to-call/email, booking and ordering signals. Every observation is
                  persisted as a scoped canonical evidence claim. Missing values stay missing.
                </p>
              </div>
              <button
                type="button"
                className="button primary"
                disabled={Boolean(busy) || !business?.id}
                onClick={runSurgicalWebsiteEvidence}
              >
                {busy === "website-evidence" ? "Observing website…" : "Observe website evidence"}
              </button>
            </header>
          </section>
          <section className="provider-blueprint-panel">
            <header>
              <div>
                <p className="eyebrow">Provider Evidence Blueprint</p>
                <h2>One locked dataset graph for SERP, keywords, links and technical proof</h2>
                <p>
                  The automatic scan stores one canonical SERP snapshot and
                  records every configured failover attempt. Run this
                  approval-gated blueprint only when the dossier needs deeper
                  external evidence. The USD limit is a pre-request reserve,
                  while the completed task records the provider-reported actual cost.
                </p>
              </div>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  runProviderBlueprint(
                    providerProfile,
                    Number(providerBudget),
                  );
                }}
              >
                <label>
                  Dataset profile
                  <select
                    value={providerProfile}
                    onChange={(event) => {
                      const profile = event.target.value as
                        | "credit-saver"
                        | "complete";
                      setProviderProfile(profile);
                      setProviderBudget(profile === "complete" ? "0.50" : "0.20");
                    }}
                  >
                    <option value="credit-saver">Credit saver · 6 requests maximum</option>
                    <option value="complete">Complete · 10 requests maximum</option>
                  </select>
                </label>
                <label>
                  Pre-request USD guard
                  <input
                    type="number"
                    min="0.01"
                    max="5"
                    step="0.01"
                    value={providerBudget}
                    onChange={(event) => setProviderBudget(event.target.value)}
                  />
                </label>
                <button
                  className="button primary"
                  disabled={Boolean(busy) || !data.scans.length}
                >
                  {busy === "provider-blueprint"
                    ? "Collecting datasets one by one…"
                    : "Run provider blueprint"}
                </button>
              </form>
            </header>
            {dossier.providerEvidence ? (
              <>
                <div className="provider-blueprint-run-summary">
                  <article>
                    <span>Measured</span>
                    <strong>{dossier.providerEvidence.measuredDatasetIds.length}</strong>
                  </article>
                  <article>
                    <span>Still missing</span>
                    <strong>{dossier.providerEvidence.missingDatasetIds.length}</strong>
                  </article>
                  <article>
                    <span>Requests</span>
                    <strong>{dossier.providerEvidence.requestCount}</strong>
                  </article>
                  <article>
                    <span>Reported cost</span>
                    <strong>${dossier.providerEvidence.totalCostUsd.toFixed(4)}</strong>
                  </article>
                </div>
                <div className="provider-dataset-grid">
                  {dossier.providerEvidence.datasets.map((dataset) => (
                    <article key={dataset.id} className={dataset.status}>
                      <header>
                        <span>{dataset.providerLabel}</span>
                        <i>{dataset.status.replaceAll("-", " ")}</i>
                      </header>
                      <h3>{dataset.label}</h3>
                      <p>{dataset.capability}</p>
                      {dataset.status === "measured" &&
                      Object.keys(dataset.metrics).length ? (
                        <dl>
                          {Object.entries(dataset.metrics)
                            .slice(0, 6)
                            .map(([key, value]) => (
                              <div key={key}>
                                <dt>{key.replaceAll("_", " ")}</dt>
                                <dd>{String(value)}</dd>
                              </div>
                            ))}
                        </dl>
                      ) : (
                        <strong>{dataset.note}</strong>
                      )}
                      <footer>
                        <span>{dataset.evidenceState}</span>
                        <small>
                          {dataset.status === "measured"
                            ? `${new Date(dataset.capturedAt).toLocaleString()} · fresh until ${dataset.freshUntil.slice(0, 10)}`
                            : "No score filled from this dataset"}
                        </small>
                      </footer>
                    </article>
                  ))}
                </div>
                <div className="provider-blueprint-boundary">
                  <strong>AI anchor</strong>
                  <p>{dossier.providerEvidence.anchorBoundary}</p>
                  <strong>Backlink acquisition boundary</strong>
                  <p>{dossier.providerEvidence.acquisitionBoundary}</p>
                </div>
              </>
            ) : (
              <div className="dossier-studio-unavailable">
                Run or import one real scan first. No provider dataset has been
                attached and the AI has no external measurements to interpret.
              </div>
            )}
          </section>
          <section className="inspection-preflight">
            <header>
              <div>
                <p className="eyebrow">Implementation preflight</p>
                <h2>{dossier.pages.length}/5 public pages inspected</h2>
              </div>
              <span className={`evidence-confidence ${dossier.metadata.confidence}`}>
                {dossier.metadata.coveragePercent}% · {dossier.metadata.confidence}
              </span>
            </header>
            <div className="preflight-signal-grid">
              <article><span>CMS</span><strong>{dossier.preflight.cms}</strong></article>
              <article><span>HTTPS</span><strong>{dossier.preflight.https ? "Observed" : "Not observed"}</strong></article>
              <article><span>robots.txt</span><strong>{dossier.preflight.robotsStatus}</strong></article>
              <article><span>Sitemap</span><strong>{dossier.preflight.sitemapStatus}</strong></article>
              <article><span>Rendered DOM</span><strong>{dossier.preflight.renderedDomRequired ? "Required" : "No extra signal"}</strong></article>
              <article><span>Canonical</span><strong>{dossier.preflight.canonical || "Not observed"}</strong></article>
            </div>
            <div className="inspected-page-list">
              {dossier.pages.map((page, index) => (
                <article key={`${page.finalUrl}-${index}`}>
                  <span>{String(index + 1).padStart(2, "0")} · {page.role}</span>
                  <div>
                    <strong>{page.title || page.h1 || page.finalUrl}</strong>
                    <a href={page.finalUrl} target="_blank" rel="noreferrer">
                      {page.finalUrl}
                    </a>
                  </div>
                  <small>{page.httpStatus} · {page.indexability} · {page.wordCount} words</small>
                </article>
              ))}
            </div>
          </section>
          <section className="registry-enrichment">
            <header>
              <div>
                <p className="eyebrow">Lithuania company evidence</p>
                <h2>Rekvizitai priority lookup + public contacts</h2>
              </div>
              <span>{dossier.registry.status.replaceAll("-", " ")}</span>
            </header>
            {!dossier.registry.eligible ? (
              <div className="dossier-studio-unavailable">
                Rekvizitai enrichment is intentionally restricted to Lithuanian businesses.
              </div>
            ) : (
              <>
                <div className="registry-summary-grid">
                  <article><span>Legal name</span><strong>{dossier.registry.legalName || "Awaiting confirmation"}</strong></article>
                  <article><span>Company code</span><strong>{dossier.registry.companyCode || "Awaiting confirmation"}</strong></article>
                  <article><span>VAT code</span><strong>{dossier.companyResearch?.suggestions.vatCode?.value || "Not observed"}</strong></article>
                  <article><span>Registered office</span><strong>{dossier.companyResearch?.suggestions.registeredAddress?.value || "Not observed"}</strong></article>
                  <article><span>Public business address</span><strong>{dossier.companyResearch?.suggestions.addresses?.[0]?.value || "Not observed"}</strong></article>
                  <article><span>Manager</span><strong>{dossier.registry.managerName || "Awaiting confirmation"}</strong><small>{dossier.registry.managerTitle}</small></article>
                  <article><span>Manager phone</span><strong>{dossier.contacts.find((contact) => contact.kind === "phone" && /vadov|manager|director/i.test(String(contact.label || "")))?.value || dossier.contacts.find((contact) => contact.kind === "phone")?.value || "Not observed"}</strong><small>source-linked public contact</small></article>
                  <article><span>Owner / shareholder</span><strong>{dossier.companyResearch?.suggestions.owners?.map((fact) => fact.value).join(" · ") || "Name not publicly observed"}</strong><small>{dossier.companyResearch?.suggestions.ownershipSummary?.value || "No ownership summary observed"}</small></article>
                  <article><span>Observed contacts</span><strong>{dossier.contacts.length}</strong><small>source-linked · never guessed</small></article>
                  <article><span>Hours on Maps website</span><strong>{dossier.companyResearch?.websiteCheck?.url
                    ? dossier.companyResearch.websiteCheck.hoursObserved
                      ? dossier.companyResearch.websiteCheck.openingHours.join(" · ") || "Observed"
                      : "Not observed"
                    : "No Maps website"}</strong></article>
                  <article><span>Orders through website</span><strong>{dossier.companyResearch?.websiteCheck?.url
                    ? dossier.companyResearch.websiteCheck.onlineOrderingObserved
                      ? "Order action observed"
                      : dossier.companyResearch.websiteCheck.reservationObserved
                        ? "Booking / reservation observed"
                        : "Not observed"
                    : "No Maps website"}</strong></article>
                </div>
                {(dossier.companyResearch?.gapAnalysis?.missing || []).length > 0 && (
                  <div className="business-contact-list">
                    {(dossier.companyResearch?.gapAnalysis?.missing || []).map((gap) => (
                      <article key={gap.id}>
                        <span>{gap.severity} · missing piece</span>
                        <strong>{gap.label}</strong>
                        <small>{gap.detail}{gap.offer ? ` · Focused offer: ${gap.offer}` : ""}</small>
                      </article>
                    ))}
                  </div>
                )}
                <div className="registry-actions">
                  {dossier.registry.searchUrl && (
                    <a className="button secondary" href={dossier.registry.searchUrl} target="_blank" rel="noreferrer">
                      Open exact Google → Rekvizitai query ↗
                    </a>
                  )}
                  {dossier.registry.sourceUrl && (
                    <a className="button ghost" href={dossier.registry.sourceUrl} target="_blank" rel="noreferrer">
                      Open retained source ↗
                    </a>
                  )}
                </div>
                {dossier.contacts.length > 0 && (
                  <div className="business-contact-list">
                    {dossier.contacts.map((contact) => (
                      <article key={`${contact.kind}-${contact.value}`}>
                        <span>{contact.kind} · {contact.scope}</span>
                        <strong>{contact.value}</strong>
                        <a href={contact.sourceUrl} target="_blank" rel="noreferrer">source ↗</a>
                      </article>
                    ))}
                  </div>
                )}
                <form
                  className="registry-confirm-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    confirmRegistry(
                      Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>,
                    );
                  }}
                >
                  <label className="wide">Exact Rekvizitai company URL<input name="sourceUrl" type="url" required defaultValue={dossier.registry.status === "operator-confirmed" ? dossier.registry.sourceUrl : ""} placeholder="https://rekvizitai.vz.lt/en/company/..." /></label>
                  <label>Legal company name<input name="legalName" defaultValue={dossier.registry.legalName} /></label>
                  <label>Company code<input name="companyCode" defaultValue={dossier.registry.companyCode} /></label>
                  <label>Manager / director name<input name="managerName" defaultValue={dossier.registry.managerName} /></label>
                  <label>Manager title<input name="managerTitle" defaultValue={dossier.registry.managerTitle} /></label>
                  <label>Public business phone<input name="publicPhone" placeholder="Only if shown publicly" /></label>
                  <label>Public business email<input name="publicEmail" type="email" placeholder="Only if shown publicly" /></label>
                  <button className="button primary" disabled={Boolean(busy)}>
                    {busy === "registry-evidence" ? "Saving evidence…" : "Confirm observed company evidence"}
                  </button>
                  <small>
                    This records a source-linked observation only. It never calls, emails, guesses an address, or bypasses access controls.
                  </small>
                </form>
              </>
            )}
          </section>
          <section className="validation-loop">
            <div>
              <p className="eyebrow">Implementation ≠ verification</p>
              <h2>{dossier.validation.state === "rescanned" ? "Re-scan comparison captured" : "Baseline locked"}</h2>
              <p>
                Marking a command complete records implementation only. Re-scan the live site to create a new immutable revision and prove what changed.
              </p>
            </div>
            <dl>
              <div><dt>Changed evidence</dt><dd>{dossier.validation.changedDimensions.length}</dd></div>
              <div><dt>Unchanged evidence</dt><dd>{dossier.validation.unchangedDimensions.length}</dd></div>
              <div><dt>Snapshot</dt><dd>{dossier.metadata.evidenceHash ? dossier.metadata.evidenceHash.slice(0, 12) : "—"}</dd></div>
            </dl>
          </section>
          <header className="dossier-studio-subhead">
            <p className="eyebrow">Persistent comparison</p>
            <h2>Scan history and before/after movement</h2>
          </header>
          <ScanHistory scans={data.scans} />
          {data.providerMeasurements.length > 0 && (
            <>
              <header className="dossier-studio-subhead">
                <p className="eyebrow">External measurement</p>
                <h2>Verified provider ledger</h2>
              </header>
              <div className="provider-measurement-table dossier-measurements">
                {data.providerMeasurements.slice(0, 12).map((measurement) => (
                  <article key={measurement.id}>
                    <div>
                      <span>{measurement.providerId.replaceAll("-", " ")}</span>
                      <strong>{measurement.metric.replaceAll("_", " ")}</strong>
                    </div>
                    <b>
                      {measurement.unit === "ratio"
                        ? `${(measurement.value * 100).toFixed(1)}%`
                        : measurement.unit === "position"
                          ? measurement.value.toFixed(1)
                          : Math.round(measurement.value).toLocaleString()}
                    </b>
                    <small>
                      {measurement.periodStart}–{measurement.periodEnd} ·{" "}
                      {measurement.evidenceState}
                    </small>
                  </article>
                ))}
              </div>
            </>
          )}
          <div className="dossier-studio-boundary">
            <strong>Metric Truth Policy</strong>
            <p>
              Measured, observed, calculated and unavailable evidence remain
              separate. The extension and hosted dossier use this same
              presentation contract; neither surface invents missing rankings,
              backlinks or traffic.
            </p>
          </div>
        </div>
      )}
      {section === "implementation" && (
        <ImplementationKit business={business} data={data} />
      )}
      {section === "strategy" && (
        <StrategyView
          business={business}
          data={data}
          act={act}
          busy={busy}
        />
      )}
      {section === "website" && (
        <WebsiteView
          business={business}
          data={data}
          act={act}
          releaseAction={managedReleaseAction}
          busy={busy}
        />
      )}
      {section === "campaign" && (
        <CampaignView
          data={data}
          generate={generateCampaign}
          generateImage={generateCampaignImage}
          busy={busy}
        />
      )}
      {section === "authority" && (
        <AuthorityOperations
          business={business}
          data={data}
          act={act}
          createAuthorityTarget={createAuthorityTarget}
          reviewAuthorityTarget={reviewAuthorityTarget}
          createOutreach={createOutreach}
          outreachAction={outreachAction}
          verifyAuthorityPlacement={verifyAuthorityPlacement}
          authorityFollowUpAction={authorityFollowUpAction}
          busy={busy}
        />
      )}
      {section === "delivery" && (
        <GrowthView
          data={data}
          act={act}
          generateContentRevision={generateContentRevision}
          reviewContentRevision={reviewContentRevision}
          prepareDelivery={prepareDelivery}
          deliveryAction={deliveryAction}
          prepareProfilePost={prepareProfilePost}
          profilePostAction={profilePostAction}
          syncProfileReviews={syncProfileReviews}
          prepareProfileReviewReply={prepareProfileReviewReply}
          profileReviewReplyAction={profileReviewReplyAction}
          createOutreach={createOutreach}
          outreachAction={outreachAction}
          busy={busy}
        />
      )}
    </section>
    </details>
    </>
  );
}

function StrategyView({
  business,
  data,
  act,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction) => void;
  busy: string;
}) {
  const strategy = data.strategies[0];
  const roadmap = strategy
    ? (JSON.parse(strategy.roadmapJson) as Array<{
        phase: string;
        weeks: string;
        outcome: string;
      }>)
    : [];
  return (
    <>
      <section className="page-title">
        <div>
          <p className="eyebrow">Strategy studio</p>
          <h1>Turn evidence into an approved growth thesis.</h1>
          <p>
            Downstream generation stays locked until a human approves the
            market position and roadmap.
          </p>
        </div>
        <button
          className="button primary"
          onClick={() =>
            act(strategy?.status === "approved"
              ? "generate-strategy"
              : strategy
                ? "approve-strategy"
                : "generate-strategy")
          }
          disabled={Boolean(busy)}
        >
          {strategy?.status === "approved"
            ? "Create new draft"
            : strategy
              ? "Approve strategy"
              : "Generate strategy"}
        </button>
      </section>
      {strategy ? (
        <>
          <Panel
            eyebrow={`Status · ${strategy.status}`}
            title={strategy.headline}
            className="strategy-card"
          >
            <p className="positioning">{strategy.positioning}</p>
            <div className="roadmap">
              {roadmap.map((item, index) => (
                <article key={item.phase}>
                  <span>0{index + 1}</span>
                  <p>{item.weeks}</p>
                  <h3>{item.phase}</h3>
                  <small>{item.outcome}</small>
                </article>
              ))}
            </div>
          </Panel>
          <div className="two-col">
            <Panel eyebrow="Entity" title="Approved business facts">
              <dl className="facts">
                <div>
                  <dt>Name</dt>
                  <dd>{business.name}</dd>
                </div>
                <div>
                  <dt>Category</dt>
                  <dd>{business.category}</dd>
                </div>
                <div>
                  <dt>Market</dt>
                  <dd>
                    {business.city}, {business.country}
                  </dd>
                </div>
                <div>
                  <dt>Primary goal</dt>
                  <dd>{business.primaryGoal}</dd>
                </div>
              </dl>
            </Panel>
            <Panel eyebrow="Governance" title="Generation gate">
              <div className={`gate ${strategy.status}`}>
                <span>{strategy.status === "approved" ? "✓" : "!"}</span>
                <div>
                  <h3>
                    {strategy.status === "approved"
                      ? "Generation unlocked"
                      : "Human approval required"}
                  </h3>
                  <p>
                    Website, content and authority plans use this exact strategy
                    revision as their source of truth.
                  </p>
                </div>
              </div>
            </Panel>
          </div>
        </>
      ) : (
        <Panel title="No strategy yet">
          <Empty
            title="Scan first, then shape the thesis"
            copy="The strategy generator uses the latest dossier and never invents measured results."
            action={
              <button
                className="button primary"
                onClick={() => act("generate-strategy")}
              >
                Generate strategy
              </button>
            }
          />
        </Panel>
      )}
    </>
  );
}

function WebsiteView({
  business,
  data,
  act,
  releaseAction,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction) => void | Promise<void>;
  releaseAction: (input: ManagedReleaseActionInput) => void;
  busy: string;
}) {
  const revision = data.websites[0];
  const site = data.managedSites[0];
  const releases = data.managedSiteReleases;
  const activeRelease = releases.find(
    (item) => item.id === site?.activeReleaseId,
  );
  const pendingRelease = releases.find(
    (item) => item.status === "prepared" || item.status === "approved",
  );
  const [approvalNote, setApprovalNote] = useState(
    "I reviewed this exact preview and confirmed the supplied business facts.",
  );
  const checks = pendingRelease
    ? (JSON.parse(pendingRelease.checksJson) as Array<{
        id: string;
        label: string;
        state: "pass" | "blocked" | "manual";
        detail: string;
      }>)
    : [];
  const publicPath = site ? `/managed/${site.publicSlug}/` : "";
  return (
    <>
      <section className="page-title">
        <div>
          <p className="eyebrow">Website Studio · managed releases</p>
          <h1>Compose from real details. Approve exactly. Release safely.</h1>
          <p>
            Every revision and release is immutable. The stable public route
            changes only after a human approval, and rollback restores the
            exact prior artifact.
          </p>
        </div>
      </section>
      <WebsiteStudio
        key={business.id}
        business={business}
        strategyApproved={data.strategies[0]?.status === "approved"}
        latestRevision={revision?.revision || null}
        generate={act}
        busy={busy}
      />
      {revision ? (
        <>
          <div className="website-layout">
            <Panel
              eyebrow={`Revision ${revision.revision} · ${revision.status}`}
              title="Private artifact preview"
              className="preview-panel"
            >
              <div className="browser-frame">
                <div className="browser-bar">
                  <i />
                  <i />
                  <i />
                  <span>noindex preview / revision {revision.revision}</span>
                </div>
                <iframe
                  title="Generated website preview"
                  src={`/api/site/${revision.id}`}
                />
              </div>
            </Panel>
            <aside className="site-aside">
              <Panel
                eyebrow={site?.status === "live" ? "Live now" : "Not published"}
                title="Stable public route"
              >
                {site?.status === "live" && activeRelease ? (
                  <div className="managed-site-live">
                    <span className="status connected">active</span>
                    <strong>{publicPath}</strong>
                    <small>
                      Release {activeRelease.releaseNumber} · revision{" "}
                      {data.websites.find(
                        (item) => item.id === activeRelease.websiteRevisionId,
                      )?.revision || "—"}
                    </small>
                    <a
                      className="button secondary full"
                      href={publicPath}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open live website
                    </a>
                  </div>
                ) : (
                  <p className="release-empty">
                    No public website is active. The private preview remains
                    noindex until the three release gates are complete.
                  </p>
                )}
                <div className="custom-domain-state">
                  <span>Custom domain</span>
                  <strong>
                    {site?.customDomain || "Not connected"}
                  </strong>
                  <small>
                    DNS is never simulated. Connect it only after the stable
                    route has been verified.
                  </small>
                </div>
              </Panel>
              <Panel eyebrow="Artifact" title={`${revision.pageCount} pages`}>
                <div className="file-list">
                  {[
                    "Home",
                    "Services",
                    "About",
                    "Contact",
                    "Sitemap",
                    "llms.txt",
                  ].map((file) => (
                    <span key={file}>{file}</span>
                  ))}
                </div>
                <a
                  className="button secondary full"
                  href={`/api/site/${revision.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open full preview
                </a>
              </Panel>
            </aside>
          </div>

          <Panel
            eyebrow="Release center"
            title="Approval-gated activation"
            className="release-center"
          >
            <div className="release-gates">
              <article className={pendingRelease ? "complete" : "current"}>
                <span>1</span>
                <div>
                  <small>Prepare</small>
                  <h3>Lock revision {revision.revision}</h3>
                  <p>
                    Capture checks against this exact R2 artifact without
                    changing the public route.
                  </p>
                  {!pendingRelease && (
                    <button
                      className="button secondary small"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        releaseAction({
                          action: "prepare",
                          websiteRevisionId: revision.id,
                        })
                      }
                    >
                      Prepare release
                    </button>
                  )}
                </div>
              </article>
              <article
                className={
                  pendingRelease?.status === "approved"
                    ? "complete"
                    : pendingRelease?.status === "prepared"
                      ? "current"
                      : ""
                }
              >
                <span>2</span>
                <div>
                  <small>Review</small>
                  <h3>Approve the exact output</h3>
                  <p>
                    Blocked checks stop approval. Manual review never becomes
                    an invented measurement.
                  </p>
                  {pendingRelease?.status === "prepared" && (
                    <>
                      <textarea
                        aria-label="Release approval note"
                        value={approvalNote}
                        onChange={(event) => setApprovalNote(event.target.value)}
                      />
                      <div className="button-row">
                        <button
                          className="button primary small"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            releaseAction({
                              action: "approve",
                              releaseId: pendingRelease.id,
                              note: approvalNote,
                            })
                          }
                        >
                          Approve release
                        </button>
                        <button
                          className="button secondary small"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            releaseAction({
                              action: "reject",
                              releaseId: pendingRelease.id,
                              note: "Rejected after owner review.",
                            })
                          }
                        >
                          Reject
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </article>
              <article
                className={pendingRelease?.status === "approved" ? "current" : ""}
              >
                <span>3</span>
                <div>
                  <small>Activate</small>
                  <h3>Move the stable route</h3>
                  <p>
                    Revalidate the artifact, preserve the current release and
                    atomically point visitors to the approved revision.
                  </p>
                  {pendingRelease?.status === "approved" && (
                    <button
                      className="button primary small"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        releaseAction({
                          action: "activate",
                          releaseId: pendingRelease.id,
                        })
                      }
                    >
                      Activate release {pendingRelease.releaseNumber}
                    </button>
                  )}
                </div>
              </article>
            </div>

            {pendingRelease && (
              <div className="managed-release-checks">
                <header>
                  <div>
                    <p className="eyebrow">Immutable release {pendingRelease.releaseNumber}</p>
                    <h3>Truth and delivery checks</h3>
                  </div>
                  <span className={`release-state ${pendingRelease.status}`}>
                    {pendingRelease.status}
                  </span>
                </header>
                <div className="check-list">
                  {checks.map((check) => (
                    <article key={check.id} className={check.state}>
                      <span>
                        {check.state === "pass"
                          ? "✓"
                          : check.state === "blocked"
                            ? "!"
                            : "•"}
                      </span>
                      <div>
                        <h3>{check.label}</h3>
                        <p>{check.detail}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          {releases.length > 0 && (
            <Panel eyebrow="Audit history" title="Every activation retains a governed recovery path">
              <div className="release-history">
                {releases.map((release) => {
                  const source = data.websites.find(
                    (item) => item.id === release.websiteRevisionId,
                  );
                  const canRollback =
                    Boolean(activeRelease) &&
                    release.id !== activeRelease?.id &&
                    ["superseded", "rolled_back"].includes(release.status) &&
                    release.websiteRevisionId !== activeRelease?.websiteRevisionId;
                  return (
                    <article key={release.id}>
                      <div>
                        <span className={`release-state ${release.status}`}>
                          {release.status.replaceAll("_", " ")}
                        </span>
                        <h3>
                          Release {release.releaseNumber} · revision{" "}
                          {source?.revision || "—"}
                        </h3>
                        <p>
                          {release.approvalNote ||
                            "Prepared for exact owner review; never activated."}
                        </p>
                      </div>
                      <aside>
                        <small>
                          {new Date(
                            release.activatedAt || release.createdAt,
                          ).toLocaleString()}
                        </small>
                        {canRollback && (
                          <small>Available as the exact restore target when rollback is requested from the successful activation workflow. Direct restore is disabled.</small>
                        )}
                      </aside>
                    </article>
                  );
                })}
              </div>
            </Panel>
          )}
        </>
      ) : (
        <Panel title="No website revision yet">
          <Empty
            title="Complete Website Studio above"
            copy="Confirm the business facts, choose a template and add media. Growth OS will create a private, responsive revision with schema, sitemap, crawl controls and an approval gate."
          />
        </Panel>
      )}
    </>
  );
}

function parsedRecord(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function recordText(record: Record<string, unknown>, key: string) {
  return typeof record[key] === "string" ? String(record[key]) : "";
}

function recordObject(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function recordList(record: Record<string, unknown>, key: string) {
  return Array.isArray(record[key])
    ? (record[key] as unknown[]).filter(
        (item): item is string => typeof item === "string",
      )
    : [];
}

function safeLink(value: string) {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
}

function StructuredContentBrief({ value }: { value: string }) {
  const brief = parsedRecord(value);
  if (!brief) return <p>{value}</p>;
  const outline = recordList(brief, "outline");
  const proof = recordList(brief, "proofSlots");
  const links = recordList(brief, "internalLinks");
  const schema = recordList(brief, "schemaRecommendation");
  const checklist = recordList(brief, "publicationChecklist");
  return (
    <div className="structured-brief">
      {(recordText(brief, "answerSummary") || recordText(brief, "pageRole")) && (
        <p>
          {recordText(brief, "answerSummary") || recordText(brief, "pageRole")}
        </p>
      )}
      <div className="structured-brief-grid">
        {outline.length > 0 && (
          <section>
            <strong>Outline</strong>
            <ol>{outline.map((item) => <li key={item}>{item}</li>)}</ol>
          </section>
        )}
        {proof.length > 0 && (
          <section>
            <strong>Proof gate</strong>
            <ul>{proof.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        )}
        {links.length > 0 && (
          <section>
            <strong>Internal links</strong>
            <ul>{links.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        )}
        {schema.length > 0 && (
          <section>
            <strong>Schema</strong>
            <p>{schema.join(" · ")}</p>
          </section>
        )}
      </div>
      {recordText(brief, "callToAction") && (
        <div className="brief-cta">
          <strong>Conversion</strong>
          <span>{recordText(brief, "callToAction")}</span>
        </div>
      )}
      {checklist.length > 0 && (
        <details>
          <summary>Publication checklist · {checklist.length} checks</summary>
          <ul>{checklist.map((item) => <li key={item}>{item}</li>)}</ul>
        </details>
      )}
      <small>{recordText(brief, "truthBoundary")}</small>
    </div>
  );
}

function StructuredAuthorityBrief({ value }: { value: string }) {
  const brief = parsedRecord(value);
  if (!brief) return <p>{value}</p>;
  const checks = recordList(brief, "qualificationSteps");
  const link = safeLink(recordText(brief, "searchUrl"));
  return (
    <div className="structured-authority">
      {recordText(brief, "pitchAngle") && (
        <p>{recordText(brief, "pitchAngle")}</p>
      )}
      {recordText(brief, "targetAsset") && (
        <small>Target asset: {recordText(brief, "targetAsset")}</small>
      )}
      {checks.length > 0 && (
        <ul>{checks.map((item) => <li key={item}>{item}</li>)}</ul>
      )}
      {link && (
        <a className="button secondary small" href={link} target="_blank" rel="noreferrer">
          Open live prospect search ↗
        </a>
      )}
      <small>{recordText(brief, "truthBoundary")}</small>
    </div>
  );
}

function ProductionRevisionCard({
  revision,
  review,
  busy,
}: {
  revision: ReturnType<typeof scopeFor>["contentRevisions"][number];
  review: (contentRevisionId: string, action: "approve" | "reject") => void;
  busy: string;
}) {
  const quality = (() => {
    try {
      const parsed = JSON.parse(revision.qualityJson) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter(
            (item): item is Record<string, unknown> =>
              Boolean(item && typeof item === "object" && !Array.isArray(item)),
          )
        : [];
    } catch {
      return [];
    }
  })();
  const claims = (() => {
    try {
      const parsed = JSON.parse(revision.claimsJson) as unknown;
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  })();
  const failed = quality.filter((check) => check.state === "fail").length;
  const reviewCount = quality.filter((check) => check.state === "review").length;
  return (
    <section className={`production-revision revision-${revision.status}`}>
      <header>
        <div>
          <span>
            Production revision {revision.revision} · {revision.generator}
          </span>
          <h4>{revision.title}</h4>
        </div>
        <i className={`delivery-state ${revision.status}`}>
          {revision.status}
        </i>
      </header>
      {revision.generator === "local-template" && (
        <div className="production-mode-note">
          Structure-only local draft. Connect OpenAI for full reader-facing
          copy, or complete the sections manually before approval.
        </div>
      )}
      <div className="production-quality-grid">
        {quality.map((check) => (
          <div key={String(check.id)} className={`quality-${String(check.state)}`}>
            <strong>{String(check.label || "Quality check")}</strong>
            <span>{String(check.detail || "")}</span>
          </div>
        ))}
      </div>
      <div className="production-meta">
        <span>{failed ? `${failed} failed gate${failed === 1 ? "" : "s"}` : "No failed gates"}</span>
        <span>{reviewCount} editorial review</span>
        <span>{claims} proof item{claims === 1 ? "" : "s"}</span>
        <span>{revision.model}</span>
      </div>
      <details className="production-preview">
        <summary>Preview exact production draft</summary>
        {/* Generated strings are escaped by renderProductionHtml before storage. */}
        <div dangerouslySetInnerHTML={{ __html: revision.contentHtml }} />
      </details>
      <footer>
        {revision.status !== "approved" && (
          <button
            type="button"
            className="button primary small"
            onClick={() => review(revision.id, "approve")}
            disabled={Boolean(busy) || failed > 0}
          >
            Approve production draft
          </button>
        )}
        {revision.status !== "rejected" && (
          <button
            type="button"
            className="button ghost small"
            onClick={() => review(revision.id, "reject")}
            disabled={Boolean(busy)}
          >
            Reject revision
          </button>
        )}
      </footer>
    </section>
  );
}

function GrowthView({
  data,
  act,
  generateContentRevision,
  reviewContentRevision,
  prepareDelivery,
  deliveryAction,
  prepareProfilePost,
  profilePostAction,
  syncProfileReviews,
  prepareProfileReviewReply,
  profileReviewReplyAction,
  createOutreach,
  outreachAction,
  busy,
}: {
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction) => void;
  generateContentRevision: (contentItemId: string) => void;
  reviewContentRevision: (
    contentRevisionId: string,
    action: "approve" | "reject",
  ) => void;
  prepareDelivery: (contentItemId: string) => void;
  deliveryAction: (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish-draft",
  ) => void;
  prepareProfilePost: (input: Record<string, string>) => void;
  profilePostAction: (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish",
  ) => void;
  syncProfileReviews: () => void;
  prepareProfileReviewReply: (input: Record<string, string>) => void;
  profileReviewReplyAction: (
    profileReviewId: string,
    action: "approve" | "reject" | "publish",
  ) => void;
  createOutreach: (input: Record<string, string>) => void;
  outreachAction: (
    outreachDraftId: string,
    action: "approve" | "reject" | "mark-sent-manual",
  ) => void;
  busy: string;
}) {
  const wordpressJobs = data.deliveryJobs.filter(
    (job) => job.channel === "wordpress",
  );
  const profilePostJobs = data.deliveryJobs.filter(
    (job) => job.channel === "google-business-profile",
  );
  const [profileReviewSort, setProfileReviewSort] =
    useState<ProfileReviewSortMode>("needs-reply");
  const profileReviews = [...data.businessProfileReviews].sort((a, b) => {
    if (profileReviewSort === "lowest-rating") {
      return (
        a.starRating - b.starRating ||
        b.reviewUpdateTime.localeCompare(a.reviewUpdateTime) ||
        a.providerReviewName.localeCompare(b.providerReviewName)
      );
    }
    if (profileReviewSort === "newest") {
      return (
        b.reviewUpdateTime.localeCompare(a.reviewUpdateTime) ||
        a.providerReviewName.localeCompare(b.providerReviewName)
      );
    }
    const needsReply = (review: { existingReplyComment: string }) =>
      review.existingReplyComment ? 1 : 0;
    return (
      needsReply(a) - needsReply(b) ||
      a.starRating - b.starRating ||
      b.reviewUpdateTime.localeCompare(a.reviewUpdateTime) ||
      a.providerReviewName.localeCompare(b.providerReviewName)
    );
  });
  const profileReviewNeedsReply = data.businessProfileReviews.filter(
    (review) => !review.existingReplyComment,
  ).length;
  const profileReviewApproved = data.businessProfileReviews.filter(
    (review) => review.draftStatus === "approved",
  ).length;
  const profileReviewPublished = data.businessProfileReviews.filter(
    (review) => review.draftStatus === "published",
  ).length;
  return (
    <>
      <section className="page-title">
        <div>
          <p className="eyebrow">Growth engine</p>
          <h1>Publish useful answers. Earn legitimate authority.</h1>
          <p>
            Content and backlink-post readiness live in one governed queue. No
            paid-link automation and no fabricated prospects.
          </p>
        </div>
        <button
          className="button secondary"
          onClick={() => act("refresh-progress")}
          disabled={Boolean(busy)}
        >
          Refresh progress
        </button>
      </section>
      <div className="two-col">
        <Panel
          eyebrow="Content"
          title="Answer-led production"
          action={
            <button
              className="text-button"
              onClick={() => act("generate-content")}
              disabled={Boolean(busy)}
            >
              + Generate briefs
            </button>
          }
        >
          {data.content.length ? (
            <div className="content-list">
              {data.content.map((item) => {
                const revisions = data.contentRevisions.filter(
                  (revision) => revision.contentItemId === item.id,
                );
                const latestRevision = revisions[0];
                const approvedRevision = revisions.find(
                  (revision) => revision.status === "approved",
                );
                const delivery = approvedRevision
                  ? data.deliveryJobs.find(
                      (job) =>
                        job.contentRevisionId === approvedRevision.id &&
                        job.channel === "wordpress",
                    )
                  : undefined;
                const profileDelivery = data.deliveryJobs.find(
                  (job) =>
                    job.contentItemId === item.id &&
                    job.channel === "google-business-profile",
                );
                const brief = parsedRecord(item.brief) || {};
                return (
                  <article key={item.id}>
                    <div>
                      <span>{item.contentType}</span>
                      <span>{item.intent}</span>
                      <span>{item.status}</span>
                    </div>
                    <h3>{item.title}</h3>
                    <StructuredContentBrief value={item.brief} />
                    <small>Target: {item.targetQuery}</small>
                    {item.contentType === "Google Business Profile post" && (
                      <form
                        className="profile-post-prepare-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          prepareProfilePost(
                            Object.fromEntries(
                              new FormData(event.currentTarget),
                            ) as Record<string, string>,
                          );
                        }}
                      >
                        <input
                          type="hidden"
                          name="contentItemId"
                          value={item.id}
                        />
                        <label className="wide">
                          Exact local post
                          <textarea
                            name="summary"
                            required
                            minLength={20}
                            maxLength={1500}
                            defaultValue={`${item.title}\n\n${recordText(brief, "callToAction") || "Add a verified, useful next step for local customers."}`}
                          />
                        </label>
                        <label>
                          Language
                          <input
                            name="languageCode"
                            defaultValue="lt"
                            maxLength={20}
                          />
                        </label>
                        <label>
                          Button
                          <select name="actionType" defaultValue="LEARN_MORE">
                            <option value="LEARN_MORE">Learn more</option>
                            <option value="BOOK">Book</option>
                            <option value="ORDER">Order</option>
                            <option value="SHOP">Shop</option>
                            <option value="SIGN_UP">Sign up</option>
                            <option value="CALL">Call</option>
                            <option value="ACTION_TYPE_UNSPECIFIED">
                              No button
                            </option>
                          </select>
                        </label>
                        <label className="wide">
                          Button URL <small>not used for Call / No button</small>
                          <input
                            name="actionUrl"
                            type="url"
                            placeholder="https://business.example/service"
                          />
                        </label>
                        <button
                          className="button primary small wide"
                          disabled={
                            Boolean(busy) ||
                            profileDelivery?.status === "published"
                          }
                        >
                          {profileDelivery?.status === "published"
                            ? "Profile post published"
                            : profileDelivery
                              ? "Rebuild exact approval payload"
                              : "Prepare profile post for approval"}
                        </button>
                        <small className="wide production-boundary">
                          Preparation never calls Google. The exact payload must
                          be approved below, then published with a separate click.
                        </small>
                      </form>
                    )}
                    {latestRevision && (
                      <ProductionRevisionCard
                        revision={latestRevision}
                        review={reviewContentRevision}
                        busy={busy}
                      />
                    )}
                    <footer className="content-delivery-action production-actions">
                      {item.contentType !== "Google Business Profile post" && (
                        <button
                          className="button secondary small"
                          onClick={() => generateContentRevision(item.id)}
                          disabled={Boolean(busy)}
                        >
                          {busy === `content-production:${item.id}`
                            ? "Generating production draft…"
                            : latestRevision
                              ? "Generate new production revision"
                              : "Generate production draft"}
                        </button>
                      )}
                      {approvedRevision && (
                        <button
                          className="button primary small"
                          onClick={() => prepareDelivery(item.id)}
                          disabled={
                            Boolean(busy) ||
                            delivery?.status === "draft_published"
                          }
                        >
                          {delivery?.status === "draft_published"
                            ? "WordPress draft delivered"
                            : delivery
                              ? "Rebuild exact delivery request"
                              : "Prepare approved WordPress draft"}
                        </button>
                      )}
                      {delivery && (
                        <span className={`delivery-state ${delivery.status}`}>
                          {delivery.status.replaceAll("_", " ")}
                        </span>
                      )}
                      {profileDelivery && (
                        <span
                          className={`delivery-state ${profileDelivery.status}`}
                        >
                          Profile post · {profileDelivery.status.replaceAll("_", " ")}
                        </span>
                      )}
                    </footer>
                    {!latestRevision &&
                      item.contentType !== "Google Business Profile post" && (
                        <small className="production-boundary">
                          A content brief cannot be delivered directly. Generate
                          and approve a versioned production draft first.
                        </small>
                      )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              title="No content plan yet"
              copy="Generate briefs from the approved local intent and business entity."
            />
          )}
        </Panel>
        <Panel
          eyebrow="Authority"
          title="Brand-safe opportunities"
          action={
            <button
              className="text-button"
              onClick={() => act("generate-authority")}
              disabled={Boolean(busy)}
            >
              + Build plan
            </button>
          }
        >
          {data.authority.length ? (
            <div className="authority-list">
              {data.authority.map((item) => (
                <article key={item.id}>
                  <span>{item.opportunityType}</span>
                  <h3>{item.name}</h3>
                  <StructuredAuthorityBrief value={item.rationale} />
                  <small>Risk: {item.risk} · human research required</small>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="No authority plan yet"
              copy="Build a research queue for legitimate local associations, editorial contributions and partners."
            />
          )}
        </Panel>
      </div>
      <div className="delivery-governance-grid">
        <Panel
          eyebrow="Approval inbox"
          title="WordPress private-draft delivery"
        >
          {wordpressJobs.length ? (
            <div className="delivery-job-list">
              {wordpressJobs.map((job) => {
                const content = data.content.find(
                  (item) => item.id === job.contentItemId,
                );
                const request = parsedRecord(job.requestJson);
                return (
                  <article key={job.id}>
                    <header>
                      <div>
                        <span>WordPress · private draft only</span>
                        <h3>
                          {recordText(request || {}, "title") ||
                            content?.title ||
                            "Content delivery"}
                        </h3>
                      </div>
                      <i className={`delivery-state ${job.status}`}>
                        {job.status.replaceAll("_", " ")}
                      </i>
                    </header>
                    <p>
                      Growth OS sends this exact approved payload with WordPress
                      status set to draft. Public publishing remains inside the
                      WordPress editorial workflow.
                    </p>
                    {job.error && <small className="job-error">{job.error}</small>}
                    {job.targetUrl && (
                      <a href={job.targetUrl} target="_blank" rel="noreferrer">
                        Open WordPress draft ↗
                      </a>
                    )}
                    <footer>
                      {(["awaiting_approval", "rejected"] as const).includes(
                        job.status as "awaiting_approval" | "rejected",
                      ) && (
                        <button
                          className="button primary small"
                          onClick={() => deliveryAction(job.id, "approve")}
                          disabled={Boolean(busy)}
                        >
                          Approve exact draft
                        </button>
                      )}
                      {["awaiting_approval", "approved", "failed"].includes(
                        job.status,
                      ) && (
                        <button
                          className="button ghost small"
                          onClick={() => deliveryAction(job.id, "reject")}
                          disabled={Boolean(busy)}
                        >
                          Reject
                        </button>
                      )}
                      {["approved", "failed"].includes(job.status) && (
                        <button
                          className="button secondary small"
                          onClick={() =>
                            deliveryAction(job.id, "publish-draft")
                          }
                          disabled={Boolean(busy)}
                        >
                          {busy === `delivery:${job.id}`
                            ? "Sending private draft…"
                            : "Send private draft to WordPress"}
                        </button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              title="No delivery requests"
              copy="Prepare a WordPress draft from any article or page brief. Nothing leaves Growth OS until the exact request is approved."
            />
          )}
        </Panel>

        <Panel eyebrow="Manual outreach" title="Real publishers, no claimed links">
          <form
            className="outreach-draft-form"
            onSubmit={(event) => {
              event.preventDefault();
              createOutreach(
                Object.fromEntries(
                  new FormData(event.currentTarget),
                ) as Record<string, string>,
              );
            }}
          >
            <label className="wide">
              Qualified real publisher
              <select name="authorityTargetId" required>
                <option value="">Choose from Authority Operations</option>
                {data.authorityTargets
                  .filter((item) => item.status === "qualified")
                  .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.opportunityType} · {item.publisherName}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button primary wide"
              disabled={
                Boolean(busy) ||
                !data.authorityTargets.some(
                  (item) => item.status === "qualified",
                )
              }
            >
              Prepare unsent message
            </button>
          </form>
          {data.outreachDrafts.length > 0 && (
            <div className="outreach-draft-list">
              {data.outreachDrafts.map((draft) => (
                <article key={draft.id}>
                  <header>
                    <div>
                      <span>{draft.contactChannel} · no placement claimed</span>
                      <h3>{draft.publisherName}</h3>
                    </div>
                    <i className={`delivery-state ${draft.status}`}>
                      {draft.status.replaceAll("_", " ")}
                    </i>
                  </header>
                  <strong>{draft.subject}</strong>
                  <pre>{draft.body}</pre>
                  <a href={draft.publisherUrl} target="_blank" rel="noreferrer">
                    Verify publisher website ↗
                  </a>
                  <footer>
                    {["draft", "rejected"].includes(draft.status) && (
                      <button
                        className="button primary small"
                        onClick={() => outreachAction(draft.id, "approve")}
                        disabled={Boolean(busy)}
                      >
                        Approve message
                      </button>
                    )}
                    {["draft", "approved"].includes(draft.status) && (
                      <button
                        className="button ghost small"
                        onClick={() => outreachAction(draft.id, "reject")}
                        disabled={Boolean(busy)}
                      >
                        Reject
                      </button>
                    )}
                    {draft.status === "approved" && (
                      <button
                        className="button secondary small"
                        onClick={() =>
                          outreachAction(draft.id, "mark-sent-manual")
                        }
                        disabled={Boolean(busy)}
                      >
                        Mark sent manually
                      </button>
                    )}
                  </footer>
                </article>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <Panel
        eyebrow="Next execution adapter"
        title="Approval-gated Google Business Profile publishing"
        className="profile-post-approval-panel"
      >
        <div className="profile-post-adapter-note">
          <strong>No generation-to-publish shortcut</strong>
          <span>
            Preparation stores an immutable payload. Approval records the actor
            and exact hash. Publish is a separate operator action and calls the
            verified Google location only when its OAuth connection exists.
          </span>
        </div>
        {profilePostJobs.length ? (
          <div className="delivery-job-list profile-post-job-list">
            {profilePostJobs.map((job) => {
              const request = parsedRecord(job.requestJson) || {};
              const payload = recordObject(request, "payload");
              const callToAction = recordObject(payload, "callToAction");
              return (
                <article key={job.id}>
                  <header>
                    <div>
                      <span>Google Business Profile · exact live payload</span>
                      <h3>
                        {recordText(request, "title") || "Local profile post"}
                      </h3>
                    </div>
                    <i className={`delivery-state ${job.status}`}>
                      {job.status.replaceAll("_", " ")}
                    </i>
                  </header>
                  <pre className="profile-post-exact-copy">
                    {recordText(payload, "summary")}
                  </pre>
                  <div className="profile-post-payload-meta">
                    <span>
                      Language: {recordText(payload, "languageCode") || "—"}
                    </span>
                    <span>
                      Action: {recordText(callToAction, "actionType") || "none"}
                    </span>
                    <span>
                      Payload hash: {recordText(request, "payloadHash").slice(0, 12) || "—"}
                    </span>
                  </div>
                  {recordText(callToAction, "url") && (
                    <a
                      href={recordText(callToAction, "url")}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Verify call-to-action URL ↗
                    </a>
                  )}
                  {job.error && <small className="job-error">{job.error}</small>}
                  {job.targetUrl && (
                    <a href={job.targetUrl} target="_blank" rel="noreferrer">
                      Open published Google post ↗
                    </a>
                  )}
                  <footer>
                    {["awaiting_approval", "rejected"].includes(job.status) && (
                      <button
                        className="button primary small"
                        onClick={() => profilePostAction(job.id, "approve")}
                        disabled={Boolean(busy)}
                      >
                        Approve exact payload
                      </button>
                    )}
                    {["awaiting_approval", "approved", "failed"].includes(
                      job.status,
                    ) && (
                      <button
                        className="button ghost small"
                        onClick={() => profilePostAction(job.id, "reject")}
                        disabled={Boolean(busy)}
                      >
                        Reject
                      </button>
                    )}
                    {["approved", "failed"].includes(job.status) && (
                      <button
                        className="button secondary small"
                        onClick={() => profilePostAction(job.id, "publish")}
                        disabled={Boolean(busy)}
                      >
                        {busy === `profile-post:${job.id}`
                          ? "Publishing approved payload…"
                          : "Publish approved payload to Google"}
                      </button>
                    )}
                  </footer>
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            title="No profile post prepared"
            copy="Create a local-profile campaign command, then prepare its exact post text above. Nothing is sent during preparation."
          />
        )}
      </Panel>
      <Panel
        eyebrow="Reputation operations"
        title="Google review response inbox"
        className="profile-review-inbox-panel"
      >
        <div className="profile-review-inbox-header">
          <div className="profile-review-policy">
            <strong>Manual sync. Per-review consent. Separate publish.</strong>
            <span>
              Sync reads real reviews from the one configured, verified
              location. It never generates or sends a reply. API content is
              retained for no more than 30 days and must be refreshed.
            </span>
          </div>
          <div className="profile-review-inbox-controls">
            <label>
              Order
              <select
                value={profileReviewSort}
                onChange={(event) =>
                  setProfileReviewSort(
                    event.target.value as ProfileReviewSortMode,
                  )
                }
              >
                <option value="needs-reply">Needs reply first</option>
                <option value="lowest-rating">Lowest rating first</option>
                <option value="newest">Newest first</option>
              </select>
            </label>
            <button
              type="button"
              className="button secondary small"
              onClick={syncProfileReviews}
              disabled={Boolean(busy)}
            >
              {busy === "profile-reviews-sync"
                ? "Syncing Google reviews…"
                : "Sync real reviews"}
            </button>
          </div>
        </div>
        <div className="profile-review-summary" aria-label="Review inbox summary">
          <span>
            <strong>{data.businessProfileReviews.length}</strong> cached
          </span>
          <span>
            <strong>{profileReviewNeedsReply}</strong> need reply
          </span>
          <span>
            <strong>{profileReviewApproved}</strong> approved
          </span>
          <span>
            <strong>{profileReviewPublished}</strong> published here
          </span>
        </div>
        {profileReviews.length ? (
          <div className="profile-review-list">
            {profileReviews.map((review) => {
              const replyPrepared = review.draftStatus !== "not_prepared";
              return (
                <article key={review.id} className="profile-review-card">
                  <header>
                    <div>
                      <span className="profile-review-stars" aria-label={`${review.starRating} out of 5 stars`}>
                        {review.starRating
                          ? `${"★".repeat(review.starRating)}${"☆".repeat(5 - review.starRating)}`
                          : "Rating unavailable"}
                      </span>
                      <h3>{review.reviewerDisplayName}</h3>
                      <small>
                        {new Date(review.reviewCreateTime).toLocaleDateString()} ·
                        observed {new Date(review.observedAt).toLocaleString()}
                      </small>
                    </div>
                    <i className={`delivery-state ${review.draftStatus}`}>
                      {review.draftStatus.replaceAll("_", " ")}
                    </i>
                  </header>
                  <blockquote>
                    {review.comment || "Rating-only review; Google returned no written comment."}
                  </blockquote>
                  <div className="profile-review-source">
                    <span>{review.source}</span>
                    <span>
                      cache expires {new Date(review.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  {review.existingReplyComment && (
                    <section className="profile-review-existing-reply">
                      <span>Current reply confirmed by Google</span>
                      <p>{review.existingReplyComment}</p>
                      <small>
                        {review.existingReplyState || "state unavailable"}
                        {review.existingReplyUpdateTime
                          ? ` · ${new Date(review.existingReplyUpdateTime).toLocaleString()}`
                          : ""}
                      </small>
                    </section>
                  )}
                  <form
                    className="profile-review-reply-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      prepareProfileReviewReply(
                        Object.fromEntries(
                          new FormData(event.currentTarget),
                        ) as Record<string, string>,
                      );
                    }}
                  >
                    <input
                      type="hidden"
                      name="profileReviewId"
                      value={review.id}
                    />
                    <label>
                      Exact proposed reply
                      <textarea
                        name="comment"
                        required
                        maxLength={4096}
                        defaultValue={review.draftComment}
                        placeholder="Write a useful, specific response. Nothing is sent from this field."
                      />
                    </label>
                    <button
                      className="button primary small"
                      disabled={Boolean(busy)}
                    >
                      {busy === `profile-review-prepare:${review.id}`
                        ? "Preparing exact payload…"
                        : review.existingReplyComment
                          ? "Prepare replacement reply for approval"
                          : "Prepare exact reply for approval"}
                    </button>
                    <small>
                      Preparing resets any earlier approval and does not call
                      Google.
                    </small>
                  </form>
                  {replyPrepared && (
                    <section className="profile-review-approval">
                      <span>Exact approval payload</span>
                      <pre>{review.draftComment}</pre>
                      <small>
                        Payload {review.draftPayloadHash.slice(0, 12) || "—"} ·
                        source {review.sourceReviewHash.slice(0, 12) || "—"}
                      </small>
                      {review.error && (
                        <em className="job-error">{review.error}</em>
                      )}
                      <footer>
                        {["awaiting_approval", "rejected"].includes(
                          review.draftStatus,
                        ) && (
                          <button
                            type="button"
                            className="button primary small"
                            onClick={() =>
                              profileReviewReplyAction(review.id, "approve")
                            }
                            disabled={Boolean(busy)}
                          >
                            Approve this reply
                          </button>
                        )}
                        {["awaiting_approval", "approved", "failed"].includes(
                          review.draftStatus,
                        ) && (
                          <button
                            type="button"
                            className="button ghost small"
                            onClick={() =>
                              profileReviewReplyAction(review.id, "reject")
                            }
                            disabled={Boolean(busy)}
                          >
                            Reject
                          </button>
                        )}
                        {["approved", "failed"].includes(
                          review.draftStatus,
                        ) && (
                          <button
                            type="button"
                            className="button secondary small"
                            onClick={() =>
                              profileReviewReplyAction(review.id, "publish")
                            }
                            disabled={Boolean(busy)}
                          >
                            {busy === `profile-review:${review.id}`
                              ? "Publishing approved reply…"
                              : "Publish approved reply to Google"}
                          </button>
                        )}
                      </footer>
                    </section>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            title="No real reviews cached"
            copy="Configure your own authorized Business Profile OAuth connection, then press Sync real reviews. Review samples are never generated."
          />
        )}
        <small className="profile-review-authorization-boundary">
          Use only for a Business Profile you own or are authorized to manage.
          Each customer must use their own approved Google API project and OAuth
          consent; Growth OS does not share a hidden platform credential.
        </small>
      </Panel>
      <div className="guardrail">
        <span>Shielded workflow</span>
        <strong>
          Purchased links, fake listings, undisclosed advertorials and
          auto-sent outreach are blocked by product policy.
        </strong>
      </div>
    </>
  );
}

const authorityQualificationLabels = [
  ["audienceRelevant", "The publisher reaches the same local or specialist audience"],
  ["recentlyActive", "The site has recent, maintained or moderated activity"],
  ["legitimateOwnership", "Ownership or editorial responsibility is identifiable"],
  ["contactVerified", "The contact route was checked on the live publisher site"],
  [
    "manipulativeTermsRejected",
    "No link farm, hidden paid-link promise or ranking-guarantee condition",
  ],
] as const;

function AuthorityOperations({
  business,
  data,
  act,
  createAuthorityTarget,
  reviewAuthorityTarget,
  createOutreach,
  outreachAction,
  verifyAuthorityPlacement,
  authorityFollowUpAction,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  act: (action: ProductAction) => void;
  createAuthorityTarget: (input: Record<string, string>) => void;
  reviewAuthorityTarget: (
    authorityTargetId: string,
    action: "qualify" | "reject",
    qualification: Record<string, boolean>,
    note: string,
  ) => void;
  createOutreach: (input: Record<string, string>) => void;
  outreachAction: (
    outreachDraftId: string,
    action: "approve" | "reject" | "mark-sent-manual",
  ) => void;
  verifyAuthorityPlacement: (input: Record<string, string>) => void;
  authorityFollowUpAction: (
    followUpId: string,
    action: "mark-sent-manual" | "skip",
  ) => void;
  busy: string;
}) {
  const qualifiedTargets = data.authorityTargets.filter(
    (target) => target.status === "qualified",
  );
  const verifiedPlacements = data.authorityPlacements.filter(
    (placement) => placement.status === "verified",
  );
  const sentDrafts = data.outreachDrafts.filter(
    (draft) => draft.status === "sent_manual",
  );
  const dueFollowUps = data.authorityFollowUps.filter(
    (followUp) => followUp.status === "planned",
  );

  return (
    <div className="authority-operations">
      <section className="authority-ops-hero">
        <div>
          <p className="eyebrow">Authority Operations</p>
          <h1>Earn legitimate mentions. Verify every result.</h1>
          <p>
            Growth OS turns live publisher research into a governed pipeline:
            candidate → qualified → approved → manually sent → verified live.
            A search result, email or promise never counts as a backlink.
          </p>
        </div>
        <div className="authority-ops-flow" aria-label="Authority workflow">
          {[
            ["01", "Discover", `${data.authorityTargets.length} recorded`],
            ["02", "Qualify", `${qualifiedTargets.length} passed`],
            ["03", "Outreach", `${sentDrafts.length} sent manually`],
            ["04", "Verify", `${verifiedPlacements.length} live`],
          ].map(([step, label, value]) => (
            <article key={step}>
              <span>{step}</span>
              <strong>{label}</strong>
              <small>{value}</small>
            </article>
          ))}
        </div>
      </section>

      <div className="authority-summary-strip">
        <article>
          <span>Research briefs</span>
          <strong>{data.authority.length}</strong>
        </article>
        <article>
          <span>Qualified publishers</span>
          <strong>{qualifiedTargets.length}</strong>
        </article>
        <article>
          <span>Verified evidence</span>
          <strong>{verifiedPlacements.length}</strong>
        </article>
        <article className={dueFollowUps.length ? "attention" : ""}>
          <span>Open follow-ups</span>
          <strong>{dueFollowUps.length}</strong>
        </article>
      </div>

      <div className="authority-workbench-grid">
        <Panel
          eyebrow="1 · Live discovery"
          title="Record a real publisher candidate"
          action={
            !data.authority.length ? (
              <button
                className="text-button"
                onClick={() => act("generate-authority")}
                disabled={Boolean(busy)}
              >
                + Build research paths
              </button>
            ) : undefined
          }
        >
          {data.authority.length ? (
            <form
              className="authority-target-form"
              onSubmit={(event) => {
                event.preventDefault();
                createAuthorityTarget(
                  Object.fromEntries(
                    new FormData(event.currentTarget),
                  ) as Record<string, string>,
                );
              }}
            >
              <label className="wide">
                Research path
                <select name="authorityProspectId" required>
                  <option value="">Choose the matching research brief</option>
                  {data.authority.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.opportunityType} · {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Publisher name
                <input name="publisherName" required placeholder="Vilnius City Journal" />
              </label>
              <label>
                Live publisher URL
                <input
                  name="publisherUrl"
                  type="url"
                  required
                  placeholder="https://publisher.lt/editorial"
                />
              </label>
              <label>
                Discovery source
                <select name="discoverySource" required defaultValue="live-search">
                  <option value="live-search">Live search opened from Growth OS</option>
                  <option value="extension-observation">Scout browser observation</option>
                  <option value="existing-relationship">Existing real relationship</option>
                  <option value="provider-import">Connected provider evidence</option>
                </select>
              </label>
              <label>
                Contact channel
                <select name="contactChannel" required defaultValue="email">
                  <option value="email">Email</option>
                  <option value="contact-form">Contact form</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="phone">Phone</option>
                </select>
              </label>
              <label className="wide">
                Verified contact reference
                <input
                  name="contactValue"
                  required
                  placeholder="editor@publisher.lt or its public contact page"
                />
              </label>
              <label className="wide">
                Evidence note
                <textarea
                  name="evidenceNote"
                  required
                  rows={3}
                  placeholder="Where it was found, why the audience matches, and which live page confirms activity."
                />
              </label>
              <button
                className="button primary wide"
                disabled={Boolean(busy)}
              >
                {busy === "authority-target-create"
                  ? "Recording candidate…"
                  : "Record unqualified candidate"}
              </button>
            </form>
          ) : (
            <Empty
              title="Build the authority research paths first"
              copy="Growth OS creates legitimate live-search instructions, not invented publisher names."
            />
          )}
        </Panel>

        <Panel eyebrow="2 · Qualification" title="Publisher evidence gate">
          {data.authorityTargets.length ? (
            <div className="authority-target-list">
              {data.authorityTargets.map((target) => {
                const qualification = parsedRecord(target.qualificationJson);
                const targetDrafts = data.outreachDrafts.filter(
                  (draft) => draft.authorityTargetId === target.id,
                );
                return (
                  <article key={target.id} className={`authority-target ${target.status}`}>
                    <header>
                      <div>
                        <span>{target.opportunityType}</span>
                        <h3>{target.publisherName}</h3>
                      </div>
                      <i className={`delivery-state ${target.status}`}>
                        {target.status}
                      </i>
                    </header>
                    <p>{target.evidenceNote}</p>
                    <dl>
                      <div>
                        <dt>Found through</dt>
                        <dd>{target.discoverySource.replaceAll("-", " ")}</dd>
                      </div>
                      <div>
                        <dt>Contact</dt>
                        <dd>{target.contactChannel}</dd>
                      </div>
                    </dl>
                    <a href={target.publisherUrl} target="_blank" rel="noreferrer">
                      Inspect live publisher ↗
                    </a>
                    {target.status !== "qualified" ? (
                      <form
                        className="authority-qualification-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const values = new FormData(event.currentTarget);
                          const submitter = (event.nativeEvent as SubmitEvent)
                            .submitter as HTMLButtonElement | null;
                          const action =
                            submitter?.value === "reject" ? "reject" : "qualify";
                          reviewAuthorityTarget(
                            target.id,
                            action,
                            Object.fromEntries(
                              authorityQualificationLabels.map(([key]) => [
                                key,
                                values.get(key) === "on",
                              ]),
                            ),
                            String(values.get("note") || ""),
                          );
                        }}
                      >
                        <strong>Human qualification checklist</strong>
                        {authorityQualificationLabels.map(([key, label]) => (
                          <label key={key}>
                            <input
                              type="checkbox"
                              name={key}
                              defaultChecked={qualification?.[key] === true}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                        <textarea
                          name="note"
                          rows={2}
                          defaultValue={target.reviewNote}
                          placeholder="Review note; required when rejecting"
                        />
                        <div className="button-row">
                          <button
                            className="button primary small"
                            value="qualify"
                            disabled={Boolean(busy)}
                          >
                            Qualify publisher
                          </button>
                          <button
                            className="button ghost small"
                            value="reject"
                            disabled={Boolean(busy)}
                          >
                            Reject with note
                          </button>
                        </div>
                      </form>
                    ) : (
                      <footer className="authority-qualified-actions">
                        <span>
                          ✓ Qualified by {target.qualifiedBy || "workspace owner"}
                        </span>
                        <button
                          className="button secondary small"
                          onClick={() =>
                            createOutreach({ authorityTargetId: target.id })
                          }
                          disabled={
                            Boolean(busy) ||
                            targetDrafts.some((draft) =>
                              ["draft", "approved"].includes(draft.status),
                            )
                          }
                        >
                          Prepare outreach draft
                        </button>
                      </footer>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              title="No real publishers recorded"
              copy="Open one of the live research paths, inspect a real site, then record the evidence here."
            />
          )}
        </Panel>
      </div>

      <div className="authority-workbench-grid outreach-stage">
        <Panel eyebrow="3 · Human-approved outreach" title="Messages and follow-ups">
          {data.outreachDrafts.length ? (
            <div className="authority-outreach-list">
              {data.outreachDrafts.map((draft) => {
                const target = data.authorityTargets.find(
                  (item) => item.id === draft.authorityTargetId,
                );
                const followUps = data.authorityFollowUps.filter(
                  (item) => item.outreachDraftId === draft.id,
                );
                return (
                  <article key={draft.id}>
                    <header>
                      <div>
                        <span>
                          {target?.opportunityType || "Authority outreach"} · no
                          placement claimed
                        </span>
                        <h3>{draft.publisherName}</h3>
                      </div>
                      <i className={`delivery-state ${draft.status}`}>
                        {draft.status.replaceAll("_", " ")}
                      </i>
                    </header>
                    <strong>{draft.subject}</strong>
                    <pre>{draft.body}</pre>
                    <footer>
                      {(["draft", "rejected"] as const).includes(
                        draft.status as "draft" | "rejected",
                      ) && (
                        <button
                          className="button primary small"
                          onClick={() => outreachAction(draft.id, "approve")}
                          disabled={Boolean(busy)}
                        >
                          Approve exact message
                        </button>
                      )}
                      {(["draft", "approved"] as const).includes(
                        draft.status as "draft" | "approved",
                      ) && (
                        <button
                          className="button ghost small"
                          onClick={() => outreachAction(draft.id, "reject")}
                          disabled={Boolean(busy)}
                        >
                          Reject
                        </button>
                      )}
                      {draft.status === "approved" && (
                        <button
                          className="button secondary small"
                          onClick={() =>
                            outreachAction(draft.id, "mark-sent-manual")
                          }
                          disabled={Boolean(busy)}
                        >
                          Record manual send
                        </button>
                      )}
                    </footer>
                    {followUps.length > 0 && (
                      <div className="authority-follow-up-list">
                        <strong>Follow-up queue · never auto-sent</strong>
                        {followUps.map((followUp) => (
                          <article key={followUp.id}>
                            <div>
                              <span>Follow-up {followUp.sequence}</span>
                              <small>
                                Due {new Date(followUp.dueAt).toLocaleDateString()}
                              </small>
                            </div>
                            <p>{followUp.body}</p>
                            <i className={`delivery-state ${followUp.status}`}>
                              {followUp.status.replaceAll("_", " ")}
                            </i>
                            {followUp.status === "planned" && (
                              <footer>
                                <button
                                  className="button secondary small"
                                  onClick={() =>
                                    authorityFollowUpAction(
                                      followUp.id,
                                      "mark-sent-manual",
                                    )
                                  }
                                  disabled={Boolean(busy)}
                                >
                                  Record sent manually
                                </button>
                                <button
                                  className="button ghost small"
                                  onClick={() =>
                                    authorityFollowUpAction(followUp.id, "skip")
                                  }
                                  disabled={Boolean(busy)}
                                >
                                  Skip
                                </button>
                              </footer>
                            )}
                          </article>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <Empty
              title="No outreach drafts"
              copy="Only a publisher that passes every qualification check can produce an outreach draft."
            />
          )}
        </Panel>

        <Panel eyebrow="4 · Live verification" title="Placement evidence monitor">
          {qualifiedTargets.length ? (
            <form
              className="authority-placement-form"
              onSubmit={(event) => {
                event.preventDefault();
                verifyAuthorityPlacement(
                  Object.fromEntries(
                    new FormData(event.currentTarget),
                  ) as Record<string, string>,
                );
              }}
            >
              <label>
                Qualified publisher
                <select name="authorityTargetId" required>
                  <option value="">Choose publisher</option>
                  {qualifiedTargets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.publisherName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Evidence type
                <select name="evidenceType" required defaultValue="backlink">
                  <option value="backlink">Backlink — exact live link</option>
                  <option value="citation">Citation — name + local entity signal</option>
                  <option value="mention">Mention — exact business name</option>
                </select>
              </label>
              <label className="wide">
                Live publisher page containing the evidence
                <input
                  name="sourceUrl"
                  type="url"
                  required
                  placeholder="https://publisher.lt/article-or-directory-page"
                />
              </label>
              <label className="wide">
                Business destination URL for backlink checks
                <input
                  name="destinationUrl"
                  type="url"
                  defaultValue={business.website}
                  placeholder="https://business.example/service"
                />
              </label>
              <label className="wide">
                Related manually-sent outreach (optional)
                <select name="outreachDraftId" defaultValue="">
                  <option value="">Organic or previously existing evidence</option>
                  {sentDrafts.map((draft) => (
                    <option key={draft.id} value={draft.id}>
                      {draft.publisherName} · sent {draft.sentAt?.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="button primary wide"
                disabled={Boolean(busy)}
              >
                {busy === "authority-placement-verify"
                  ? "Checking live page…"
                  : "Check live evidence now"}
              </button>
            </form>
          ) : (
            <Empty
              title="Qualify a real publisher first"
              copy="Live verification is locked until the target passes the human evidence gate."
            />
          )}

          {data.authorityPlacements.length > 0 && (
            <div className="authority-placement-list">
              {data.authorityPlacements.map((placement) => {
                const target = data.authorityTargets.find(
                  (item) => item.id === placement.authorityTargetId,
                );
                const evidence = parsedRecord(placement.evidenceJson);
                return (
                  <article key={placement.id}>
                    <header>
                      <div>
                        <span>{placement.evidenceType}</span>
                        <h3>{target?.publisherName || "Publisher evidence"}</h3>
                      </div>
                      <i className={`placement-state ${placement.status}`}>
                        {placement.status}
                      </i>
                    </header>
                    <p>
                      {placement.status === "verified"
                        ? placement.evidenceType === "backlink"
                          ? `Exact destination link found${placement.anchorText ? ` with anchor “${placement.anchorText}”` : ""}.`
                          : "Required live entity evidence was found on the page."
                        : recordText(evidence || {}, "reason") ||
                          "The required evidence was not present during the latest check."}
                    </p>
                    {placement.relAttributes && (
                      <small>Link rel: {placement.relAttributes || "standard"}</small>
                    )}
                    <div className="authority-placement-links">
                      <a href={placement.sourceUrl} target="_blank" rel="noreferrer">
                        Open evidence page ↗
                      </a>
                      <button
                        className="button ghost small"
                        onClick={() =>
                          verifyAuthorityPlacement({ placementId: placement.id })
                        }
                        disabled={Boolean(busy)}
                      >
                        Re-check live
                      </button>
                    </div>
                    <footer>
                      <span>HTTP {placement.httpStatus || "unavailable"}</span>
                      <time>
                        {placement.checkedAt
                          ? new Date(placement.checkedAt).toLocaleString()
                          : "Not checked"}
                      </time>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <div className="guardrail authority-guardrail">
        <span>Evidence-locked authority</span>
        <strong>
          No automated sending, no fake profiles, no paid-link promises and no
          backlink status without a successful live-page verification.
        </strong>
      </div>
    </div>
  );
}

function GrowthBlueprint({ plan }: { plan: NinetyDayCampaign }) {
  const pages = Array.isArray(plan.pageBlueprint) ? plan.pageBlueprint : [];
  const prompts = Array.isArray(plan.aiPromptPortfolio)
    ? plan.aiPromptPortfolio
    : [];
  const discovery = Array.isArray(plan.authorityDiscovery)
    ? plan.authorityDiscovery
    : [];
  const publishing = plan.publishingSystem;
  if (!pages.length && !prompts.length && !discovery.length) return null;

  return (
    <section className="growth-blueprint" aria-label="Local growth execution graph">
      <div className="blueprint-heading">
        <div>
          <p className="eyebrow">Local Growth Execution Graph</p>
          <h2>Every intent gets a page, proof gate and next action.</h2>
        </div>
        <span>{pages.length} connected destinations</span>
      </div>

      {pages.length > 0 && (
        <div className="page-blueprint-grid">
          {pages.map((page, index) => (
            <article key={page.key}>
              <header>
                <span>0{index + 1}</span>
                <i>{page.pageType}</i>
              </header>
              <h3>{page.title}</h3>
              <strong>{page.targetQuery}</strong>
              <p>{page.jobToBeDone}</p>
              <dl>
                <div>
                  <dt>Intent</dt>
                  <dd>{page.searchIntent}</dd>
                </div>
                <div>
                  <dt>Schema</dt>
                  <dd>{page.schemaTypes.join(" · ")}</dd>
                </div>
                <div>
                  <dt>Links to</dt>
                  <dd>{page.internalLinks.join(" · ")}</dd>
                </div>
              </dl>
              <details>
                <summary>Proof required · {page.proofNeeded.length}</summary>
                <ul>{page.proofNeeded.map((item) => <li key={item}>{item}</li>)}</ul>
              </details>
              <footer>{page.conversionAction}</footer>
            </article>
          ))}
        </div>
      )}

      <div className="blueprint-two-col">
        <Panel eyebrow="AI Answer Radar" title="Prompts mapped to owned answers">
          <div className="ai-prompt-list">
            {prompts.map((item, index) => (
              <article key={`${item.prompt}-${index}`}>
                <span>{index + 1}</span>
                <div>
                  <small>{item.intent} · hypothesis</small>
                  <h3>{item.prompt}</h3>
                  <p>{item.targetAnswer}</p>
                  <i>Destination: {item.targetPage}</i>
                </div>
              </article>
            ))}
          </div>
        </Panel>

        <Panel eyebrow="Authority Finder" title="Live paths to real publishers">
          <div className="authority-discovery-list">
            {discovery.map((item, index) => {
              const link = safeLink(item.searchUrl);
              return (
                <article key={`${item.opportunityType}-${index}`}>
                  <div>
                    <span>{item.opportunityType}</span>
                    <small>{item.searchQuery}</small>
                  </div>
                  <p>{item.pitchAngle}</p>
                  <i>Target: {item.targetAsset}</i>
                  {link && (
                    <a href={link} target="_blank" rel="noreferrer">
                      Open live search ↗
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        </Panel>
      </div>

      {publishing && (
        <section className="publishing-runway">
          <header>
            <div>
              <p className="eyebrow">Publishing runway</p>
              <h2>AI accelerates production; evidence and ownership control release.</h2>
            </div>
            <span>Human approval required</span>
          </header>
          <p>{publishing.weeklyCadence}</p>
          <div>
            <section>
              <strong>Quality gate</strong>
              <ol>{publishing.qualityGate.map((item) => <li key={item}>{item}</li>)}</ol>
            </section>
            <section>
              <strong>Distribution loop</strong>
              <ol>{publishing.distributionSteps.map((item) => <li key={item}>{item}</li>)}</ol>
            </section>
          </div>
          <footer>{publishing.channels.join(" · ")}</footer>
        </section>
      )}
    </section>
  );
}

function CampaignView({
  data,
  generate,
  generateImage,
  busy,
}: {
  data: ReturnType<typeof scopeFor>;
  generate: (horizonDays?: CampaignHorizonDays, startDay?: number) => void;
  generateImage: (
    campaignId: string,
    articleKey: string,
  ) => void;
  busy: string;
}) {
  const [horizonDays, setHorizonDays] = useState<CampaignHorizonDays>(30);
  const [startDay, setStartDay] = useState(1);
  const campaign = data.campaigns[0];
  let plan: NinetyDayCampaign | null = null;
  if (campaign) {
    try {
      plan = JSON.parse(campaign.planJson) as NinetyDayCampaign;
    } catch {
      plan = null;
    }
  }
  return (
    <section className="campaign-workspace">
      <header className="page-title">
        <div>
          <p className="eyebrow">Selective growth windows</p>
          <h1>Generate only the next day, week, 30, 60, or 90 days.</h1>
          <p>
            Growth OS compiles the captured dossier locally, then OpenAI can
            enrich the campaign when connected. Neither mode invents rankings,
            news, backlink prospects, traffic or guarantees.
          </p>
        </div>
        <div className="campaign-window-controls">
          <label>
            Window
            <select
              value={horizonDays}
              onChange={(event) =>
                setHorizonDays(Number(event.target.value) as CampaignHorizonDays)
              }
            >
              <option value={1}>Next 1 day</option>
              <option value={7}>Next 7 days</option>
              <option value={30}>Next 30 days</option>
              <option value={60}>Next 60 days</option>
              <option value={90}>Full 90 days</option>
            </select>
          </label>
          <label>
            Start day
            <input
              type="number"
              min={1}
              max={90}
              value={startDay}
              onChange={(event) =>
                setStartDay(Math.max(1, Math.min(90, Number(event.target.value))))
              }
            />
          </label>
          <button
            className="button primary"
            onClick={() => generate(horizonDays, startDay)}
            disabled={Boolean(busy)}
          >
            {busy === "campaign"
              ? "Building selected window…"
              : campaign
                ? "Generate selected revision"
                : "Build selected growth plan"}
          </button>
        </div>
      </header>
      {!campaign || !plan ? (
        <Panel title="No campaign revision yet">
          <Empty
            title="Build the local growth system from real scan evidence"
            copy="This works locally without an AI key. Add OPENAI_API_KEY later to enrich the wording and research plan; missing metrics always stay unavailable."
            action={
              <button
                className="button primary"
                onClick={() => generate(horizonDays, startDay)}
                disabled={Boolean(busy)}
              >
                Build from this dossier
              </button>
            }
          />
        </Panel>
      ) : (
        <>
          <section className="campaign-hero">
            <div>
              <span className="status ready">Draft · approval required</span>
              <h2>{plan.title}</h2>
              <p>{plan.summary}</p>
            </div>
            <dl>
              <div>
                <dt>Model</dt>
                <dd>{campaign.model}</dd>
              </div>
              <div>
                <dt>Window</dt>
                <dd>
                  Days {plan.window?.startDay || 1}–{plan.window?.endDay || 90}
                </dd>
              </div>
              <div>
                <dt>Articles</dt>
                <dd>{plan.articles.length}</dd>
              </div>
              <div>
                <dt>Mapped pages</dt>
                <dd>{plan.pageBlueprint?.length || 0}</dd>
              </div>
              <div>
                <dt>AI Answer Radar</dt>
                <dd>{plan.aiPromptPortfolio?.length || 0}</dd>
              </div>
              <div>
                <dt>Authority queues</dt>
                <dd>{plan.authorityQueue.length}</dd>
              </div>
            </dl>
            <small>{plan.evidenceBoundary}</small>
          </section>
          <div className="campaign-phases">
            {plan.phases.map((phase, index) => (
              <article key={phase.days}>
                <span>0{index + 1}</span>
                <small>{phase.days}</small>
                <h3>{phase.objective}</h3>
                <ul>
                  {phase.actions.slice(0, 5).map((action) => (
                    <li key={action}>{action}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <Panel eyebrow="Keyword architecture" title="Intent-led clusters">
            <div className="keyword-clusters">
              {plan.keywordClusters.map((cluster) => (
                <article key={cluster.cluster}>
                  <span>{cluster.intent}</span>
                  <h3>{cluster.cluster}</h3>
                  <strong>{cluster.primaryQuery}</strong>
                  <p>{cluster.supportingQueries.join(" · ")}</p>
                  <small>Destination: {cluster.destination}</small>
                </article>
              ))}
            </div>
          </Panel>
          <GrowthBlueprint plan={plan} />
          <Panel
            eyebrow="Publishing queue"
            title={`${plan.articles.length} evidence-gated article brief${plan.articles.length === 1 ? "" : "s"}`}
          >
            <div className="campaign-articles">
              {plan.articles.map((article) => {
                const asset = data.campaignAssets.find(
                  (item) =>
                    item.campaignId === campaign.id &&
                    item.articleKey === article.key,
                );
                return (
                  <article key={article.key}>
                    <div className="campaign-article-head">
                      <span>Week {article.week}</span>
                      <i>{article.status}</i>
                    </div>
                    {asset && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/campaign/assets/${asset.id}`}
                        alt={asset.altText}
                      />
                    )}
                    <h3>{article.title}</h3>
                    <p>
                      <strong>{article.targetQuery}</strong> · {article.intent} ·{" "}
                      {article.articleType}
                    </p>
                    <ol>
                      {article.outline.slice(0, 5).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ol>
                    <small>
                      Internal links: {article.internalLinks.join(" · ")}
                    </small>
                    <small>
                      Authority angle: {article.backlinkAngle}
                    </small>
                    <button
                      type="button"
                      className="button secondary small"
                      disabled={Boolean(busy) || Boolean(asset)}
                      onClick={() => generateImage(campaign.id, article.key)}
                    >
                      {asset
                        ? "Image generated"
                        : busy === `image:${article.key}`
                          ? "Generating image…"
                          : "Generate article image"}
                    </button>
                  </article>
                );
              })}
            </div>
          </Panel>
          <div className="two-col">
            <Panel eyebrow="Local publishing" title="Weekly profile posts">
              <div className="campaign-mini-list">
                {plan.localPosts.map((post) => (
                  <article key={`${post.week}-${post.topic}`}>
                    <span>W{post.week}</span>
                    <div>
                      <h3>{post.topic}</h3>
                      <p>{post.callToAction}</p>
                      <small>Verify first: {post.evidenceNeeded}</small>
                    </div>
                  </article>
                ))}
              </div>
            </Panel>
            <Panel
              eyebrow="Legitimate authority"
              title="Backlink research queue"
            >
              <div className="campaign-mini-list">
                {plan.authorityQueue.map((item, index) => (
                  <article key={`${item.opportunityType}-${index}`}>
                    <span>{index + 1}</span>
                    <div>
                      <h3>{item.opportunityType}</h3>
                      <p>{item.prospectCriteria}</p>
                      <small>
                        {item.status} · {item.risk} risk · {item.targetAsset}
                      </small>
                    </div>
                  </article>
                ))}
              </div>
            </Panel>
          </div>
          <div className="truth-boundary">
            <strong>Automation boundary</strong>
            <span>
              {plan.automation.publishingCadence} Measurement:{" "}
              {plan.automation.measurementCadence}. Approval gates:{" "}
              {plan.automation.approvalGates.join(" · ")}
            </span>
          </div>
        </>
      )}
    </section>
  );
}

const campaignStateLabel: Record<CampaignTask["state"], string> = {
  blocked: "Blocked",
  ready: "Ready",
  awaiting_approval: "Approval",
  running: "Running",
  verifying: "Verifying",
  completed: "Completed",
  failed: "Failed",
  not_measured: "Not measured",
};

function taskEvidenceSource(task: CampaignTask) {
  try {
    const evidence = JSON.parse(task.sourceEvidenceJson) as {
      source?: string;
      evidenceState?: string;
    };
    return [evidence.evidenceState, evidence.source]
      .filter(Boolean)
      .join(" · ");
  } catch {
    return "Evidence record attached";
  }
}

function AutopilotView({
  business,
  data,
  generate,
  taskAction,
  busy,
}: {
  business: Business;
  data: ReturnType<typeof scopeFor>;
  generate: () => void;
  taskAction: (
    taskId: string,
    action: CampaignTaskAction,
    note?: string,
  ) => void;
  busy: string;
}) {
  const [workstream, setWorkstream] = useState<
    "all" | CampaignTask["workstream"]
  >("all");
  const campaign = data.campaigns[0];
  let plan: NinetyDayCampaign | null = null;
  if (campaign) {
    try {
      plan = JSON.parse(campaign.planJson) as NinetyDayCampaign;
    } catch {
      plan = null;
    }
  }
  const tasks = campaign
    ? data.campaignTasks
        .filter((task) => task.campaignId === campaign.id)
        .sort((a, b) => {
          const stateOrder = {
            awaiting_approval: 0,
            ready: 1,
            running: 2,
            verifying: 3,
            blocked: 4,
            failed: 5,
            not_measured: 6,
            completed: 7,
          } as Record<CampaignTask["state"], number>;
          const priorityOrder = { P0: 0, P1: 1, P2: 2 };
          return (
            stateOrder[a.state] - stateOrder[b.state] ||
            priorityOrder[a.priority] - priorityOrder[b.priority] ||
            a.week - b.week ||
            a.scheduledAt.localeCompare(b.scheduledAt)
          );
        })
    : [];
  const visibleTasks =
    workstream === "all"
      ? tasks
      : tasks.filter((task) => task.workstream === workstream);
  const completed = tasks.filter((task) => task.state === "completed").length;
  const approvals = tasks.filter(
    (task) => task.state === "awaiting_approval",
  );
  const blocked = tasks.filter((task) => task.state === "blocked").length;
  const ready = tasks.filter((task) => task.state === "ready").length;
  const progress = tasks.length
    ? Math.round((completed / tasks.length) * 100)
    : 0;
  const workstreams = [
    "foundation",
    "technical",
    "website",
    "content",
    "local",
    "authority",
    "measurement",
  ] as const;

  const primaryAction = (task: CampaignTask) => {
    if (task.state === "awaiting_approval") {
      return (
        <div className="queue-actions">
          <button
            type="button"
            className="button primary small"
            onClick={() => taskAction(task.id, "approve")}
            disabled={Boolean(busy)}
          >
            Approve
          </button>
          <button
            type="button"
            className="button ghost small"
            onClick={() =>
              taskAction(
                task.id,
                "reject",
                "Rejected in the Growth OS approval inbox.",
              )
            }
            disabled={Boolean(busy)}
          >
            Reject
          </button>
        </div>
      );
    }
    if (task.state === "ready" && task.executionMode === "automatic") {
      return (
        <button
          type="button"
          className="button primary small"
          onClick={() => taskAction(task.id, "run")}
          disabled={Boolean(busy)}
        >
          {busy === `campaign-task:${task.id}` ? "Generating…" : "Generate draft"}
        </button>
      );
    }
    if (task.state === "ready" && task.executionMode === "guided") {
      return (
        <button
          type="button"
          className="button secondary small"
          onClick={() =>
            taskAction(
              task.id,
              "complete",
              "Completed and confirmed by the workspace operator.",
            )
          }
          disabled={Boolean(busy)}
        >
          Record completion
        </button>
      );
    }
    if (
      task.state === "failed" ||
      (task.state === "blocked" && task.approvalStatus === "rejected")
    ) {
      return (
        <button
          type="button"
          className="button secondary small"
          onClick={() => taskAction(task.id, "reopen")}
          disabled={Boolean(busy)}
        >
          Revise & reopen
        </button>
      );
    }
    if (task.state === "completed") {
      return (
        <button
          type="button"
          className="text-button"
          onClick={() => taskAction(task.id, "reopen")}
          disabled={Boolean(busy)}
        >
          Reopen
        </button>
      );
    }
    return null;
  };

  return (
    <section className="autopilot">
      <header className="autopilot-hero">
        <div className="autopilot-hero-copy">
          <p className="eyebrow">Growth Autopilot · local first</p>
          <h1>
            Give every website its <em>next best move.</em>
          </h1>
          <p>
            Growth OS turns the real dossier for {business.name} into a
            dependency-aware 90-day system. It generates drafts locally,
            pauses for ownership and publishing decisions, then records what
            was actually completed.
          </p>
          <div className="button-row">
            <button
              type="button"
              className="button primary"
              onClick={generate}
              disabled={Boolean(busy) || !data.scans.length}
            >
              {busy === "campaign"
                ? "Compiling growth system…"
                : campaign
                  ? "Compile new revision"
                  : "Build growth system"}
            </button>
            <span className="truth observed">
              {data.scans[0]
                ? `${data.scans[0].evidenceState} scan attached`
                : "scan required"}
            </span>
          </div>
        </div>
        <aside className="autopilot-progress">
          <div
            className="autopilot-progress-ring"
            style={{ "--progress": `${progress * 3.6}deg` } as CSSProperties}
          >
            <strong>{progress}%</strong>
            <span>executed</span>
          </div>
          <dl>
            <div>
              <dt>Ready</dt>
              <dd>{ready}</dd>
            </div>
            <div>
              <dt>Approvals</dt>
              <dd>{approvals.length}</dd>
            </div>
            <div>
              <dt>Blocked</dt>
              <dd>{blocked}</dd>
            </div>
          </dl>
        </aside>
      </header>

      {!campaign ? (
        <div className="autopilot-empty-grid">
          <Panel eyebrow="01 · Evidence" title="Start with what is true">
            <p>
              The latest scan, extension capture and business facts become the
              immutable baseline. Unavailable rankings, backlinks and traffic
              stay unavailable.
            </p>
          </Panel>
          <Panel eyebrow="02 · Compile" title="Create the 90-day operating plan">
            <p>
              The local rules engine works without an OpenAI key. A connected
              model can enrich wording, but it cannot overwrite the Metric
              Truth Policy.
            </p>
          </Panel>
          <Panel eyebrow="03 · Execute" title="Automate the safe work">
            <p>
              Briefs, local post drafts and authority research criteria can be
              generated. Publishing, outreach, ownership checks and payments
              require explicit human action.
            </p>
          </Panel>
        </div>
      ) : (
        <>
          <section className="autopilot-pulse">
            <div>
              <p className="eyebrow">Current campaign</p>
              <h2>{campaign.model}</h2>
              <span>
                {tasks.length} commands · {completed} completed · revision{" "}
                {new Date(campaign.createdAt).toLocaleDateString()}
              </span>
            </div>
            <div className="autopilot-next">
              <small>Next three moves</small>
              {tasks
                .filter((task) => task.state !== "completed")
                .slice(0, 3)
                .map((task, index) => (
                  <span key={task.id}>
                    <i>0{index + 1}</i>
                    {task.title}
                  </span>
                ))}
            </div>
          </section>

          {plan && <GrowthBlueprint plan={plan} />}

          <Panel
            eyebrow="Approval inbox"
            title={`${approvals.length} decision${approvals.length === 1 ? "" : "s"} waiting`}
            className="approval-inbox"
          >
            {approvals.length ? (
              <div className="approval-grid">
                {approvals.slice(0, 6).map((task) => (
                  <article key={task.id}>
                    <div>
                      <span>{task.workstream}</span>
                      <small>Week {task.week}</small>
                    </div>
                    <h3>{task.title}</h3>
                    <p>{task.description}</p>
                    <small>{taskEvidenceSource(task)}</small>
                    {primaryAction(task)}
                  </article>
                ))}
              </div>
            ) : (
              <div className="provider-gate neutral">
                <strong>No decision is waiting.</strong>
                <span>
                  Run a ready command or complete the next guided step.
                </span>
              </div>
            )}
          </Panel>

          <section className="queue-toolbar">
            <div>
              <p className="eyebrow">Execution queue</p>
              <h2>From evidence to verified growth.</h2>
            </div>
            <div className="queue-filters" aria-label="Filter command queue">
              <button
                type="button"
                className={workstream === "all" ? "active" : ""}
                onClick={() => setWorkstream("all")}
              >
                All <span>{tasks.length}</span>
              </button>
              {workstreams.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={workstream === item ? "active" : ""}
                  onClick={() => setWorkstream(item)}
                >
                  {item}{" "}
                  <span>
                    {tasks.filter((task) => task.workstream === item).length}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <div className="execution-queue">
            {visibleTasks.map((task) => (
              <article
                key={task.id}
                className={`queue-card state-${task.state}`}
              >
                <div className="queue-state">
                  <span>{campaignStateLabel[task.state]}</span>
                  <i>{task.priority}</i>
                </div>
                <div className="queue-card-main">
                  <div className="queue-kicker">
                    <span>{task.phase}</span>
                    <small>
                      Week {task.week} · {task.executionMode} · {task.connector}
                    </small>
                  </div>
                  <h3>{task.title}</h3>
                  <p>{task.description}</p>
                  <div className="queue-evidence">
                    <span>Evidence</span>
                    <small>{taskEvidenceSource(task)}</small>
                  </div>
                  {task.blockingReason && (
                    <div className="queue-blocker">
                      <strong>Blocked by</strong>
                      <span>{task.blockingReason}</span>
                    </div>
                  )}
                </div>
                <div className="queue-card-action">{primaryAction(task)}</div>
              </article>
            ))}
          </div>

          <div className="truth-boundary autopilot-boundary">
            <strong>Automation boundary</strong>
            <span>
              Growth OS may generate and organize drafts. It never fabricates
              metrics, reviews, prospects or backlinks, and it does not bypass
              logins, CAPTCHAs, payments, publishing approval or third-party
              acceptance.
            </span>
          </div>
        </>
      )}
    </section>
  );
}

function TeamAccessManager({
  businesses,
  currentEmail,
}: {
  businesses: Business[];
  currentEmail: string;
}) {
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitation[]>([]);
  const [inviteUrl, setInviteUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const applyPayload = (payload: {
    members?: WorkspaceMember[];
    invitations?: WorkspaceInvitation[];
  }) => {
    setMembers(payload.members || []);
    setInvitations(payload.invitations || []);
  };

  useEffect(() => {
    let active = true;
    fetch("/api/team", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as {
          members?: WorkspaceMember[];
          invitations?: WorkspaceInvitation[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error || "Team access could not load.");
        }
        return payload;
      })
      .then((payload) => {
        if (active) applyPayload(payload);
      })
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Team access could not load.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const invite = async (form: HTMLFormElement) => {
    const values = new FormData(form);
    setBusy("invite");
    setError("");
    try {
      const scope = String(values.get("businessScope") || "all");
      const response = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: values.get("email"),
          role: values.get("role"),
          businessIds: scope === "all" ? ["*"] : [scope],
        }),
      });
      const payload = (await response.json()) as {
        members?: WorkspaceMember[];
        invitations?: WorkspaceInvitation[];
        invitation?: { url?: string };
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Invitation failed.");
      applyPayload(payload);
      setInviteUrl(payload.invitation?.url || "");
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invitation failed.");
    } finally {
      setBusy("");
    }
  };

  const updateMember = async (
    member: WorkspaceMember,
    update: { role?: string; status?: string },
  ) => {
    setBusy(member.id);
    setError("");
    try {
      const response = await fetch("/api/team", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: member.id,
          role: update.role || member.role,
          status: update.status || member.status,
          businessIds:
            member.businessScope === "all" ? ["*"] : member.businessScope,
        }),
      });
      const payload = (await response.json()) as {
        members?: WorkspaceMember[];
        invitations?: WorkspaceInvitation[];
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Member update failed.");
      applyPayload(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Member update failed.");
    } finally {
      setBusy("");
    }
  };

  const revokeInvitation = async (invitationId: string) => {
    setBusy(invitationId);
    setError("");
    try {
      const response = await fetch("/api/team", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      const payload = (await response.json()) as {
        members?: WorkspaceMember[];
        invitations?: WorkspaceInvitation[];
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Invitation could not be revoked.");
      applyPayload(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invitation could not be revoked.");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="team-access-center">
      <header>
        <div>
          <p className="eyebrow">Agency access</p>
          <h2>One workspace, explicit roles, exact business scope.</h2>
        </div>
        <span>{members.filter((member) => member.status === "active").length} active</span>
      </header>
      <div className="team-access-grid">
        <form
          className="team-invite-form"
          onSubmit={(event) => {
            event.preventDefault();
            invite(event.currentTarget);
          }}
        >
          <h3>Invite a teammate</h3>
          <label>
            <span>Email</span>
            <input type="email" name="email" placeholder="teammate@agency.com" required />
          </label>
          <div className="team-form-row">
            <label>
              <span>Role</span>
              <select name="role" defaultValue="member">
                <option value="admin">Admin · approve and manage</option>
                <option value="member">Member · operate assigned work</option>
                <option value="viewer">Viewer · read only</option>
              </select>
            </label>
            <label>
              <span>Business access</span>
              <select name="businessScope" defaultValue="all">
                <option value="all">All businesses</option>
                {businesses.map((business) => (
                  <option key={business.id} value={business.id}>{business.name}</option>
                ))}
              </select>
            </label>
          </div>
          <button className="button primary" disabled={Boolean(busy)}>
            {busy === "invite" ? "Creating secure link…" : "Create 7-day invitation"}
          </button>
          {inviteUrl && (
            <div className="team-invite-link">
              <input value={inviteUrl} readOnly aria-label="Invitation link" />
              <button
                type="button"
                className="button secondary small"
                onClick={() => navigator.clipboard.writeText(inviteUrl)}
              >
                Copy
              </button>
            </div>
          )}
          {error && <small className="team-error">{error}</small>}
        </form>

        <div className="team-member-list">
          <h3>Workspace members</h3>
          {members.map((member) => (
            <article key={member.id} className={member.status}>
              <div>
                <strong>{member.email}</strong>
                <small>
                  {member.businessScope === "all"
                    ? "All businesses"
                    : `${member.businessScope.length} assigned business${member.businessScope.length === 1 ? "" : "es"}`}
                </small>
              </div>
              {member.role === "owner" ? (
                <span className="team-role owner">Owner</span>
              ) : (
                <div className="team-member-actions">
                  <select
                    value={member.role}
                    disabled={busy === member.id}
                    onChange={(event) => updateMember(member, { role: event.target.value })}
                    aria-label={`Role for ${member.email}`}
                  >
                    <option value="admin">Admin</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    className="button ghost small"
                    disabled={busy === member.id || member.email === currentEmail}
                    onClick={() => updateMember(member, {
                      status: member.status === "active" ? "suspended" : "active",
                    })}
                  >
                    {member.status === "active" ? "Suspend" : "Restore"}
                  </button>
                </div>
              )}
            </article>
          ))}
          {invitations.filter((item) => item.status === "pending").map((invitation) => (
            <article key={invitation.id} className="pending">
              <div>
                <strong>{invitation.email}</strong>
                <small>Pending · expires {new Date(invitation.expiresAt).toLocaleDateString()}</small>
              </div>
              <button
                className="button ghost small"
                disabled={busy === invitation.id}
                onClick={() => revokeInvitation(invitation.id)}
              >
                Revoke
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

type PublicApiControlState = {
  engineVersion?: string;
  apiVersion?: string;
  scopes?: string[];
  credentials?: Array<{
    id: string;
    name: string;
    mode: string;
    tokenHint: string;
    secretFingerprint: string;
    scopes: string[];
    businessScope: "all" | string[];
    status: string;
    rateLimitPerMinute: number;
    monthlyRequestQuota: number;
    monthlyCostQuotaUnits: number;
    expiresAt?: string | null;
    lastUsedAt?: string | null;
  }>;
  usage?: Array<{
    credentialId: string;
    requestCount: number;
    costUnits: number;
  }>;
  audit?: Array<{
    id: string;
    credentialId: string;
    method: string;
    path: string;
    outcome: string;
    statusCode: number;
    createdAt: string;
  }>;
  webhooks?: {
    eventTypes?: string[];
    subscriptions?: Array<{
      id: string;
      name: string;
      endpointUrl: string;
      eventTypes: string[];
      status: string;
      secretFingerprint: string;
      consecutiveFailures: number;
      lastDeliveryAt?: string | null;
      lastDeliveryStatus: string;
    }>;
    deliveries?: Array<{
      id: string;
      eventType: string;
      status: string;
      attemptCount: number;
      lastHttpStatus?: number | null;
      lastError?: string;
      createdAt: string;
    }>;
  };
  securityBoundary?: string;
};

function PublicApiControlCenter({ businesses }: { businesses: Business[] }) {
  const [state, setState] = useState<PublicApiControlState | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    label: string;
    value: string;
  } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/public-api", { cache: "no-store" });
    const payload = (await response.json()) as PublicApiControlState & {
      error?: string;
    };
    if (!response.ok) throw new Error(payload.error || "Public API control state could not load.");
    setState(payload);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load().catch((cause) =>
        setError(cause instanceof Error ? cause.message : "Public API control state could not load."),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const operate = async (operation: string, body: Record<string, unknown>) => {
    setBusy(operation);
    setError("");
    try {
      const response = await fetch("/api/public-api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, ...body }),
      });
      const payload = (await response.json()) as {
        result?: {
          apiKey?: string;
          signingSecret?: string;
          credential?: { name?: string };
          subscription?: { name?: string };
        };
        state?: PublicApiControlState;
        error?: string;
      };
      if (!response.ok || !payload.state) {
        throw new Error(payload.error || "Public API control operation failed.");
      }
      setState(payload.state);
      if (payload.result?.apiKey) {
        setOneTimeSecret({
          label: `${payload.result.credential?.name || "API"} key · shown once`,
          value: payload.result.apiKey,
        });
      } else if (payload.result?.signingSecret) {
        setOneTimeSecret({
          label: `${payload.result.subscription?.name || "Webhook"} signing secret · shown once`,
          value: payload.result.signingSecret,
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Public API control operation failed.");
    } finally {
      setBusy("");
    }
  };

  const scopes = state?.scopes || [];
  const eventTypes = state?.webhooks?.eventTypes || [];
  const defaultScopes = [
    "businesses:read",
    "scans:read",
    "scans:write",
    "evidence:read",
    "opportunities:read",
    "actions:read",
    "metrics:read",
  ];
  const defaultEvents = [
    "scan.completed",
    "opportunity.discovered",
    "action.approved",
    "workflow.succeeded",
    "verification.verified",
    "verification.failed",
  ];

  return (
    <section className="public-api-control-center">
      <header>
        <div>
          <p className="eyebrow">Public Growth OS API · v1 / v9.39</p>
          <h2>Scoped integrations, signed writes and inspectable webhooks.</h2>
          <p>
            Keys are shown once and stored only as hashes. Every API mutation
            requires an HMAC signature, one-time nonce and idempotency key;
            action execution still passes the deterministic policy and durable
            workflow gates.
          </p>
        </div>
        <a className="button secondary small" href="/api/v1/openapi.json" target="_blank">
          OpenAPI 3.1
        </a>
      </header>

      {oneTimeSecret && (
        <div className="one-time-api-secret">
          <strong>{oneTimeSecret.label}</strong>
          <code>{oneTimeSecret.value}</code>
          <div>
            <button
              className="button primary small"
              onClick={() => navigator.clipboard.writeText(oneTimeSecret.value)}
            >
              Copy now
            </button>
            <button className="button ghost small" onClick={() => setOneTimeSecret(null)}>
              I saved it
            </button>
          </div>
          <small>Growth OS cannot reveal this value again. Rotate it if it is lost.</small>
        </div>
      )}

      <div className="public-api-forms">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            operate("create-key", {
              name: values.get("name"),
              scopes: values.getAll("scopes"),
              businessScope: [values.get("businessScope") || "*"],
              expiresInDays: Number(values.get("expiresInDays") || 90),
              rateLimitPerMinute: 120,
              monthlyRequestQuota: 10000,
              monthlyCostQuotaUnits: 25000,
            });
          }}
        >
          <h3>Create scoped API key</h3>
          <label>
            Integration name
            <input name="name" placeholder="Agency CRM" required />
          </label>
          <div className="team-form-row">
            <label>
              Business scope
              <select name="businessScope" defaultValue="*">
                <option value="*">All businesses</option>
                {businesses.map((business) => (
                  <option key={business.id} value={business.id}>{business.name}</option>
                ))}
              </select>
            </label>
            <label>
              Expiry
              <select name="expiresInDays" defaultValue="90">
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="365">1 year</option>
              </select>
            </label>
          </div>
          <label>
            Scopes
            <select name="scopes" multiple defaultValue={defaultScopes} size={6}>
              {scopes.map((scope) => <option key={scope} value={scope}>{scope}</option>)}
            </select>
          </label>
          <button className="button primary" disabled={Boolean(busy)}>
            {busy === "create-key" ? "Creating once-visible key…" : "Create key"}
          </button>
        </form>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            operate("create-webhook", {
              name: values.get("name"),
              endpointUrl: values.get("endpointUrl"),
              eventTypes: values.getAll("eventTypes"),
            });
          }}
        >
          <h3>Create signed webhook</h3>
          <label>
            Destination name
            <input name="name" placeholder="CRM production" required />
          </label>
          <label>
            HTTPS endpoint
            <input name="endpointUrl" type="url" placeholder="https://crm.example/webhooks/growth-os" required />
          </label>
          <label>
            Canonical events
            <select name="eventTypes" multiple defaultValue={defaultEvents} size={6}>
              {eventTypes.map((eventType) => <option key={eventType} value={eventType}>{eventType}</option>)}
            </select>
          </label>
          <button className="button primary" disabled={Boolean(busy)}>
            {busy === "create-webhook" ? "Encrypting signing secret…" : "Create webhook"}
          </button>
        </form>
      </div>

      {error && <p className="team-error">{error}</p>}

      <div className="public-api-ledgers">
        <div>
          <h3>API credentials</h3>
          {(state?.credentials || []).map((credential) => {
            const usage = state?.usage?.find((item) => item.credentialId === credential.id);
            return (
              <article key={credential.id}>
                <div>
                  <strong>{credential.name}</strong>
                  <code>{credential.tokenHint}</code>
                  <small>
                    {credential.status} · {credential.scopes.length} scopes · {credential.businessScope === "all" ? "all businesses" : `${credential.businessScope.length} business`}
                  </small>
                  <small>
                    {usage?.requestCount || 0}/{credential.monthlyRequestQuota} requests · {usage?.costUnits || 0}/{credential.monthlyCostQuotaUnits} cost units
                  </small>
                </div>
                <div>
                  <button
                    className="button secondary small"
                    disabled={Boolean(busy) || credential.status === "revoked"}
                    onClick={() => operate("rotate-key", { credentialId: credential.id, graceHours: 24 })}
                  >
                    Rotate
                  </button>
                  <button
                    className="button ghost small"
                    disabled={Boolean(busy) || credential.status === "revoked"}
                    onClick={() => {
                      if (window.confirm(`Revoke ${credential.name}? Existing clients will stop authenticating.`)) {
                        operate("revoke-key", { credentialId: credential.id });
                      }
                    }}
                  >
                    Revoke
                  </button>
                </div>
              </article>
            );
          })}
          {!state?.credentials?.length && <p>No public API credentials created.</p>}
        </div>

        <div>
          <h3>Webhook subscriptions</h3>
          {(state?.webhooks?.subscriptions || []).map((subscription) => (
            <article key={subscription.id}>
              <div>
                <strong>{subscription.name}</strong>
                <code>{subscription.endpointUrl}</code>
                <small>
                  {subscription.status} · {subscription.eventTypes.length} events · last {subscription.lastDeliveryStatus}
                </small>
                <small>Signing fingerprint {subscription.secretFingerprint}</small>
              </div>
              <div>
                <button className="button secondary small" disabled={Boolean(busy)} onClick={() => operate("test-webhook", { subscriptionId: subscription.id })}>
                  Queue test
                </button>
                <button className="button secondary small" disabled={Boolean(busy)} onClick={() => operate("rotate-webhook-secret", { subscriptionId: subscription.id })}>
                  Rotate secret
                </button>
                <button
                  className="button ghost small"
                  disabled={Boolean(busy)}
                  onClick={() => operate("set-webhook-status", {
                    subscriptionId: subscription.id,
                    status: subscription.status === "active" ? "disabled" : "active",
                  })}
                >
                  {subscription.status === "active" ? "Disable" : "Enable"}
                </button>
              </div>
            </article>
          ))}
          {!state?.webhooks?.subscriptions?.length && <p>No signed webhooks created.</p>}
          {!!state?.webhooks?.subscriptions?.length && (
            <button
              className="button secondary small"
              disabled={Boolean(busy)}
              onClick={() => operate("deliver-due-webhooks", {})}
            >
              Deliver due now
            </button>
          )}
        </div>
      </div>

      {!!state?.webhooks?.deliveries?.length && (
        <div className="webhook-delivery-ledger">
          <h3>Recent delivery receipts</h3>
          {state.webhooks.deliveries.slice(0, 12).map((delivery) => (
            <article key={delivery.id}>
              <span>{delivery.eventType}</span>
              <strong>{delivery.status}</strong>
              <small>
                attempt {delivery.attemptCount} · HTTP {delivery.lastHttpStatus || "—"}
                {delivery.lastError ? ` · ${delivery.lastError}` : ""}
              </small>
            </article>
          ))}
        </div>
      )}
      <small className="public-api-boundary">
        {state?.securityBoundary || "Loading API security boundary…"}
        Webhook delivery is at-least-once, retries are bounded, response bodies are not stored, and exhausted deliveries remain visible as dead-letter records.
      </small>
    </section>
  );
}

const mainAIProviderOptions = [
  { id: "gemini", label: "Google Gemini", mode: "cloud", model: "gemini-3.6-flash", baseUrl: "https://generativelanguage.googleapis.com/v1beta", authType: "x-api-key" },
  { id: "openai", label: "OpenAI", mode: "cloud", model: "gpt-5-mini", baseUrl: "https://api.openai.com/v1", authType: "bearer" },
  { id: "anthropic", label: "Anthropic", mode: "cloud", model: "claude-sonnet-4-5", baseUrl: "https://api.anthropic.com/v1", authType: "x-api-key" },
  { id: "deepseek", label: "DeepSeek", mode: "cloud", model: "deepseek-v4-flash", baseUrl: "https://api.deepseek.com", authType: "bearer" },
  { id: "groq", label: "Groq", mode: "cloud", model: "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1", authType: "bearer" },
  { id: "openrouter", label: "OpenRouter", mode: "cloud", model: "openai/gpt-4.1-mini", baseUrl: "https://openrouter.ai/api/v1", authType: "bearer" },
  { id: "mistral", label: "Mistral", mode: "cloud", model: "mistral-small-latest", baseUrl: "https://api.mistral.ai/v1", authType: "bearer" },
  { id: "ollama-cloud", label: "Ollama Cloud", mode: "cloud", model: "gpt-oss:120b-cloud", baseUrl: "https://ollama.com", authType: "bearer" },
  { id: "ollama", label: "Local Ollama", mode: "local", model: "", baseUrl: "http://127.0.0.1:11434", authType: "none" },
  { id: "custom", label: "Custom OpenAI-compatible gateway", mode: "custom", model: "", baseUrl: "", authType: "bearer" },
] as const;

function MainAIConnectionControl({
  connection,
  save,
  test,
  disconnect,
  busy,
}: {
  connection: WorkspaceSnapshot["aiProviderConnection"];
  save: (input: Record<string, string>) => void;
  test: () => void;
  disconnect: () => void;
  busy: string;
}) {
  const initial = mainAIProviderOptions.find(
    (option) => option.id === connection?.providerId,
  ) || mainAIProviderOptions[0];
  const [providerId, setProviderId] = useState(initial.id as string);
  const [model, setModel] = useState(connection?.model || initial.model);
  const [baseUrl, setBaseUrl] = useState(connection?.baseUrl || initial.baseUrl);
  const [authType, setAuthType] = useState(connection?.authType || initial.authType);
  const [apiKey, setApiKey] = useState("");
  const selected = mainAIProviderOptions.find(
    (option) => option.id === providerId,
  ) || mainAIProviderOptions[0];

  const chooseProvider = (nextId: string) => {
    const next = mainAIProviderOptions.find((option) => option.id === nextId);
    if (!next) return;
    setProviderId(next.id);
    setModel(next.model);
    setBaseUrl(next.baseUrl);
    setAuthType(next.authType);
    setApiKey("");
  };

  return (
    <section className="main-ai-connection-center">
      <header>
        <div>
          <p className="eyebrow">Compatibility main AI connection</p>
          <h2>Connect one engine behind explicit AI roles and evidence locks.</h2>
          <p>
            v9.28 separates Researcher, Strategist, Executor and Verifier permissions.
            The canonical Strategist can read only the locked GrowthAction evidence and create draft implementation augmentation; it cannot change canonical evidence, mutate the action contract, execute connectors, publish, deploy or bypass human approval. Search/Maps grounding remains a separate evidence capability when supported by the selected provider.
          </p>
          <p><a href="/ai-router">Open AI Task Router →</a> · v0.56 can keep multiple verified routes and select by task, recent health, cost tier and quality tier.</p>
        </div>
        <span className={`status ${connection?.status === "connected" ? "connected" : connection?.status === "error" ? "error" : "required"}`}>
          {connection?.status || "setup required"}
        </span>
      </header>
      <form
        className="main-ai-connection-form"
        onSubmit={(event) => {
          event.preventDefault();
          save({
            providerId,
            mode: selected.mode,
            model,
            baseUrl,
            authType: providerId === "custom" ? authType : selected.authType,
            apiKey,
          });
        }}
      >
        <label>
          Main AI provider
          <select value={providerId} onChange={(event) => chooseProvider(event.target.value)}>
            {mainAIProviderOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <label>
          Model
          <input
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="Exact provider model ID"
            required
          />
        </label>
        <label>
          Base URL
          <input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://provider.example/v1"
            required
          />
        </label>
        {providerId === "custom" && (
          <label>
            Authentication
            <select value={authType} onChange={(event) => setAuthType(event.target.value as typeof authType)}>
              <option value="bearer">Bearer token</option>
              <option value="x-api-key">x-api-key</option>
              <option value="none">No authentication</option>
            </select>
          </label>
        )}
        {!(providerId === "ollama" || (providerId === "custom" && authType === "none")) && (
          <label>
            API key
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                connection?.providerId === providerId && connection.hasCredential
                  ? "Saved securely · leave blank to keep"
                  : "Paste provider key"
              }
              autoComplete="off"
            />
          </label>
        )}
        <div className="main-ai-connection-actions">
          <button className="button primary" disabled={Boolean(busy)}>
            {busy === "ai-connection:save" ? "Saving…" : "Save main connection"}
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={test}
            disabled={Boolean(busy) || !connection || connection.status === "disconnected"}
          >
            {busy === "ai-connection:test" ? "Testing…" : "Test saved connection"}
          </button>
          {connection && connection.status !== "disconnected" && (
            <button
              type="button"
              className="button ghost"
              onClick={disconnect}
              disabled={Boolean(busy)}
            >
              Disconnect
            </button>
          )}
        </div>
      </form>
      <div className="main-ai-connection-truth">
        <div>
          <strong>{connection?.providerLabel || selected.label}</strong>
          <span>{connection?.model || model || "Choose a model"}</span>
        </div>
        <div>
          <strong>{connection?.hasCredential ? "Encrypted credential saved" : "No stored credential"}</strong>
          <span>{connection?.credentialFingerprint ? `Fingerprint ${connection.credentialFingerprint}` : "Raw keys never appear in dossiers or exports"}</span>
        </div>
        <div>
          <strong>{connection?.verifiedAt ? `Verified ${new Date(connection.verifiedAt).toLocaleString()}` : "Not yet verified"}</strong>
          <span>{connection?.grounding.detail || "Record a visible Google AI answer, then let the main engine analyze the locked evidence."}</span>
        </div>
      </div>
      {connection?.lastError && <p className="connection-error-copy">{connection.lastError}</p>}
      <small className="main-ai-cost-note">
        A connection test sends a minimal provider request and may consume a
        small amount of provider quota. Gemini Search/Maps grounding has free
        allowances on eligible tiers, but it is not unlimited.
      </small>
    </section>
  );
}

function ControlsView({
  data,
  checkout,
  manageBilling,
  saveBranding,
  saveAIConnection,
  testAIConnection,
  disconnectAIConnection,
  testConnection,
  syncMeasurements,
  profileLocations,
  loadProfileLocations,
  selectProfileLocation,
  disconnectProfile,
  busy,
}: {
  data: ReturnType<typeof scopeFor>;
  checkout: (plan: "starter" | "pro" | "agency") => void;
  manageBilling: () => void;
  saveBranding: (input: Record<string, string>) => void;
  saveAIConnection: (input: Record<string, string>) => void;
  testAIConnection: () => void;
  disconnectAIConnection: () => void;
  testConnection: (providerId: string) => void;
  syncMeasurements: (providerId: string) => void;
  profileLocations: GoogleBusinessProfileLocationOption[];
  loadProfileLocations: () => void;
  selectProfileLocation: (locationName: string) => void;
  disconnectProfile: () => void;
  busy: string;
}) {
  const [selectedProfileLocation, setSelectedProfileLocation] = useState("");
  const profileIntegration = data.integrations.find(
    (integration) => integration.id === "business-profile",
  );
  const profileConnection = data.providerConnections.find(
    (connection) => connection.providerId === "business-profile",
  );
  const searchConsoleConnection = data.providerConnections.find(
    (connection) => connection.providerId === "search-console",
  );
  const profileCardStatus =
    profileConnection?.status === "connected"
      ? "connected"
      : profileConnection?.status === "error"
        ? "error"
        : profileConnection?.status === "disconnected"
          ? "required"
          : "ready";
  const profileStatusLabel = profileConnection?.status
    ? profileConnection.status.replaceAll("_", " ")
    : profileIntegration?.configured
      ? "runtime ready"
      : "setup required";
  const selectedProfileLocationIsValid = profileLocations.some(
    (location) => location.name === selectedProfileLocation,
  );
  const connected =
    data.integrations.filter(
      (integration) =>
        !["business-profile", "search-console"].includes(integration.id) &&
        integration.status === "connected",
    ).length +
    (profileConnection?.status === "connected" ||
    (!profileConnection && profileIntegration?.status === "connected")
      ? 1
      : 0) +
    (searchConsoleConnection?.status === "connected" ? 1 : 0);
  const latestMeasurements = data.providerMeasurements.slice(0, 8);
  const planCards = [
    {
      id: "starter" as const,
      name: "Starter",
      price: 39,
      summary: "One operator building a small local portfolio.",
      detail: "3 businesses · 100 scans · 10 campaigns",
    },
    {
      id: "pro" as const,
      name: "Pro",
      price: 149,
      summary: "A consultant running repeatable delivery.",
      detail: "20 businesses · 500 scans · 50 campaigns",
    },
    {
      id: "agency" as const,
      name: "Agency",
      price: 499,
      summary: "A team operating client growth systems.",
      detail: "100 businesses · 2,500 scans · 250 campaigns",
    },
  ];
  return (
    <>
      <section className="page-title">
        <div>
          <p className="eyebrow">Controls</p>
          <h1>Commercial infrastructure and integration readiness.</h1>
          <p>
            Save one main AI route in the encrypted workspace vault. Other
            licensed data providers can remain deployment-managed, and no
            secret is exposed in dossiers, reports or exports.
          </p>
        </div>
        {!data.access.canManageBilling ? (
          <span className="status ready">{data.access.role} access</span>
        ) : data.subscription?.providerCustomerId ? (
          <button
            className="button primary"
            onClick={manageBilling}
            disabled={Boolean(busy)}
          >
            Manage billing
          </button>
        ) : (
          <button
            className="button primary"
            onClick={() => checkout("pro")}
            disabled={Boolean(busy) || data.entitlement.personalMode}
          >
            {data.entitlement.personalMode ? "Personal mode active" : "Choose Pro"}
          </button>
        )}
      </section>
      <MainAIConnectionControl
        key={data.aiProviderConnection ? `${data.aiProviderConnection.id}:${data.aiProviderConnection.updatedAt}` : "main-ai-empty"}
        connection={data.aiProviderConnection}
        save={saveAIConnection}
        test={testAIConnection}
        disconnect={disconnectAIConnection}
        busy={busy}
      />
      <section className="commercial-control-center">
        <header>
          <div>
            <p className="eyebrow">Entitlements</p>
            <h2>Usage and billing use the same durable ledger.</h2>
          </div>
          <span className="status connected">
            {data.entitlement.personalMode
              ? "Local personal · unlimited"
              : `${data.entitlement.plan} plan`}
          </span>
        </header>
        <div className="usage-meter-grid">
          {(
            [
              ["businesses", "Businesses"],
              ["scans", "Scans this month"],
              ["campaigns", "Campaigns this month"],
              ["shares", "Dossier shares"],
              ["deliveries", "Delivery drafts"],
              ["outreach", "Outreach drafts"],
            ] as const
          ).map(([key, label]) => {
            const used = data.entitlement.used[key];
            const limit = data.entitlement.limits[key];
            const percent = limit ? Math.min(100, (used / limit) * 100) : 0;
            return (
              <article key={key}>
                <span>{label}</span>
                <strong>
                  {used} <small>/ {limit === null ? "∞" : limit}</small>
                </strong>
                <i>
                  <b style={{ width: `${percent}%` }} />
                </i>
              </article>
            );
          })}
        </div>
        {!data.entitlement.personalMode && data.access.canManageBilling && (
          <div className="pricing-grid">
            {planCards.map((plan) => {
              const current = data.entitlement.plan === plan.id;
              return (
                <article key={plan.id} className={plan.id === "pro" ? "featured" : ""}>
                  <span>{plan.name}</span>
                  <strong>
                    €{plan.price}<small>/month</small>
                  </strong>
                  <p>{plan.summary}</p>
                  <small>{plan.detail}</small>
                  <button
                    className={plan.id === "pro" ? "button primary" : "button secondary"}
                    onClick={() => checkout(plan.id)}
                    disabled={Boolean(busy) || current}
                  >
                    {current
                      ? "Current plan"
                      : busy === `checkout:${plan.id}`
                        ? "Opening secure checkout…"
                        : `Choose ${plan.name}`}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <div className="two-col workspace-governance-row">
        <Panel eyebrow="Workspace access" title="Authenticated role boundary">
          <div className="workspace-access-card">
            <dl>
              <div>
                <dt>Owner</dt>
                <dd>{data.access.ownerEmail}</dd>
              </div>
              <div>
                <dt>Mode</dt>
                <dd>{data.access.mode.replaceAll("-", " ")}</dd>
              </div>
              <div>
                <dt>Role</dt>
                <dd>{data.access.role}</dd>
              </div>
              <div>
                <dt>Strict runtime auth</dt>
                <dd>{data.access.requireAuthConfigured ? "enabled" : "local fallback allowed"}</dd>
              </div>
            </dl>
            <p>{data.access.platformBoundary}</p>
            {!data.access.requireAuthConfigured && data.access.mode === "hosted-identity" && (
              <small>
                Keep the Site access policy protected. Before widening access,
                set GROWTH_OS_REQUIRE_AUTH=true so requests without a platform
                identity cannot fall back to a local workspace.
              </small>
            )}
            <div>
              <a className="button secondary small" href="/api/workspace/export">
                Export complete workspace JSON
              </a>
              {data.access.mode === "hosted-identity" && (
                <a
                  className="button ghost small"
                  href="/signout-with-chatgpt?return_to=/"
                >
                  Sign out
                </a>
              )}
            </div>
          </div>
        </Panel>
        <Panel eyebrow="Onboarding truth" title="First-value completion">
          <div className="onboarding-control-summary">
            <strong>
              {data.onboarding.completedSteps}/{data.onboarding.totalSteps}
            </strong>
            <p>
              Each completed step is backed by a real scan, approval, campaign
              or delivery record in this workspace.
            </p>
            <ol>
              {data.onboarding.steps.map((step) => (
                <li key={step.id} className={step.complete ? "complete" : ""}>
                  <span>{step.complete ? "✓" : "·"}</span>
                  {step.title}
                </li>
              ))}
            </ol>
          </div>
        </Panel>
      </div>
      {data.access.canManageTeam && (
        <TeamAccessManager
          businesses={data.businesses}
          currentEmail={data.access.memberEmail}
        />
      )}
      {data.access.canManageTeam && (
        <PublicApiControlCenter businesses={data.businesses} />
      )}
      <div className="connection-summary" aria-label="Connection summary">
        <article>
          <span>Available now</span>
          <strong>{connected}</strong>
          <small>built-in or verified providers</small>
        </article>
        <article>
          <span>Optional adapters</span>
          <strong>{data.integrations.filter((item) => !item.builtIn).length}</strong>
          <small>activated only with your credentials</small>
        </article>
        <article>
          <span>Measured imports</span>
          <strong>{data.providerMeasurements.length}</strong>
          <small>durable external metric records</small>
        </article>
      </div>
      <div className="control-grid connection-center-grid">
        {profileIntegration && (
          <article
            className={`integration-card connection-card business-profile-connection ${profileCardStatus}`}
          >
            <header>
              <div className={`connector ${profileCardStatus}`}>GB</div>
              <span className={`status ${profileCardStatus}`}>
                {profileStatusLabel}
              </span>
            </header>
            <div className="connection-card-copy">
              <h3>{profileIntegration.label}</h3>
              <p>{profileIntegration.description}</p>
            </div>
            <div className="connection-capabilities">
              {profileIntegration.capabilities.map((capability) => (
                <span key={capability}>{capability}</span>
              ))}
            </div>
            <div className="connection-environment">
              <small>Deployment-owner OAuth values</small>
              <div>
                {profileIntegration.requiredEnvironment.map((name) => (
                  <code key={name}>{name}</code>
                ))}
              </div>
              <p>
                Tokens are encrypted server-side and scoped to {data.business.name}.
                The local access-token fields remain an optional personal fallback.
              </p>
            </div>
            {profileConnection?.status === "connected" && (
              <div className="profile-connection-selection connected">
                <small>Operator-selected location</small>
                <strong>{profileConnection.externalLocationLabel}</strong>
                <code>{profileConnection.externalLocationName}</code>
                <span>
                  Offline refresh {profileConnection.hasRefreshToken ? "ready" : "missing"}
                  {profileConnection.refreshedAt
                    ? ` · refreshed ${new Date(
                        profileConnection.refreshedAt,
                      ).toLocaleString()}`
                    : ""}
                </span>
              </div>
            )}
            {profileLocations.length > 0 && (
              <div className="profile-location-picker">
                <label>
                  <span>Authorized Google location</span>
                  <select
                    value={
                      selectedProfileLocationIsValid
                        ? selectedProfileLocation
                        : ""
                    }
                    onChange={(event) =>
                      setSelectedProfileLocation(event.target.value)
                    }
                  >
                    <option value="">Choose exact location…</option>
                    {profileLocations.map((location) => (
                      <option key={location.name} value={location.name}>
                        {location.title} — {location.address}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button primary small"
                  onClick={() => selectProfileLocation(selectedProfileLocation)}
                  disabled={Boolean(busy) || !selectedProfileLocationIsValid}
                >
                  {busy === "profile-location-select"
                    ? "Verifying again…"
                    : "Use this location"}
                </button>
              </div>
            )}
            <div className="connection-evidence">
              <strong>
                {profileConnection?.connectedAt
                  ? `Connected ${new Date(
                      profileConnection.connectedAt,
                    ).toLocaleString()}`
                  : profileConnection?.status === "needs_location"
                    ? "Authorization stored; location selection required"
                    : "No business-scoped location selected"}
              </strong>
              <span>
                {profileConnection?.lastError ||
                  "Growth OS never chooses a profile automatically. Reviews, replies and approved posts use only the location confirmed here."}
              </span>
              {profileIntegration.lastCheck && (
                <small>
                  Last API test {new Date(
                    profileIntegration.lastCheck.checkedAt,
                  ).toLocaleString()} · {profileIntegration.lastCheck.evidenceState}
                </small>
              )}
            </div>
            <footer>
              <a
                className="button primary small"
                href={`/api/connections/google-business-profile/start?businessId=${encodeURIComponent(
                  data.business.id,
                )}`}
              >
                {profileConnection && profileConnection.status !== "disconnected"
                  ? "Reconnect Google"
                  : "Connect Google"}
              </a>
              {profileConnection &&
                !["authorizing", "disconnected"].includes(
                  profileConnection.status,
                ) && (
                  <button
                    className="button secondary small"
                    onClick={loadProfileLocations}
                    disabled={Boolean(busy)}
                  >
                    {busy === "profile-locations-load"
                      ? "Loading real locations…"
                      : "Load locations"}
                  </button>
                )}
              <button
                className="button secondary small"
                onClick={() => testConnection(profileIntegration.id)}
                disabled={Boolean(busy)}
              >
                {busy === `connection:${profileIntegration.id}`
                  ? "Testing…"
                  : "Test API"}
              </button>
              <button
                className="button secondary small"
                onClick={() => syncMeasurements(profileIntegration.id)}
                disabled={
                  Boolean(busy) || profileConnection?.status !== "connected"
                }
              >
                {busy === `measurement:${profileIntegration.id}`
                  ? "Importing performance…"
                  : "Import performance"}
              </button>
              {profileConnection &&
                profileConnection.status !== "disconnected" && (
                  <button
                    className="button ghost small"
                    onClick={disconnectProfile}
                    disabled={Boolean(busy)}
                  >
                    {busy === "profile-disconnect" ? "Removing…" : "Disconnect"}
                  </button>
                )}
            </footer>
          </article>
        )}
        {data.integrations
          .filter((integration) => integration.id !== "business-profile")
          .map((integration) => (
          <article
            key={integration.id}
            className={`integration-card connection-card ${integration.status}`}
          >
            <header>
              <div className={`connector ${integration.status}`}>
                {integration.label.slice(0, 2).toUpperCase()}
              </div>
              <span className={`status ${integration.status}`}>
                {integration.status === "ready" && integration.configured
                  ? "configured"
                  : integration.status}
              </span>
            </header>
            <div className="connection-card-copy">
              <h3>{integration.label}</h3>
              <p>{integration.description}</p>
            </div>
            <div className="connection-capabilities">
              {integration.capabilities.map((capability) => (
                <span key={capability}>{capability}</span>
              ))}
            </div>
            {integration.id === "search-console" && searchConsoleConnection && (
              <div className="connection-evidence">
                <strong>
                  {searchConsoleConnection.status === "connected"
                    ? `Property: ${searchConsoleConnection.externalLocationLabel || searchConsoleConnection.externalLocationName}`
                    : searchConsoleConnection.status === "needs_property"
                      ? "Authorization stored; exact property selection required"
                      : searchConsoleConnection.status.replaceAll("_", " ")}
                </strong>
                <span>{searchConsoleConnection.lastError || "Per-business read-only Google OAuth. Growth OS does not add, delete or modify Search Console properties."}</span>
              </div>
            )}
            {integration.requiredEnvironment.length > 0 && (
              <div className="connection-environment">
                <small>Private environment values</small>
                <div>
                  {integration.requiredEnvironment.map((name) => (
                    <code key={name}>{name}</code>
                  ))}
                </div>
              </div>
            )}
            <div className="connection-evidence">
              <strong>
                {integration.lastCheck
                  ? `Last checked ${new Date(
                      integration.lastCheck.checkedAt,
                    ).toLocaleString()}`
                  : integration.builtIn
                    ? "Built into Growth OS"
                    : "Not tested yet"}
              </strong>
              <span>{integration.evidence}</span>
              {integration.lastCheck && (
                <small>
                  {integration.lastCheck.evidenceState} ·{" "}
                  {integration.lastCheck.latencyMs} ms
                </small>
              )}
            </div>
            <footer>
              {integration.builtIn ? (
                <span className="connection-built-in">No key required</span>
              ) : (
                <button
                  className="button secondary small"
                  onClick={() => testConnection(integration.id)}
                  disabled={Boolean(busy)}
                >
                  {busy === `connection:${integration.id}`
                    ? "Testing…"
                    : "Test connection"}
                </button>
              )}
              {integration.id === "search-console" && (
                <>
                  <a
                    className="button primary small"
                    href={`/api/connections/google-search-console/start?businessId=${encodeURIComponent(data.business.id)}`}
                  >
                    {searchConsoleConnection && searchConsoleConnection.status !== "disconnected"
                      ? "Reconnect Google"
                      : "Connect Google"}
                  </a>
                  {searchConsoleConnection?.status === "needs_property" && (
                    <a
                      className="button secondary small"
                      href={`/clients/${encodeURIComponent(data.business.id)}/onboarding`}
                    >
                      Choose property
                    </a>
                  )}
                  <button
                    className="button primary small"
                    onClick={() => syncMeasurements(integration.id)}
                    disabled={Boolean(busy) || searchConsoleConnection?.status !== "connected"}
                  >
                    {busy === `measurement:${integration.id}`
                      ? "Syncing…"
                      : "Sync 28 days"}
                  </button>
                </>
              )}
            </footer>
          </article>
          ))}
      </div>
      <div className="truth-boundary">
        <strong>Provider truth boundary</strong>
        <span>
          “Required” means that evidence stays unavailable. Growth OS does not
          replace missing provider responses with modelled rankings, traffic,
          competitors, reviews or backlinks.
        </span>
      </div>
      <Panel eyebrow="Measurement ledger" title="Imported provider evidence">
        {latestMeasurements.length ? (
          <div className="provider-measurement-table">
            {latestMeasurements.map((measurement) => (
              <article key={measurement.id}>
                <div>
                  <span>{measurement.providerId.replaceAll("-", " ")}</span>
                  <strong>{measurement.metric.replaceAll("_", " ")}</strong>
                </div>
                <b>
                  {measurement.unit === "ratio"
                    ? `${(measurement.value * 100).toFixed(1)}%`
                    : measurement.unit === "position"
                      ? measurement.value.toFixed(1)
                      : Math.round(measurement.value).toLocaleString()}
                </b>
                <small>
                  {measurement.periodStart}–{measurement.periodEnd} ·{" "}
                  {measurement.evidenceState}
                </small>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="No external measurements imported"
            copy="Connect Search Console and sync a verified property. Growth OS will not fill this ledger with estimates."
          />
        )}
      </Panel>
      <Panel
        eyebrow="Local-first release"
        title={`Growth OS Unified · v${UNIFIED_PRODUCT_VERSION}`}
        action={
          <a
            className="button primary"
            href={LOCAL_PRODUCT_DOWNLOAD_URL}
          >
            Download complete product
          </a>
        }
      >
        <div className="extension-release">
          <div>
            <span className="status connected">Windows one-click launcher</span>
            <h3>The OS, database, website factory and browser engine run together.</h3>
            <p>
              Extract once and run START_GROWTH_OS.bat. It installs missing
              project packages, selects port 4173 or the next available port,
              opens the local OS, and keeps all runtime secrets in .env.local.
            </p>
          </div>
          <ol>
            <li>
              Use Node.js 22.13+ or place the official portable Windows runtime
              under runtime\ without administrator access.
            </li>
            <li>Extract this product ZIP to one permanent folder.</li>
            <li>Double-click START_GROWTH_OS.bat.</li>
            <li>
              In Chrome, Load unpacked and select either the extracted product
              folder .
            </li>
          </ol>
        </div>
      </Panel>
      <Panel
        eyebrow="Standalone product"
        title={`Growth OS Scout · v${SCOUT_PRODUCT_VERSION}`}
        action={
          <a
            className="button primary"
            href={SCOUT_PRODUCT_DOWNLOAD_URL}
          >
            Download Scout extension
          </a>
        }
      >
        <div className="extension-release">
          <div>
            <span className="status connected">98 / 98 tests passing</span>
            <h3>A sellable browser product with the same evidence contract.</h3>
            <p>
              Scout keeps Maps capture, website audits, review intelligence,
              AI-provider options, unified dossier, history and export. It can
              work alone, then hand the same real evidence to Growth OS for
              strategy, publishing and 90-day execution.
            </p>
          </div>
          <ol>
            <li>Extract the small Scout ZIP to one permanent folder.</li>
            <li>Open chrome://extensions and enable Developer mode.</li>
            <li>
              Choose Load unpacked and select
              {` Growth-OS-Scout-v${SCOUT_PRODUCT_VERSION}.`}
            </li>
            <li>Pin Scout; use it alone or open Growth OS from its toolbar.</li>
          </ol>
        </div>
      </Panel>
      <Panel
        eyebrow="Chrome Web Store"
        title="Release readiness without false publication claims"
        action={
          <a className="button primary" href={SCOUT_PRODUCT_DOWNLOAD_URL}>
            Download validated upload ZIP
          </a>
        }
      >
        <div className="store-readiness-head">
          <div>
            <span>{data.releaseReadiness.extensionName}</span>
            <strong>v{data.releaseReadiness.extensionVersion}</strong>
            <small>Manifest V{data.releaseReadiness.manifestVersion}</small>
          </div>
          <dl>
            <div><dt>Ready</dt><dd>{data.releaseReadiness.readyChecks}</dd></div>
            <div><dt>Blocked</dt><dd>{data.releaseReadiness.blockedChecks}</dd></div>
            <div><dt>Manual</dt><dd>{data.releaseReadiness.manualChecks}</dd></div>
          </dl>
        </div>
        <div className="store-readiness-grid">
          {data.releaseReadiness.checks.map((check) => (
            <article key={check.id} className={check.state}>
              <i>{check.state === "ready" ? "✓" : check.state === "blocked" ? "!" : "↗"}</i>
              <div>
                <span>{check.state}</span>
                <h3>{check.label}</h3>
                <p>{check.detail}</p>
                {check.environment && <code>{check.environment}</code>}
              </div>
            </article>
          ))}
        </div>
        <div className="truth-boundary store-boundary">
          <strong>Operator boundary</strong>
          <span>
            Growth OS validates and packages Scout. Only the verified Chrome Web
            Store publisher can complete disclosures, upload, pay any account
            fee and submit the release for Google review.
          </span>
        </div>
      </Panel>
      <Panel eyebrow="Agency delivery" title="White-label dossier">
        <form
          className="brand-form"
          onSubmit={(event) => {
            event.preventDefault();
            saveBranding(
              Object.fromEntries(
                new FormData(event.currentTarget),
              ) as Record<string, string>,
            );
          }}
        >
          <label>
            Brand name
            <input
              name="brandName"
              defaultValue={data.branding.brandName}
              required
            />
          </label>
          <label>
            Accent
            <input
              name="accentColor"
              type="color"
              defaultValue={data.branding.accentColor}
            />
          </label>
          <label>
            HTTPS logo URL
            <input
              name="logoUrl"
              type="url"
              defaultValue={data.branding.logoUrl}
              placeholder="https://…"
            />
          </label>
          <button className="button primary" disabled={Boolean(busy)}>
            Save client branding
          </button>
        </form>
      </Panel>
      <div className="two-col">
        <Panel eyebrow="Plan" title="Workspace entitlement">
          <div className="billing">
            <span>Current plan</span>
            <strong>{data.entitlement.plan}</strong>
            <p>
              Stripe Checkout, signed subscription webhooks, a billing portal
              and operation-level plan enforcement use one subscription record.
            </p>
            <div>
              <b>{data.entitlement.used.scans}</b>
              <small>
                scans used since {data.entitlement.periodStart.slice(0, 10)}
              </small>
            </div>
          </div>
        </Panel>
        <Panel eyebrow="Audit" title="Recent activity">
          <div className="activity">
            {data.activity.slice(0, 8).map((item) => (
              <article key={item.id}>
                <i />
                <div>
                  <h3>{item.action.replaceAll("-", " ")}</h3>
                  <p>{item.detail}</p>
                  <small>{new Date(item.createdAt).toLocaleString()}</small>
                </div>
              </article>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
}

function scopeFor(snapshot: WorkspaceSnapshot, businessId: string) {
  return {
    business: snapshot.businesses.find((item) => item.id === businessId)!,
    businesses: snapshot.businesses,
    workspace: snapshot.workspace,
    branding: snapshot.branding,
    entitlement: snapshot.entitlement,
    subscription: snapshot.subscription,
    usage: snapshot.usage,
    onboarding: snapshot.onboarding,
    access: snapshot.access,
    releaseReadiness: snapshot.releaseReadiness,
    integrations: snapshot.integrations,
    activity: snapshot.activity,
    scans: snapshot.scans.filter((item) => item.businessId === businessId),
    findings: snapshot.findings.filter(
      (item) => item.businessId === businessId,
    ),
    tasks: snapshot.tasks
      .filter((item) => item.businessId === businessId)
      .sort((a, b) => {
        if (a.status === "done" && b.status !== "done") return 1;
        if (a.status !== "done" && b.status === "done") return -1;
        const priority = { P0: 0, P1: 1, P2: 2 } as Record<string, number>;
        return (priority[a.priority] ?? 9) - (priority[b.priority] ?? 9);
      }),
    strategies: snapshot.strategies.filter(
      (item) => item.businessId === businessId,
    ),
    websites: snapshot.websites.filter(
      (item) => item.businessId === businessId,
    ),
    managedSites: snapshot.managedSites.filter(
      (item) => item.businessId === businessId,
    ),
    managedSiteReleases: snapshot.managedSiteReleases.filter(
      (item) => item.businessId === businessId,
    ),
    content: snapshot.content.filter((item) => item.businessId === businessId),
    contentRevisions: snapshot.contentRevisions.filter(
      (item) => item.businessId === businessId,
    ),
    authority: snapshot.authority.filter(
      (item) => item.businessId === businessId,
    ),
    authorityTargets: snapshot.authorityTargets.filter(
      (item) => item.businessId === businessId,
    ),
    authorityPlacements: snapshot.authorityPlacements.filter(
      (item) => item.businessId === businessId,
    ),
    authorityFollowUps: snapshot.authorityFollowUps.filter(
      (item) => item.businessId === businessId,
    ),
    campaigns: snapshot.campaigns.filter(
      (item) => item.businessId === businessId,
    ),
    campaignAssets: snapshot.campaignAssets.filter(
      (item) => item.businessId === businessId,
    ),
    campaignTasks: snapshot.campaignTasks.filter(
      (item) => item.businessId === businessId,
    ),
    campaignApprovals: snapshot.campaignApprovals.filter(
      (item) => item.businessId === businessId,
    ),
    campaignExecutions: snapshot.campaignExecutions.filter(
      (item) => item.businessId === businessId,
    ),
    metrics: snapshot.metrics.filter((item) => item.businessId === businessId),
    connectionChecks: snapshot.connectionChecks.filter(
      (item) => !item.businessId || item.businessId === businessId,
    ),
    providerConnections: snapshot.providerConnections.filter(
      (item) => item.businessId === businessId,
    ),
    aiProviderConnection: snapshot.aiProviderConnection,
    aiRouter: snapshot.aiRouter,
    providerMeasurements: snapshot.providerMeasurements.filter(
      (item) => item.businessId === businessId,
    ),
    deliveryJobs: snapshot.deliveryJobs.filter(
      (item) => item.businessId === businessId,
    ),
    businessProfileReviews: snapshot.businessProfileReviews.filter(
      (item) => item.businessId === businessId,
    ),
    outreachDrafts: snapshot.outreachDrafts.filter(
      (item) => item.businessId === businessId,
    ),
    analytics: snapshot.analytics.find((item) => item.businessId === businessId) || {
      businessId,
      periodDays: 30 as const,
      pageViews: 0,
      sessions: 0,
      ctaClicks: 0,
      formStarts: 0,
      formSubmits: 0,
      lastEventAt: null,
    },
  };
}

function AddBusiness({
  close,
  save,
  busy,
}: {
  close: () => void;
  save: (input: Record<string, string>) => void;
  busy: boolean;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <form
        className="modal"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          save(values as Record<string, string>);
        }}
      >
        <header>
          <div>
            <p className="eyebrow">New dossier</p>
            <h2>Add a real business</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close">
            ×
          </button>
        </header>
        <div className="form-grid">
          <label>
            Business name
            <input name="name" required placeholder="North Star Dental" />
          </label>
          <label>
            Category
            <input name="category" required placeholder="Dental clinic" />
          </label>
          <label>
            City
            <input name="city" required placeholder="Vilnius" />
          </label>
          <label>
            Country
            <input name="country" required defaultValue="Lithuania" />
          </label>
          <label className="wide">
            Website
            <input name="website" type="url" placeholder="https://…" />
          </label>
          <label>
            Phone
            <input name="phone" placeholder="+370…" />
          </label>
          <label>
            Address
            <input name="address" placeholder="Street, city" />
          </label>
          <label className="wide">
            Primary goal
            <input
              name="primaryGoal"
              defaultValue="Increase qualified local enquiries"
            />
          </label>
        </div>
        <footer>
          <button type="button" className="button ghost" onClick={close}>
            Cancel
          </button>
          <button className="button primary" disabled={busy}>
            {busy ? "Creating…" : "Create dossier"}
          </button>
        </footer>
      </form>
    </div>
  );
}

function ShareDossier({
  businessId,
  close,
  notify,
}: {
  businessId: string;
  close: () => void;
  notify: (message: string) => void;
}) {
  const [shares, setShares] = useState<DossierShareSummary[]>([]);
  const [created, setCreated] = useState<{
    url: string;
    pdfUrl: string;
    expiresAt: string;
  } | null>(null);
  const [busy, setBusy] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openedAt] = useState(() => Date.now());

  const loadShares = useCallback(async () => {
    const response = await fetch(
      `/api/shares?businessId=${encodeURIComponent(businessId)}`,
      { cache: "no-store" },
    );
    const payload = (await response.json()) as {
      shares?: DossierShareSummary[];
      error?: string;
    };
    if (!response.ok || !payload.shares) {
      throw new Error(payload.error || "Dossier links could not be loaded.");
    }
    setShares(payload.shares);
  }, [businessId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadShares()
        .catch((cause) =>
          setError(
            cause instanceof Error
              ? cause.message
              : "Dossier links could not be loaded.",
          ),
        )
        .finally(() => setBusy(""));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadShares]);

  const createShare = async (form: HTMLFormElement) => {
    setBusy("create");
    setError("");
    setNotice("");
    try {
      const values = Object.fromEntries(new FormData(form)) as Record<
        string,
        string
      >;
      const response = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          label: values.label,
          permission: values.permission,
          clientName: values.clientName,
          clientEmail: values.clientEmail,
          expiresInDays: Number(values.expiresInDays),
        }),
      });
      const payload = (await response.json()) as {
        url?: string;
        pdfUrl?: string;
        expiresAt?: string;
        share?: DossierShareSummary;
        error?: string;
      };
      if (
        !response.ok ||
        !payload.url ||
        !payload.pdfUrl ||
        !payload.expiresAt ||
        !payload.share
      ) {
        throw new Error(payload.error || "Dossier link could not be created.");
      }
      setCreated({
        url: payload.url,
        pdfUrl: payload.pdfUrl,
        expiresAt: payload.expiresAt,
      });
      setShares((current) => [
        payload.share!,
        ...current.filter((share) => share.id !== payload.share!.id),
      ]);
      setNotice("The secure link is shown once. Copy it before closing.");
      notify("Client dossier link created.");
      form.reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Dossier link could not be created.",
      );
    } finally {
      setBusy("");
    }
  };

  const revokeShare = async (share: DossierShareSummary) => {
    if (
      !window.confirm(
        `Revoke “${share.label}”? Its dossier and PDF links will stop working immediately.`,
      )
    ) {
      return;
    }
    setBusy(`revoke:${share.id}`);
    setError("");
    try {
      const response = await fetch("/api/shares", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId,
          shareId: share.id,
          action: "revoke",
          note: "Revoked by the workspace owner from Client delivery.",
        }),
      });
      const payload = (await response.json()) as {
        shares?: DossierShareSummary[];
        error?: string;
      };
      if (!response.ok || !payload.shares) {
        throw new Error(payload.error || "Dossier link could not be revoked.");
      }
      setShares(payload.shares);
      notify("Client dossier link revoked.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Dossier link could not be revoked.",
      );
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <section
        className="modal share-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <p className="eyebrow">Client delivery</p>
            <h2>Manage dossier access</h2>
          </div>
          <button type="button" onClick={close} aria-label="Close share">
            ×
          </button>
        </header>
        <div className="share-body">
          <p>
            Create a view-only link or an exact-version client review. Links are
            bearer capabilities: send each one only to its intended recipient
            and revoke it when delivery is complete.
          </p>
          <form
            className="share-create-form"
            onSubmit={(event) => {
              event.preventDefault();
              createShare(event.currentTarget);
            }}
          >
            <label>
              Link label
              <input name="label" placeholder="August strategy review" />
            </label>
            <label>
              Access
              <select name="permission" defaultValue="review">
                <option value="review">Review and decide</option>
                <option value="view">View only</option>
              </select>
            </label>
            <label>
              Client name
              <input
                name="clientName"
                placeholder="Client or reviewer"
                required
              />
            </label>
            <label>
              Client email (optional)
              <input name="clientEmail" type="email" placeholder="client@example.com" />
            </label>
            <label>
              Expires
              <select name="expiresInDays" defaultValue="30">
                <option value="1">1 day</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
              </select>
            </label>
            <button className="button primary" disabled={Boolean(busy)}>
              {busy === "create" ? "Creating secure link…" : "Create client link"}
            </button>
          </form>

          {error && <div className="share-message error">{error}</div>}
          {notice && <div className="share-message success">{notice}</div>}

          {created && (
            <section className="share-created">
              <header>
                <span>New secure link</span>
                <small>
                  Expires {new Date(created.expiresAt).toLocaleDateString()}
                </small>
              </header>
              <label>
                Shareable dossier
                <input
                  value={created.url}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <div>
                <button
                  type="button"
                  className="button primary"
                  onClick={() => {
                    navigator.clipboard?.writeText(created.url);
                    setNotice("Dossier link copied.");
                  }}
                >
                  Copy link
                </button>
                <a
                  className="button secondary"
                  href={created.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open dossier
                </a>
                <a className="button ghost" href={created.pdfUrl}>
                  PDF
                </a>
              </div>
            </section>
          )}

          <section className="share-ledger">
            <header>
              <div>
                <span>Access ledger</span>
                <strong>{shares.length} created link{shares.length === 1 ? "" : "s"}</strong>
              </div>
              {busy === "loading" && <small>Loading…</small>}
            </header>
            {shares.length ? (
              <div>
                {shares.map((share) => {
                  const expired =
                    new Date(share.expiresAt).getTime() <= openedAt;
                  const state = share.revokedAt
                    ? "revoked"
                    : expired
                      ? "expired"
                      : "active";
                  return (
                    <article key={share.id} className={`share-ledger-row ${state}`}>
                      <div>
                        <span>{state}</span>
                        <h3>{share.label}</h3>
                        <p>
                          {share.permission === "review" ? "Review link" : "View only"}
                          {share.clientName ? ` · ${share.clientName}` : ""}
                          {` · expires ${new Date(share.expiresAt).toLocaleDateString()}`}
                        </p>
                        {share.latestFeedback && (
                          <small>
                            Latest decision: {share.latestFeedback.decision.replaceAll("_", " ")} by {share.latestFeedback.reviewerName}
                          </small>
                        )}
                      </div>
                      {!share.revokedAt && !expired && (
                        <button
                          type="button"
                          className="button ghost small"
                          onClick={() => revokeShare(share)}
                          disabled={Boolean(busy)}
                        >
                          {busy === `revoke:${share.id}` ? "Revoking…" : "Revoke"}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : busy !== "loading" ? (
              <div className="share-ledger-empty">
                No client link has been created for this business.
              </div>
            ) : null}
          </section>

          <small>
            Client access remains subject to the hosted Site access policy. The
            current owner-only deployment is safe for personal use; widen the
            audience only together with strict hosted authentication or an
            approved public client-delivery policy.
          </small>
        </div>
      </section>
    </div>
  );
}

const workspaceNavItems: Array<[View, string, string]> = [
  ["agency", "Portfolio", "⌘"],
  ["scan", "Research", "⌁"],
  ["dossier", "Dossiers", "◫"],
  ["autopilot", "Delivery", "✦"],
  ["controls", "Controls", "⚙"],
];

function OnboardingGuide({
  summary,
  selectView,
}: {
  summary: WorkspaceSnapshot["onboarding"];
  selectView: (view: View) => void;
}) {
  if (summary.complete) return null;
  const next = summary.steps.find((step) => step.id === summary.nextStepId);
  return (
    <section className="onboarding-guide" aria-label="Growth OS onboarding">
      <header>
        <div>
          <p className="eyebrow">First-value path</p>
          <h2>Grow one real business from evidence to delivery.</h2>
          <p>
            Progress advances only when the corresponding durable record exists.
            No demo completion or simulated setup state is used.
          </p>
        </div>
        <div className="onboarding-progress">
          <strong>
            {summary.completedSteps}/{summary.totalSteps}
          </strong>
          <span>verified steps</span>
        </div>
      </header>
      <div className="onboarding-steps">
        {summary.steps.map((step, index) => (
          <button
            key={step.id}
            className={step.complete ? "complete" : step.id === summary.nextStepId ? "next" : ""}
            onClick={() => selectView(step.view)}
          >
            <i>{step.complete ? "✓" : index + 1}</i>
            <span>
              <strong>{step.title}</strong>
              <small>{step.detail}</small>
            </span>
          </button>
        ))}
      </div>
      {next && (
        <footer>
          <span>Next verified milestone</span>
          <strong>{next.title}</strong>
          <button className="button primary small" onClick={() => selectView(next.view)}>
            Open next step
          </button>
        </footer>
      )}
    </section>
  );
}

function EmptyWorkspaceShell({
  snapshot,
  view,
  selectView,
  runIntake,
  importLead,
  openAdd,
  busy,
  error,
}: {
  snapshot: WorkspaceSnapshot;
  view: View;
  selectView: (view: View) => void;
  runIntake: (input: ScanIntake) => Promise<boolean>;
  importLead: (
    lead: ExtensionLead,
    market: { category: string; city: string; country: string },
  ) => Promise<boolean>;
  openAdd: () => void;
  busy: string;
  error: string;
}) {
  const nav = workspaceNavItems;
  return (
    <div className="app-shell growth-os-expert-mode-v1">
      <aside className="sidebar">
        <div className="logo">
          <span>GO</span>
          <div>
            <strong>Growth OS</strong>
            <small>Local growth system</small>
          </div>
        </div>
        <nav>
          {nav.map(([key, label, icon]) => (
            <button
              key={key}
              className={key === view ? "active" : ""}
              onClick={() => selectView(key)}
            >
              <i>{icon}</i>
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>Workspace</p>
          <strong>{snapshot.workspace.name}</strong>
          <small>
            {snapshot.entitlement.plan} ·{" "}
            {snapshot.entitlement.personalMode
              ? "unlimited local use"
              : `${snapshot.entitlement.used.scans}/${snapshot.entitlement.limits.scans ?? "∞"} monthly scans`}
          </small>
          <a href="/app">Open business workspace →</a>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="business-switcher">
            <span>+</span>
            <label>
              <small>Active dossier</small>
              <strong>No business selected</strong>
            </label>
          </div>
          <div className="top-actions">
            <button className="button secondary small" onClick={openAdd}>
              + Add business manually
            </button>
            <div className="avatar">GO</div>
          </div>
        </header>
        <main className="content"><a className="button primary" href="/research" target="_blank" rel="noopener noreferrer">Shared research workspace</a>
          {error && (
            <div className="error-banner">
              <span>!</span>
              <p>{error}</p>
            </div>
          )}
          <OnboardingGuide
            summary={snapshot.onboarding}
            selectView={selectView}
          />
          {view === "scan" && (
            <>
              <section className="empty-workspace-hero">
                <p className="eyebrow">Real-data workspace</p>
                <h1>Find and confirm the exact business.</h1>
                <p>
                  Enter a website, scan a Maps market, or identify one exact
                  company by name or Maps URL. Missing evidence stays unavailable.
                </p>
              </section>
              <GuidedScan
                business={null}
                run={runIntake}
                importLead={importLead}
                busy={busy}
              />
            </>
          )}
          {view === "agency" && (
            <Panel title="Agency God Mode needs a real business portfolio">
              <Empty
                title="Add or discover the first business"
                copy="The cross-business command center reads only durable business, opportunity, policy, workflow and verification records. It does not create demo portfolio rows."
                action={
                  <button
                    className="button primary"
                    onClick={() => selectView("scan")}
                  >
                    Start business discovery
                  </button>
                }
              />
            </Panel>
          )}
          {view === "dossier" && (
            <Panel title="No dossiers yet">
              <Empty
                title="Scan a market or add one business"
                copy="A unified dossier uses the confirmed business and its persisted research. Start research to select the exact business; Scout is an optional collection adapter."
                action={
                  <button
                    className="button primary"
                    onClick={() => selectView("scan")}
                  >
                    Open Business Radar
                  </button>
                }
              />
            </Panel>
          )}
          {view === "autopilot" && (
            <Panel title="Growth Autopilot needs a real dossier">
              <Empty
                title="Scan a website or Maps market first"
                copy="Autopilot compiles only from a real business record and captured evidence. It does not create a sample campaign."
                action={
                  <button
                    className="button primary"
                    onClick={() => selectView("scan")}
                  >
                    Start guided scan
                  </button>
                }
              />
            </Panel>
          )}
          {view === "controls" && (
            <>
              <section className="page-title">
                <div>
                  <p className="eyebrow">Local controls</p>
                  <h1>One private launcher, one integrated browser engine.</h1>
                  <p>
                    Use START_GROWTH_OS.bat for the local application. Add
                    optional provider values to .env.local; secrets never
                    belong in the browser interface.
                  </p>
                </div>
                <a
                  className="button primary"
                  href={LOCAL_PRODUCT_DOWNLOAD_URL}
                >
                  Download Growth OS
                </a>
              </section>
              <div className="control-grid">
                {snapshot.integrations.map((integration) => (
                  <article key={integration.id} className="integration-card">
                    <div className={`connector ${integration.status}`}>
                      {integration.label.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <span className={`status ${integration.status}`}>
                        {integration.status}
                      </span>
                      <h3>{integration.label}</h3>
                      <p>{integration.description}</p>
                    </div>
                  </article>
                ))}
              </div>
              {snapshot.access.canManageTeam && (
                <PublicApiControlCenter businesses={snapshot.businesses} />
              )}
            </>
          )}
        </main>
      </div>
      <nav className="mobile-nav">
        {nav.map(([key, label, icon]) => (
          <button
            key={key}
            className={view === key ? "active" : ""}
            onClick={() => selectView(key)}
          >
            <i>{icon}</i>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export function GrowthOSApp() {
  const [preparedDestination, setPreparedDestination] = useState("");
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [canonicalEvidence, setCanonicalEvidence] = useState<{ claims: Array<{ id: string; field: string; valueText: string; valueJson: string; provider: string; provenance: string; qualityState: string; confidence: number; observedAt: string; scopeJson: string }>; resolved?: Record<string, unknown>; twin?: Record<string, unknown> | null } | null>(null);
  const [outcomeLearning, setOutcomeLearning] = useState<OutcomeLearningState | null>(null);
  const [marketMemory, setMarketMemory] = useState<MarketMemoryState | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [view, setView] = useState<View>("agency");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [profileLocationState, setProfileLocationState] = useState<{
    businessId: string;
    locations: GoogleBusinessProfileLocationOption[];
  }>({ businessId: "", locations: [] });
  const [shareInfo, setShareInfo] = useState<{
    businessId: string;
  } | null>(null);

  const loadCanonicalEvidence = useCallback(async (businessId: string) => {
    if (!businessId) { setCanonicalEvidence(null); return; }
    const response = await fetch(`/api/canonical-evidence?businessId=${encodeURIComponent(businessId)}`, { cache: "no-store" });
    const payload = (await response.json()) as { claims?: Array<{ id: string; field: string; valueText: string; valueJson: string; provider: string; provenance: string; qualityState: string; confidence: number; observedAt: string; scopeJson: string }>; resolved?: Record<string, unknown>; twin?: Record<string, unknown> | null; error?: string };
    if (!response.ok || !payload.claims) throw new Error(payload.error || "Canonical evidence could not be loaded.");
    setCanonicalEvidence({ claims: payload.claims, resolved: payload.resolved, twin: payload.twin });
  }, []);

  const loadOutcomeLearning = useCallback(async (businessId: string) => {
    if (!businessId) { setOutcomeLearning(null); return; }
    const response = await fetch("/api/outcome-learning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId, operation: "list" }),
      cache: "no-store",
    });
    const payload = (await response.json()) as { state?: OutcomeLearningState; result?: OutcomeLearningState; error?: string };
    if (!response.ok || (!payload.state && !payload.result)) throw new Error(payload.error || "Outcome Learning state could not be loaded.");
    setOutcomeLearning(payload.state || payload.result || null);
  }, []);

  const loadMarketMemory = useCallback(async (businessId: string) => {
    if (!businessId) { setMarketMemory(null); return; }
    const response = await fetch("/api/market-memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId, operation: "get" }),
      cache: "no-store",
    });
    const payload = (await response.json()) as { result?: MarketMemoryState; error?: string };
    if (!response.ok || !payload.result) throw new Error(payload.error || "Market Memory state could not be loaded.");
    setMarketMemory(payload.result);
  }, []);

  const load = useCallback(async () => {
    setError("");
    const response = await fetch("/api/workspace", { cache: "no-store" });
    const payload = (await response.json()) as WorkspaceSnapshot & {
      error?: string;
    };
    if (!response.ok) throw new Error(payload.error || "Workspace failed.");
    setSnapshot(payload);
    const requestedBusinessId = new URLSearchParams(
      window.location.search,
    ).get("businessId");
    setSelectedId((current) =>
      requestedBusinessId &&
      payload.businesses.some((item) => item.id === requestedBusinessId)
        ? requestedBusinessId
        : current || payload.businesses[0]?.id || "",
    );
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      load().catch((cause) =>
        setError(cause instanceof Error ? cause.message : "Workspace failed."),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get("view");
      const profileResult = params.get("gbp");
      if (requested === "agency" || requested === "today") setView("agency");
      else if (requested === "controls" || requested === "more") setView("controls");
      else if (requested === "autopilot" || requested === "work") setView("autopilot");
      else if (requested === "scan" || requested === "evidence" || requested === "research") setView("scan");
      else if (
        requested === "dossier" ||
        requested === "clients" ||
        requested === "strategy" ||
        requested === "website" ||
        requested === "growth"
      )
        setView("dossier");
      else setView("agency");
      if (profileResult === "select") {
        setToast(
          "Google authorization is encrypted and stored. Load the authorized locations and choose the exact business profile.",
        );
      } else if (profileResult === "cancelled") {
        setError("Google authorization was cancelled; no connection was changed.");
      } else if (profileResult === "error") {
        setError(
          "Google authorization could not be completed. Check the OAuth client, API access and exact redirect URI, then reconnect.",
        );
      }
      if (profileResult) {
        const clean = new URL(window.location.href);
        clean.searchParams.delete("gbp");
        window.history.replaceState({}, "", `${clean.pathname}${clean.search}`);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!selectedId) {
        setCanonicalEvidence(null);
        return;
      }
      loadCanonicalEvidence(selectedId).catch(() => setCanonicalEvidence(null));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedId, loadCanonicalEvidence]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!selectedId) {
        setOutcomeLearning(null);
        return;
      }
      loadOutcomeLearning(selectedId).catch(() => setOutcomeLearning(null));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedId, loadOutcomeLearning]);


  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!selectedId) {
        setMarketMemory(null);
        return;
      }
      loadMarketMemory(selectedId).catch(() => setMarketMemory(null));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedId, loadMarketMemory]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [view]);

  const business = snapshot?.businesses.find(
    (item) => item.id === selectedId,
  );
  const scoped = useMemo(
    () => (snapshot && selectedId ? scopeFor(snapshot, selectedId) : null),
    [snapshot, selectedId],
  );

  const act = async (action: ProductAction, taskId?: string) => {
    if (!selectedId) return;
    setBusy(action);
    setError("");
    try {
      const response = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, businessId: selectedId, taskId }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Action failed.");
      setSnapshot(payload);
      setToast(`${actionNames[action]} complete.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Action failed.");
    } finally {
      setBusy("");
    }
  };

  const managedReleaseAction = async (input: ManagedReleaseActionInput) => {
    if (!selectedId) return;
    setBusy(`managed-release:${input.action}`);
    setError("");
    try {
      const response = await fetch("/api/site/releases", {
        method: input.action === "prepare" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          websiteRevisionId: input.websiteRevisionId,
          releaseId: input.releaseId,
          action: input.action === "prepare" ? undefined : input.action,
          note: input.note,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Managed release action failed.");
      }
      setSnapshot(payload);
      setToast(
        input.action === "prepare"
          ? "Immutable release prepared; the public route was not changed."
          : input.action === "approve"
            ? "Exact release approved; activation is still a separate gate."
            : input.action === "activate"
              ? "Approved release is now active at the stable public route."
              : "Release rejected and kept out of public delivery.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Managed release action failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const runIntake = async (input: ScanIntake) => {
    setBusy("scan-intake"); setError("");
    try {
      const requestId = "intake_" + crypto.randomUUID();
      const response = await fetch("/api/research-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: "create", id: requestId, ...input, business: input.name }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Request could not be saved.");
      window.open("/research?requestId=" + requestId, "_blank", "noopener,noreferrer");
      setToast("Request saved. Capture, select and explicitly confirm the business before research.");
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Request could not be saved."); return false; }
    finally { setBusy(""); }
  };

  const addBusiness = async (input: Record<string, string>) => {
    setBusy("add-business");
    try {
      const response = await fetch("/api/businesses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const payload = (await response.json()) as {
        businessId?: string;
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.businessId) {
        throw new Error(payload.error || "Business failed.");
      }
      setSnapshot(payload.snapshot);
      setSelectedId(payload.businessId);
      setView("dossier");
      setAddOpen(false);
      setToast("Business dossier created.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Business failed.");
    } finally {
      setBusy("");
    }
  };

  const checkout = async (plan: "starter" | "pro" | "agency") => {
    const destination = window.open("about:blank", "_blank"); if (destination) destination.opener = null;
    setBusy(`checkout:${plan}`);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const payload = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !payload.url) {
        throw new Error(payload.error || "Checkout failed.");
      }
      setPreparedDestination(payload.url);
      if (destination) destination.location.href = payload.url;
      else setError("The destination tab was blocked. Use the prepared destination link; the workspace is preserved.");
      setBusy("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkout failed.");
      setBusy("");
    }
  };

  const manageBilling = async () => {
    const destination = window.open("about:blank", "_blank"); if (destination) destination.opener = null;
    setBusy("billing-portal");
    setError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const payload = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !payload.url) {
        throw new Error(payload.error || "Billing portal failed.");
      }
      setPreparedDestination(payload.url);
      if (destination) destination.location.href = payload.url;
      else setError("The destination tab was blocked. Use the prepared destination link; the workspace is preserved.");
      setBusy("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Billing portal failed.",
      );
      setBusy("");
    }
  };

  const importLead = async (
    lead: ExtensionLead,
    market: { category: string; city: string; country: string },
  ) => {
    setBusy("extension-import");
    setError("");
    try {
      const response = await fetch("/api/extension/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lead, ...market }),
      });
      const payload = (await response.json()) as {
        businessId?: string;
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.businessId || !payload.snapshot) {
        throw new Error(payload.error || "Extension result import failed.");
      }
      setSnapshot(payload.snapshot);
      setSelectedId(payload.businessId);
      setView("dossier");
      setToast("Real extension evidence added to the unified dossier.");
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Extension result import failed.",
      );
      return false;
    } finally {
      setBusy("");
    }
  };

  const generateCampaign = async (
    horizonDays: CampaignHorizonDays = 90,
    startDay = 1,
  ) => {
    if (!selectedId) return;
    setBusy("campaign");
    setError("");
    try {
      const response = await fetch("/api/campaign/90-day", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          horizonDays,
          startDay,
        }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Campaign generation failed.");
      }
      setSnapshot(payload.snapshot);
      setView("autopilot");
      setToast("Growth system compiled into an executable command queue.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Campaign generation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const runCampaignTask = async (
    taskId: string,
    action: CampaignTaskAction,
    note?: string,
  ) => {
    if (!selectedId) return;
    setBusy(`campaign-task:${taskId}`);
    setError("");
    try {
      const response = await fetch("/api/campaign/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          taskId,
          action,
          note,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Campaign command failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "run"
          ? "Draft generated and sent to the approval inbox."
          : action === "approve"
            ? "Command approved and dependencies refreshed."
            : action === "complete"
              ? "Guided completion recorded without claiming provider verification."
              : "Campaign command updated.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Campaign command failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const generateCampaignImage = async (
    campaignId: string,
    articleKey: string,
  ) => {
    if (!selectedId) return;
    setBusy(`image:${articleKey}`);
    setError("");
    try {
      const response = await fetch("/api/campaign/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          campaignId,
          articleKey,
        }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Image generation failed.");
      }
      setSnapshot(payload.snapshot);
      setToast("Article image generated and saved as a draft asset.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Image generation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const generateContentRevision = async (contentItemId: string) => {
    if (!selectedId) return;
    setBusy(`content-production:${contentItemId}`);
    setError("");
    try {
      const response = await fetch("/api/content/revisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, contentItemId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Content production failed.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        "Versioned production draft created. Review its proof and quality gates before approval.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Content production failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const reviewContentRevision = async (
    contentRevisionId: string,
    action: "approve" | "reject",
  ) => {
    if (!selectedId) return;
    setBusy(`content-review:${contentRevisionId}`);
    setError("");
    try {
      const response = await fetch("/api/content/revisions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          contentRevisionId,
          action,
          note:
            action === "approve"
              ? "Owner reviewed this exact production draft, proof gate and release checklist."
              : "Returned for editorial revision.",
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Content review failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "approve"
          ? "Exact production revision approved for private-draft preparation."
          : "Production revision rejected and kept out of delivery.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Content review failed.");
    } finally {
      setBusy("");
    }
  };

  const saveBranding = async (input: Record<string, string>) => {
    setBusy("branding");
    setError("");
    try {
      const response = await fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Branding failed.");
      setSnapshot(payload);
      setToast("Client branding updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Branding failed.");
    } finally {
      setBusy("");
    }
  };

  const testConnection = async (providerId: string) => {
    setBusy(`connection:${providerId}`);
    setError("");
    try {
      const response = await fetch("/api/connections/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, businessId: selectedId || undefined }),
      });
      const payload = (await response.json()) as {
        result?: { status?: string; message?: string };
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Connection test failed.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        payload.result.status === "connected"
          ? "Provider connection verified."
          : payload.result.message || "Provider check recorded.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Connection test failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const saveAIConnection = async (input: Record<string, string>) => {
    setBusy("ai-connection:save");
    setError("");
    try {
      const response = await fetch("/api/connections/ai", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "The main AI connection could not be saved.");
      }
      setSnapshot(payload.snapshot);
      setToast("Main AI route saved encrypted. Test it before running AI work.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The main AI connection could not be saved.",
      );
    } finally {
      setBusy("");
    }
  };

  const testAIConnection = async () => {
    setBusy("ai-connection:test");
    setError("");
    try {
      const response = await fetch("/api/connections/ai", { method: "POST" });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "The main AI connection test failed.");
      }
      setSnapshot(payload.snapshot);
      setToast("Main AI connection verified and ready for Growth OS work.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The main AI connection test failed.",
      );
      await load().catch(() => undefined);
    } finally {
      setBusy("");
    }
  };

  const disconnectAIConnection = async () => {
    setBusy("ai-connection:disconnect");
    setError("");
    try {
      const response = await fetch("/api/connections/ai", { method: "DELETE" });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "The main AI connection could not be disconnected.");
      }
      setSnapshot(payload.snapshot);
      setToast("Main AI credential removed from this workspace.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The main AI connection could not be disconnected.",
      );
    } finally {
      setBusy("");
    }
  };

  const loadProfileLocations = async () => {
    if (!selectedId) return;
    setBusy("profile-locations-load");
    setError("");
    try {
      const response = await fetch(
        `/api/connections/google-business-profile/locations?businessId=${encodeURIComponent(
          selectedId,
        )}`,
        { cache: "no-store" },
      );
      const payload = (await response.json()) as {
        locations?: GoogleBusinessProfileLocationOption[];
        error?: string;
      };
      if (!response.ok || !payload.locations) {
        throw new Error(payload.error || "Profile locations could not be loaded.");
      }
      setProfileLocationState({
        businessId: selectedId,
        locations: payload.locations,
      });
      setToast(
        payload.locations.length
          ? `Loaded ${payload.locations.length} authorized Google location${payload.locations.length === 1 ? "" : "s"}. Choose the exact profile below.`
          : "Google returned no accessible profile locations; nothing was selected.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Profile locations could not be loaded.",
      );
    } finally {
      setBusy("");
    }
  };

  const selectProfileLocation = async (locationName: string) => {
    if (!selectedId || !locationName) return;
    setBusy("profile-location-select");
    setError("");
    try {
      const response = await fetch(
        "/api/connections/google-business-profile/locations",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: selectedId, locationName }),
        },
      );
      const payload = (await response.json()) as {
        selected?: GoogleBusinessProfileLocationOption;
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.selected) {
        throw new Error(payload.error || "Profile location could not be selected.");
      }
      setSnapshot(payload.snapshot);
      setProfileLocationState({ businessId: "", locations: [] });
      setToast(
        `Connected ${payload.selected.title}. Reviews and approved posts now use only this business-scoped location.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Profile location could not be selected.",
      );
    } finally {
      setBusy("");
    }
  };

  const disconnectProfile = async () => {
    if (!selectedId) return;
    if (
      !window.confirm(
        "Disconnect Google Business Profile for this business and remove its stored tokens? No Google profile content will be changed.",
      )
    ) {
      return;
    }
    setBusy("profile-disconnect");
    setError("");
    try {
      const response = await fetch(
        "/api/connections/google-business-profile/locations",
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: selectedId }),
        },
      );
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Profile connection could not be removed.");
      }
      setSnapshot(payload);
      setProfileLocationState({ businessId: "", locations: [] });
      setToast(
        "Stored tokens and the selected profile location were removed from this business.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Profile connection could not be removed.",
      );
    } finally {
      setBusy("");
    }
  };

  const syncMeasurements = async (providerId: string) => {
    if (!selectedId) return;
    setBusy(`measurement:${providerId}`);
    setError("");
    try {
      const response = await fetch("/api/measurements/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId, businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          canonicalEvidence?: {
            claimCount?: number;
            property?: string;
            periodStart?: string;
            periodEnd?: string;
            coverage?: {
              queryCount?: number;
              pageCount?: number;
              deviceCount?: number;
              countryCount?: number;
              queryPageCount?: number;
            };
          };
        };
        error?: string;
      };
      if (payload.snapshot) setSnapshot(payload.snapshot);
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Measurement sync failed.");
      }
      await loadCanonicalEvidence(selectedId);
      const canonical = payload.result.canonicalEvidence;
      const sourceLabel =
        providerId === "business-profile"
          ? "Google Business Profile Performance"
          : "Search Console";
      setToast(
        canonical
          ? `${sourceLabel} locked as Google first-party evidence: ${canonical.claimCount || 0} canonical claims for ${canonical.periodStart || "?"}–${canonical.periodEnd || "?"}.`
          : `Real ${sourceLabel} measurements imported.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Measurement sync failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const runEntityConsistencyEvidence = async () => {
    if (!selectedId) return;
    setBusy("entity-evidence");
    setError("");
    try {
      const response = await fetch("/api/entity-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: { counts?: { MATCH?: number; MISMATCH?: number; MISSING?: number; UNKNOWN?: number }; comparisons?: unknown[] };
          websiteRefresh?: { pagesObserved?: number; claimCount?: number };
          canonicalEvidence?: { claimCount?: number; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Entity consistency sync failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const counts = payload.result.bundle?.counts || {};
      setToast(`Entity consistency saved: ${counts.MATCH || 0} match · ${counts.MISMATCH || 0} mismatch · ${counts.MISSING || 0} missing · ${counts.UNKNOWN || 0} unknown. ${payload.result.canonicalEvidence?.claimCount || 0} canonical comparison claims.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Entity consistency sync failed.");
    } finally {
      setBusy("");
    }
  };

  const runPerformanceEvidence = async () => {
    if (!selectedId) return;
    setBusy("performance-evidence");
    setError("");
    try {
      const response = await fetch("/api/performance-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: {
            lab?: { mobileScore?: number } | null;
            field?: { url?: { status?: string }; origin?: { status?: string } };
          };
          canonicalEvidence?: { claimCount?: number; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Performance evidence sync failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      setToast(
        `Performance evidence saved: Lighthouse ${payload.result.bundle?.lab ? `mobile ${payload.result.bundle.lab.mobileScore ?? "measured"}` : "not measured"}; CrUX URL ${payload.result.bundle?.field?.url?.status || "unknown"}; origin ${payload.result.bundle?.field?.origin?.status || "unknown"}; ${payload.result.canonicalEvidence?.claimCount || 0} canonical claims.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Performance evidence sync failed.");
    } finally {
      setBusy("");
    }
  };

  const saveBusinessEconomics = async (profile: Record<string, unknown>) => {
    if (!selectedId) return;
    setBusy("economics");
    setError("");
    try {
      const response = await fetch("/api/economics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, profile }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: { constraints?: { sufficientlyEvidencedStages?: number; coveragePercent?: number; primaryBottleneck?: { label?: string } | null } };
          canonicalEvidence?: { ownerClaimCount?: number; calculatedClaimCount?: number; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Business economics update failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const constraints = payload.result.bundle?.constraints;
      setToast(`Owner economics saved: ${payload.result.canonicalEvidence?.ownerClaimCount || 0} owner-reported claims · ${payload.result.canonicalEvidence?.calculatedClaimCount || 0} calculated claims · constraint coverage ${constraints?.coveragePercent || 0}%${constraints?.primaryBottleneck?.label ? ` · bottleneck ${constraints.primaryBottleneck.label}` : " · no proven bottleneck yet"}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Business economics update failed.");
    } finally {
      setBusy("");
    }
  };

  const refreshBusinessConstraints = async () => {
    if (!selectedId) return;
    setBusy("constraints");
    setError("");
    try {
      const response = await fetch("/api/constraints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: { constraints?: { sufficientlyEvidencedStages?: number; coveragePercent?: number; primaryBottleneck?: { label?: string } | null } };
          canonicalEvidence?: { claimCount?: number; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Constraint refresh failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const constraints = payload.result.bundle?.constraints;
      setToast(`Constraints recalculated from existing evidence: ${constraints?.sufficientlyEvidencedStages || 0}/8 sufficient · ${constraints?.coveragePercent || 0}% coverage${constraints?.primaryBottleneck?.label ? ` · ${constraints.primaryBottleneck.label}` : " · no proven bottleneck"}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Constraint refresh failed.");
    } finally {
      setBusy("");
    }
  };

  const compileNextBestAction = async () => {
    if (!selectedId) return;
    setBusy("opportunities");
    setError("");
    try {
      const response = await fetch("/api/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: { opportunities?: Array<{ id?: string }>; nextBestAction?: { actionType?: string; confidence?: number } | null; boundary?: string };
          canonicalEvidence?: { claimCount?: number; opportunityCount?: number; nextBestActionId?: string | null; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Opportunity compilation failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const next = payload.result.bundle?.nextBestAction;
      setToast(next
        ? `Next Best Action compiled: ${next.actionType || "action"} · ${Number(next.confidence || 0).toFixed(1)}% evidence confidence · ${payload.result.canonicalEvidence?.opportunityCount || 0} deterministic opportunity/ies.`
        : `Opportunity compiler found ${payload.result.canonicalEvidence?.opportunityCount || 0} deterministic opportunity/ies, but none passed the evidence gate for Next Best Action.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Opportunity compilation failed.");
    } finally {
      setBusy("");
    }
  };

  const augmentStrategyWithAI = async () => {
    if (!selectedId) return;
    setBusy("ai-strategist");
    setError("");
    try {
      const response = await fetch("/api/strategy/augment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: { run?: { actionId?: string; provider?: string; model?: string; evidenceClaimIds?: string[]; augmentation?: { implementationSteps?: unknown[] } }; canonicalEvidence?: { claimCount?: number; twinSchemaVersion?: number } };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result?.run) {
        throw new Error(payload.error || "AI strategy augmentation failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      setToast(`AI Strategist augmented locked action ${payload.result.run.actionId || ""}: ${payload.result.run.augmentation?.implementationSteps?.length || 0} implementation step(s) · ${(payload.result.run.evidenceClaimIds || []).length} locked evidence claim(s) · no execution occurred.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "AI strategy augmentation failed.");
    } finally {
      setBusy("");
    }
  };

  const refreshConnectorCapabilities = async () => {
    if (!selectedId) return;
    setBusy("connectors");
    setError("");
    try {
      const response = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          bundle?: { connectorCount?: number; connectors?: unknown[]; actionMatches?: unknown[]; counts?: { directReadyMatches?: number; partialMatches?: number }; nextBestActionType?: string; boundary?: string };
          canonicalEvidence?: { claimCount?: number; connectorCount?: number; actionMatchCount?: number; nextBestActionId?: string | null; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result?.bundle) {
        throw new Error(payload.error || "Connector capability refresh failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const counts = payload.result.bundle.counts || {};
      setToast(`Connector capabilities refreshed: ${payload.result.canonicalEvidence?.connectorCount || payload.result.bundle.connectors?.length || 0} connector environment(s) · ${counts.directReadyMatches || 0} direct ready match(es) · ${counts.partialMatches || 0} partial match(es) · no canonical execution occurred.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Connector capability refresh failed.");
    } finally {
      setBusy("");
    }
  };

  const policyOperation = async (
    operation: "evaluate" | "save-policy" | "approve-action" | "revoke-approval",
    input: { policy?: Record<string, unknown>; note?: string } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`policy:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          policy?: { autonomyLevel?: number };
          decision?: { state?: string; connectorLabel?: string; approvalStatus?: string; futureAutomaticEligibility?: boolean; blockers?: string[] };
          canonicalEvidence?: { claimCount?: number; twinSchemaVersion?: number };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Policy/autonomy operation failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const decision = payload.result.decision;
      setToast(
        `Policy v9.30: ${String(decision?.state || "evaluated").replaceAll("-", " ")} · autonomy ${payload.result.policy?.autonomyLevel ?? "?"} · ${decision?.connectorLabel || "no direct connector"} · approval ${decision?.approvalStatus || "none"} · policy evaluation execution remains disabled; the durable executor consumes only an authorized locked snapshot.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Policy/autonomy operation failed.");
    } finally {
      setBusy("");
    }
  };

  const saveGrowthPolicySettings = async (policy: Record<string, unknown>) =>
    policyOperation("save-policy", { policy });

  const evaluatePolicyAuthorization = async () => policyOperation("evaluate");

  const approveCurrentActionPolicy = async (note = "") =>
    policyOperation("approve-action", { note });

  const revokeCurrentActionPolicy = async (note = "") =>
    policyOperation("revoke-approval", { note });

  const workflowOperation = async (
    operation: "enqueue-current" | "execute-once" | "resume" | "complete-human" | "cancel" | "request-rollback",
    input: { workflowId?: string; note?: string; reconciled?: boolean } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`workflow:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as { snapshot?: WorkspaceSnapshot; result?: { workflow?: { state?: string; id?: string } | null; dispatch?: { id?: string; status?: string; mode?: string; nativeInstanceId?: string }; health?: { nativeReady?: boolean; mode?: string }; duplicate?: boolean; note?: string; rollbackAction?: { id?: string; actionType?: string; sourceReleaseId?: string; targetReleaseId?: string } | null; compilerError?: string; state?: string; id?: string } | null; error?: string };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || "Durable workflow operation failed.");
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      const workflow = payload.result && "workflow" in payload.result ? payload.result.workflow : payload.result;
      const rollbackAction = payload.result && "rollbackAction" in payload.result ? payload.result.rollbackAction : null;
      setToast(operation === "request-rollback"
        ? rollbackAction
          ? `Governed rollback v9.35: intent recorded; separate action ${rollbackAction.id || "compiled"} now needs connector refresh, deterministic authorization and its own approval. No rollback executed yet.`
          : `Rollback intent recorded, but the separate protected action needs attention${payload.result && "compilerError" in payload.result && payload.result.compilerError ? `: ${payload.result.compilerError}` : "."}`
        : operation === "execute-once" && payload.result?.dispatch
          ? `Orchestration v9.36: ${String(payload.result.dispatch.mode || payload.result.health?.mode || "D1 fallback").replaceAll("-", " ")} · ${String(payload.result.dispatch.status || "dispatched").replaceAll("-", " ")} · ${payload.result.duplicate ? "idempotent replay" : "new immutable dispatch"} · verification remains separate.`
          : `Workflow v9.31 ${operation.replaceAll("-", " ")}: ${workflow?.state || "recorded"} · ${workflow?.id || "current action"} · verification remains separate.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Durable workflow operation failed.");
    } finally {
      setBusy("");
    }
  };

  const verificationOperation = async (
    operation: "verify-workflow" | "measure-receipt",
    input: { workflowId?: string; receiptId?: string } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`verification:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/verifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as { snapshot?: WorkspaceSnapshot; result?: { receipt?: { status?: string; id?: string; verifierType?: string }; twinSchemaVersion?: number } | null; error?: string };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || "Formal verification operation failed.");
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      setToast(operation === "measure-receipt"
        ? `Execution receipt v9.34: outcome window ${String((payload.result as { measurement?: { status?: string } } | null)?.measurement?.status || "recorded").toUpperCase()} · observed-after evidence only.`
        : `Verification v9.34: ${String(payload.result?.receipt?.status || "recorded").toUpperCase()} · ${payload.result?.receipt?.verifierType || "independent verifier"} · execution response was not accepted as proof.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Formal verification operation failed.");
    } finally {
      setBusy("");
    }
  };

  const experimentOperation = async (
    operation: "create-from-receipt" | "evaluate",
    input: {
      experimentId?: string;
      receiptId?: string;
      hypothesis?: string;
      sampleMetric?: string;
      aggregation?: "count" | "rate";
      goalDirection?: "increase" | "decrease";
      decisionRule?: Record<string, number | null>;
    } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`experiment:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          experiment?: { id?: string; experimentId?: string; status?: string; outcome?: string; duplicate?: boolean };
          evaluation?: { status?: string; outcome?: string; reasons?: string[]; attribution?: string };
          duplicate?: boolean;
          twinSchemaVersion?: number;
        } | null;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || "Experiment/outcome operation failed.");
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      await loadOutcomeLearning(selectedId);
      const experiment = payload.result?.experiment;
      const evaluation = payload.result?.evaluation;
      setToast(operation === "create-from-receipt"
        ? `Experiment v9.37 ${payload.result?.duplicate ? "recovered idempotently" : "locked"}: ${experiment?.experimentId || experiment?.id || "current verified action"} · immutable baseline stored · no outcome or causal claim yet.`
        : `Experiment v9.37: ${String(evaluation?.status || experiment?.status || "recorded").toUpperCase()} · ${String(evaluation?.outcome || experiment?.outcome || "not-evaluated").toUpperCase()} · deterministic observational rule only.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Experiment/outcome operation failed.");
    } finally {
      setBusy("");
    }
  };

  const outcomeLearningOperation = async (
    operation: "save-policy" | "record-experiment" | "rebuild-statistics" | "compile-playbook",
    input: {
      experimentId?: string;
      actionId?: string;
      contributeAnonymizedOutcomes?: boolean;
    } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`outcome-learning:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/outcome-learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        state?: OutcomeLearningState;
        result?: {
          record?: { recordId?: string; outcome?: string };
          recommendation?: { recommendationId?: string; actionType?: string; score?: number } | null;
          policy?: { contributeAnonymizedOutcomes?: boolean };
          eligiblePatternCount?: number;
          reason?: string;
          duplicate?: boolean;
        } | null;
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.state) throw new Error(payload.error || "Outcome Learning operation failed.");
      setSnapshot(payload.snapshot);
      setOutcomeLearning(payload.state);
      await loadCanonicalEvidence(selectedId);
      await loadMarketMemory(selectedId);
      setToast(operation === "save-policy"
        ? `Outcome Learning v9.38: anonymized contribution ${payload.result?.policy?.contributeAnonymizedOutcomes ? "enabled explicitly" : "disabled"}; aggregate projection rebuilt and private records preserved.`
        : operation === "record-experiment"
          ? `Outcome Learning v9.38 ${payload.result?.duplicate ? "recovered idempotently" : "recorded"}: ${String(payload.result?.record?.outcome || "outcome").toUpperCase()} · private immutable record · no causal claim.`
          : operation === "rebuild-statistics"
            ? `Outcome Learning v9.38: aggregate rebuilt; ${payload.result?.eligiblePatternCount || 0} pattern(s) passed every privacy and directional threshold.`
            : payload.result?.recommendation
              ? `Playbook v9.38: advisory ${payload.result.recommendation.actionType || "action"} matched at ${Number(payload.result.recommendation.score || 0).toFixed(1)}/100; authorization unchanged.`
              : `Playbook v9.38: ${payload.result?.reason || "no exact anonymity-eligible pattern matched; nothing was fabricated."}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Outcome Learning operation failed.");
    } finally {
      setBusy("");
    }
  };

  const marketMemoryOperation = async (operation: "get" | "refresh") => {
    if (!selectedId) return;
    setBusy(`market-memory:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/market-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation }),
      });
      const payload = (await response.json()) as { snapshot?: WorkspaceSnapshot; result?: MarketMemoryState & { evidenceClaimCount?: number; twinSchemaVersion?: number }; error?: string };
      if (!response.ok || !payload.result) throw new Error(payload.error || "Market Memory operation failed.");
      if (payload.snapshot) setSnapshot(payload.snapshot);
      setMarketMemory(payload.result);
      await loadCanonicalEvidence(selectedId);
      setToast(operation === "refresh"
        ? `Market Memory v9.61 refreshed: ${payload.result.memory?.localHistory?.runCount || 0} private monitoring run(s), ${payload.result.memory?.privateLearning?.recordCount || 0} private learning record(s), ${payload.result.memory?.categoryMemory?.eligiblePatternCount || 0} anonymity-qualified category pattern(s).`
        : "Market Memory loaded from canonical private history and eligible aggregate patterns.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Market Memory operation failed.");
    } finally {
      setBusy("");
    }
  };

  const monitoringOperation = async (
    operation: "run-now" | "save-profile",
    input: { profile?: Record<string, unknown> } = {},
  ) => {
    if (!selectedId) return;
    setBusy(`monitoring:${operation}`);
    setError("");
    try {
      const response = await fetch("/api/monitoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, operation, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: {
          run?: { id?: string; changeCount?: number; regressionCount?: number; recoveryCount?: number; criticalCount?: number; highCount?: number; pointCount?: number };
          changes?: unknown[];
          canonicalEvidence?: { twinSchemaVersion?: number };
          autopilot?: { run?: { status?: string; executionDisposition?: string; policyDecision?: string } } | { error?: string };
          cadenceHours?: number;
          sources?: string[];
        } | null;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) throw new Error(payload.error || "Monitoring operation failed.");
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      await loadMarketMemory(selectedId);
      if (operation === "run-now") {
        setToast(`Monitoring v9.57 completed: ${payload.result?.run?.pointCount || 0} evidence point(s) · ${payload.result?.run?.regressionCount || 0} regression(s) · ${payload.result?.run?.recoveryCount || 0} recovery event(s) · autopilot ${"run" in (payload.result?.autopilot || {}) ? String((payload.result?.autopilot as { run?: { status?: string } }).run?.status || "observed") : "not available"}.`);
      } else {
        setToast(`Monitoring profile saved: every ${payload.result?.cadenceHours || 24} hour(s) · Continuous Autopilot is explicit opt-in · paid external provider monitoring remains disabled.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Monitoring operation failed.");
    } finally {
      setBusy("");
    }
  };

  const runSurgicalWebsiteEvidence = async () => {
    if (!selectedId) return;
    setBusy("website-evidence");
    setError("");
    try {
      const response = await fetch("/api/website-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        result?: { claimCount?: number; audit?: { evidence?: { preflight?: { checkedPageCount?: number } } } };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.result) {
        throw new Error(payload.error || "Website evidence observation failed.");
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      setToast(
        `Surgical website evidence saved: ${payload.result.audit?.evidence?.preflight?.checkedPageCount || 0} page(s), ${payload.result.claimCount || 0} canonical claims. No SEO estimate was generated.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Website evidence observation failed.");
    } finally {
      setBusy("");
    }
  };

  const runProviderBlueprint = async (
    profile: "credit-saver" | "complete",
    budgetLimitUsd: number,
  ) => {
    if (!selectedId) return;
    setBusy("provider-blueprint");
    setError("");
    try {
      const response = await fetch("/api/provider-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          profile,
          budgetLimitUsd,
        }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        bundle?: {
          measuredDatasetIds?: string[];
          datasetOrder?: string[];
          totalCostUsd?: number;
          budgetLimitUsd?: number;
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.bundle) {
        throw new Error(
          payload.error || "The provider evidence blueprint could not complete.",
        );
      }
      setSnapshot(payload.snapshot);
      await loadCanonicalEvidence(selectedId);
      setToast(
        `${payload.bundle.measuredDatasetIds?.length || 0}/${payload.bundle.datasetOrder?.length || 0} external datasets locked and normalized into canonical external-dataset evidence. Provider-reported cost $${Number(payload.bundle.totalCostUsd || 0).toFixed(4)} against the $${Number(payload.bundle.budgetLimitUsd || budgetLimitUsd).toFixed(2)} pre-request guard.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The provider evidence blueprint could not complete.",
      );
    } finally {
      setBusy("");
    }
  };

  const shareDossier = () => {
    if (!selectedId) return;
    setShareInfo({ businessId: selectedId });
  };

  const prepareDelivery = async (contentItemId: string) => {
    if (!selectedId) return;
    setBusy(`delivery-prepare:${contentItemId}`);
    setError("");
    try {
      const response = await fetch("/api/delivery/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, contentItemId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Delivery preparation failed.");
      }
      setSnapshot(payload.snapshot);
      setToast("Private WordPress draft added to the approval inbox.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Delivery preparation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const deliveryAction = async (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish-draft",
  ) => {
    if (!selectedId) return;
    setBusy(`delivery:${deliveryJobId}`);
    setError("");
    try {
      const response = await fetch("/api/delivery/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          deliveryJobId,
          action,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Delivery action failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "publish-draft"
          ? "Private WordPress draft delivered and recorded."
          : action === "approve"
            ? "Delivery request approved."
            : "Delivery request rejected.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Delivery action failed.",
      );
      await load().catch(() => undefined);
    } finally {
      setBusy("");
    }
  };

  const prepareProfilePost = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy(`profile-post-prepare:${input.contentItemId || "draft"}`);
    setError("");
    try {
      const response = await fetch("/api/local-profile/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Profile-post preparation failed.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        "Exact Google Business Profile payload added to the approval inbox; nothing was published.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Profile-post preparation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const profilePostAction = async (
    deliveryJobId: string,
    action: "approve" | "reject" | "publish",
  ) => {
    if (!selectedId) return;
    setBusy(`profile-post:${deliveryJobId}`);
    setError("");
    try {
      const response = await fetch("/api/local-profile/posts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          deliveryJobId,
          action,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Profile-post action failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "publish"
          ? "The separately approved payload was sent to Google Business Profile."
          : action === "approve"
            ? "Exact Google Business Profile payload approved; it is still unpublished."
            : "Google Business Profile payload rejected.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Profile-post action failed.",
      );
      await load().catch(() => undefined);
    } finally {
      setBusy("");
    }
  };

  const syncProfileReviews = async () => {
    if (!selectedId) return;
    setBusy("profile-reviews-sync");
    setError("");
    try {
      const response = await fetch("/api/local-profile/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "sync",
          businessId: selectedId,
        }),
      });
      const payload = (await response.json()) as {
        imported?: number;
        totalReviewCount?: number;
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Business Profile review sync failed.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        `Imported ${payload.imported || 0} real Google review${payload.imported === 1 ? "" : "s"}; no reply was generated or sent.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Business Profile review sync failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const prepareProfileReviewReply = async (
    input: Record<string, string>,
  ) => {
    if (!selectedId || !input.profileReviewId) return;
    setBusy(`profile-review-prepare:${input.profileReviewId}`);
    setError("");
    try {
      const response = await fetch("/api/local-profile/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "prepare",
          businessId: selectedId,
          profileReviewId: input.profileReviewId,
          comment: input.comment,
        }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Review reply preparation failed.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        "Exact review reply added to the approval inbox; Google was not called.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Review reply preparation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const profileReviewReplyAction = async (
    profileReviewId: string,
    action: "approve" | "reject" | "publish",
  ) => {
    if (!selectedId) return;
    setBusy(`profile-review:${profileReviewId}`);
    setError("");
    try {
      const response = await fetch("/api/local-profile/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          profileReviewId,
          action,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Review reply action failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "publish"
          ? "The separately approved reply was sent to Google Business Profile."
          : action === "approve"
            ? "Exact review reply approved; it is still unpublished."
            : "Review reply rejected.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Review reply action failed.",
      );
      await load().catch(() => undefined);
    } finally {
      setBusy("");
    }
  };

  const createOutreach = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy("outreach-create");
    setError("");
    try {
      const response = await fetch("/api/outreach/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Outreach draft failed.");
      }
      setSnapshot(payload.snapshot);
      setToast("Unsent outreach message added to the approval inbox.");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Outreach draft failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const outreachAction = async (
    outreachDraftId: string,
    action: "approve" | "reject" | "mark-sent-manual",
  ) => {
    if (!selectedId) return;
    setBusy(`outreach:${outreachDraftId}`);
    setError("");
    try {
      const response = await fetch("/api/outreach/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          outreachDraftId,
          action,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Outreach action failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "mark-sent-manual"
          ? "Manual send recorded; placement remains unclaimed."
          : action === "approve"
            ? "Outreach message approved."
            : "Outreach message rejected.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Outreach action failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const createAuthorityTarget = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy("authority-target-create");
    setError("");
    try {
      const response = await fetch("/api/authority/targets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Authority candidate creation failed.");
      }
      setSnapshot(payload.snapshot);
      setToast("Real publisher recorded as an unqualified candidate.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Authority candidate creation failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const reviewAuthorityTarget = async (
    authorityTargetId: string,
    action: "qualify" | "reject",
    qualification: Record<string, boolean>,
    note: string,
  ) => {
    if (!selectedId) return;
    setBusy(`authority-target:${authorityTargetId}`);
    setError("");
    try {
      const response = await fetch("/api/authority/targets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          authorityTargetId,
          action,
          qualification,
          note,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Authority review failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "qualify"
          ? "Publisher qualified for human-approved outreach."
          : "Publisher rejected and blocked from outreach.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authority review failed.");
    } finally {
      setBusy("");
    }
  };

  const verifyAuthorityPlacement = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy("authority-placement-verify");
    setError("");
    try {
      const response = await fetch("/api/authority/placements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        placementId?: string;
        error?: string;
      };
      if (!response.ok || !payload.snapshot) {
        throw new Error(payload.error || "Live placement verification failed.");
      }
      setSnapshot(payload.snapshot);
      const placement = payload.snapshot.authorityPlacements.find(
        (item) => item.id === payload.placementId,
      );
      setToast(
        placement?.status === "verified"
          ? "Live authority evidence verified and recorded."
          : `Live check recorded: ${placement?.status || "evidence unavailable"}.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Live placement verification failed.",
      );
    } finally {
      setBusy("");
    }
  };

  const authorityFollowUpAction = async (
    followUpId: string,
    action: "mark-sent-manual" | "skip",
  ) => {
    if (!selectedId) return;
    setBusy(`authority-follow-up:${followUpId}`);
    setError("");
    try {
      const response = await fetch("/api/authority/follow-ups", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessId: selectedId,
          followUpId,
          action,
        }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Follow-up action failed.");
      }
      setSnapshot(payload);
      setToast(
        action === "mark-sent-manual"
          ? "Manual follow-up send recorded."
          : "Follow-up skipped and closed.",
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Follow-up action failed.");
    } finally {
      setBusy("");
    }
  };

  const confirmRegistry = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy("registry-evidence");
    setError("");
    try {
      const response = await fetch("/api/registry/evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Registry evidence could not be saved.");
      }
      setSnapshot(payload);
      setToast("Source-linked Lithuanian company evidence saved. No outreach was sent.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Registry evidence could not be saved.",
      );
    } finally {
      setBusy("");
    }
  };

  const generateSearchEvidence = async () => {
    if (!selectedId) return;
    setBusy("search-evidence");
    setError("");
    try {
      const response = await fetch("/api/search-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        workspace?: {
          generator?: string;
          providerLabel?: string;
          groundingProvider?: string;
          citations?: unknown[];
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.workspace) {
        throw new Error(payload.error || "Search evidence could not be generated.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        payload.workspace.generator !== "local-rules"
          ? `${payload.workspace.providerLabel || "AI"} analysis saved from ${payload.workspace.groundingProvider || "attributed evidence"} with ${payload.workspace.citations?.length || 0} sources. Exact ranks remain separate.`
          : "Prepared exact Google and Maps searches for manual verification.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Search evidence could not be generated.",
      );
    } finally {
      setBusy("");
    }
  };

  const importGeminiResearch = async (input: {
    reportText: string;
    sourceUrls: string;
  }) => {
    if (!selectedId) return;
    setBusy("gemini-app-import");
    setError("");
    try {
      const response = await fetch("/api/search-evidence", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as {
        snapshot?: WorkspaceSnapshot;
        workspace?: {
          citations?: unknown[];
          aiAnswerObservation?: { targetMentioned?: boolean };
        };
        error?: string;
      };
      if (!response.ok || !payload.snapshot || !payload.workspace) {
        throw new Error(payload.error || "Gemini App research could not be imported.");
      }
      setSnapshot(payload.snapshot);
      setToast(
        `Reviewed Gemini App report saved with ${payload.workspace.citations?.length || 0} source links. Target mention in this run: ${payload.workspace.aiAnswerObservation?.targetMentioned ? "observed by exact name" : "not text-matched / alias review needed"}.`,
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Gemini App research could not be imported.",
      );
    } finally {
      setBusy("");
    }
  };

  const recordSearchObservation = async (input: Record<string, string>) => {
    if (!selectedId) return;
    setBusy("search-observation");
    setError("");
    try {
      const response = await fetch("/api/search-evidence", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessId: selectedId, ...input }),
      });
      const payload = (await response.json()) as WorkspaceSnapshot & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "Search observation could not be saved.");
      }
      setSnapshot(payload);
      setToast(
        "Exact operator-observed competitor result saved with its repeatable Google query.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Search observation could not be saved.",
      );
    } finally {
      setBusy("");
    }
  };

  if (!snapshot && !error) {
    return (
      <main className="loading-screen">
        <div className="brand-mark">GO</div>
        <p>Preparing your growth command center…</p>
        <span />
      </main>
    );
  }

  if (!snapshot) {
    return (
      <main className="error-screen">
        <div className="brand-mark">GO</div>
        <h1>Growth OS could not start.</h1>
        <p>{error || "No business is available."}</p>
        <button className="button primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </main>
    );
  }

  if (!business || !scoped) {
    return (
      <>
        <EmptyWorkspaceShell
          snapshot={snapshot}
          view={view}
          selectView={setView}
          runIntake={runIntake}
          importLead={importLead}
          openAdd={() => setAddOpen(true)}
          busy={busy}
          error={error}
        />
        {addOpen && (
          <AddBusiness
            close={() => setAddOpen(false)}
            save={addBusiness}
            busy={busy === "add-business"}
          />
        )}
        {toast && <div className="toast">✓ {toast}</div>}
      </>
    );
  }

  const nav = workspaceNavItems;

  return (
    <div className="app-shell growth-os-expert-mode-v1">
      <aside className="sidebar">
        <div className="logo">
          <span>GO</span>
          <div>
            <strong>Growth OS</strong>
            <small>Local growth system</small>
          </div>
        </div>
        <nav>
          {nav.map(([key, label, icon]) => (
            <button
              key={key}
              className={view === key ? "active" : ""}
              onClick={() => setView(key)}
            >
              <i>{icon}</i>
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>Workspace</p>
          <strong>{snapshot.workspace.name}</strong>
          <small>
            {snapshot.entitlement.plan} ·{" "}
            {snapshot.entitlement.personalMode
              ? "unlimited local use"
              : `${snapshot.entitlement.used.scans}/${snapshot.entitlement.limits.scans ?? "∞"} monthly scans`}
          </small>
          <a href="/app">Open business workspace →</a>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="business-switcher">
            <span>{business.name.slice(0, 2).toUpperCase()}</span>
            <label>
              <small>Active dossier</small>
              <select
                value={selectedId}
                onChange={(event) => setSelectedId(event.target.value)}
              >
                {snapshot.businesses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="top-actions">
            <span className="location">
              {business.city}, {business.country}
            </span>
            <button className="button secondary small" onClick={() => setAddOpen(true)}>
              + Add business
            </button>
            <div className="avatar" title={snapshot.access.memberEmail}>
              {snapshot.access.memberEmail.slice(0, 2).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="content">
          {preparedDestination && <a href={preparedDestination} target="_blank" rel="noopener noreferrer">Open prepared destination</a>}
          <a href="/research" target="_blank" rel="noopener noreferrer">Shared research workspace</a>
          {error && (
            <div className="error-banner">
              <span>!</span>
              <p>{error}</p>
              <button onClick={() => setError("")}>×</button>
            </div>
          )}
          <OnboardingGuide
            summary={snapshot.onboarding}
            selectView={setView}
          />
          {view === "agency" && (
            <AgencyGodMode
              canOperate={snapshot.access.canOperate}
              canApprove={snapshot.access.canApprove}
              openBusiness={(businessId) => {
                setSelectedId(businessId);
                setView("dossier");
                const url = new URL(window.location.href);
                url.searchParams.set("businessId", businessId);
                url.searchParams.set("view", "dossier");
                window.history.replaceState({}, "", `${url.pathname}${url.search}`);
              }}
            />
          )}
          {view === "scan" && (
            <CommandView
              business={business}
              data={scoped}
              act={act}
              runIntake={runIntake}
              importLead={importLead}
              share={shareDossier}
              busy={busy}
            />
          )}
          {view === "autopilot" && (
            <AutopilotView
              business={business}
              data={scoped}
              generate={generateCampaign}
              taskAction={runCampaignTask}
              busy={busy}
            />
          )}
          {view === "dossier" && (
            <DossierView
              business={business}
              data={scoped}
              act={act}
              managedReleaseAction={managedReleaseAction}
              generateCampaign={generateCampaign}
              generateCampaignImage={generateCampaignImage}
              generateContentRevision={generateContentRevision}
              reviewContentRevision={reviewContentRevision}
              prepareDelivery={prepareDelivery}
              deliveryAction={deliveryAction}
              prepareProfilePost={prepareProfilePost}
              profilePostAction={profilePostAction}
              syncProfileReviews={syncProfileReviews}
              prepareProfileReviewReply={prepareProfileReviewReply}
              profileReviewReplyAction={profileReviewReplyAction}
              createOutreach={createOutreach}
              outreachAction={outreachAction}
              createAuthorityTarget={createAuthorityTarget}
              reviewAuthorityTarget={reviewAuthorityTarget}
              verifyAuthorityPlacement={verifyAuthorityPlacement}
              authorityFollowUpAction={authorityFollowUpAction}
              confirmRegistry={confirmRegistry}
              runSurgicalWebsiteEvidence={runSurgicalWebsiteEvidence}
              runEntityConsistencyEvidence={runEntityConsistencyEvidence}
              runPerformanceEvidence={runPerformanceEvidence}
              saveBusinessEconomics={saveBusinessEconomics}
              refreshBusinessConstraints={refreshBusinessConstraints}
              compileNextBestAction={compileNextBestAction}
              augmentStrategyWithAI={augmentStrategyWithAI}
              refreshConnectorCapabilities={refreshConnectorCapabilities}
              saveGrowthPolicySettings={saveGrowthPolicySettings}
              evaluatePolicyAuthorization={evaluatePolicyAuthorization}
              approveCurrentActionPolicy={approveCurrentActionPolicy}
              revokeCurrentActionPolicy={revokeCurrentActionPolicy}
              workflowOperation={workflowOperation}
              verificationOperation={verificationOperation}
              experimentOperation={experimentOperation}
              outcomeLearningOperation={outcomeLearningOperation}
              outcomeLearning={outcomeLearning}
              marketMemoryOperation={marketMemoryOperation}
              marketMemory={marketMemory}
              monitoringOperation={monitoringOperation}
              canonicalEvidence={canonicalEvidence}
              runProviderBlueprint={runProviderBlueprint}
              generateSearchEvidence={generateSearchEvidence}
              recordSearchObservation={recordSearchObservation}
              importGeminiResearch={importGeminiResearch}
              share={shareDossier}
              busy={busy}
            />
          )}
          {view === "controls" && (
            <ControlsView
              data={scoped}
              checkout={checkout}
              manageBilling={manageBilling}
              saveBranding={saveBranding}
              saveAIConnection={saveAIConnection}
              testAIConnection={testAIConnection}
              disconnectAIConnection={disconnectAIConnection}
              testConnection={testConnection}
              syncMeasurements={syncMeasurements}
              profileLocations={
                profileLocationState.businessId === selectedId
                  ? profileLocationState.locations
                  : []
              }
              loadProfileLocations={loadProfileLocations}
              selectProfileLocation={selectProfileLocation}
              disconnectProfile={disconnectProfile}
              busy={busy}
            />
          )}
        </main>
      </div>

      <nav className="mobile-nav">
        {nav.map(([key, label, icon]) => (
          <button
            key={key}
            className={view === key ? "active" : ""}
            onClick={() => setView(key)}
          >
            <i>{icon}</i>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {addOpen && (
        <AddBusiness
          close={() => setAddOpen(false)}
          save={addBusiness}
          busy={busy === "add-business"}
        />
      )}
      {shareInfo && (
        <ShareDossier
          businessId={shareInfo.businessId}
          close={() => setShareInfo(null)}
          notify={setToast}
        />
      )}
      {toast && <div className="toast">✓ {toast}</div>}
    </div>
  );
}
