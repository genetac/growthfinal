import type {
  AssistedBlueprintAssetPack,
  BlueprintManualCompletionEntry,
  BlueprintManualCompletionStatus,
  GrowthBlueprintAction,
  GrowthControlStageStatus,
  GuidedGrowthSetupPlan,
  InternalAIJobRecipeId,
  MobileOperatorAIJobCard,
  PreparedBlueprintAsset,
  PreparedBlueprintAssetPack,
  UnifiedGrowthBlueprint,
  UnifiedGrowthControlCenter,
} from "./types";

export const UNIFIED_GROWTH_CONTROL_VERSION = "10E-v1" as const;
export const UNIFIED_GROWTH_CONTROL_BOUNDARY =
  "Phase 10E is a manual implementation control layer over the existing Blueprint and canonical evidence. Preparing or marking an action applied never equals independent verification, Program completion, external mutation authority or a business outcome. Source-bound public observations may close the manual guidance loop, while canonical Program completion still requires the existing Verification engine.";

export const BLUEPRINT_ACTIVITY = {
  prepared: "blueprint.action.prepared.v10e",
  applied: "blueprint.action.applied.v10e",
  reopened: "blueprint.action.reopened.v10e",
  stillMissing: "blueprint.action.still-missing.v10e",
  rescanRequested: "blueprint.action.rescan-requested.v10e",
  observedComplete: "blueprint.action.observed-complete.v10e",
} as const;

export const CANONICAL_ACTION_ACTIVITY = {
  prepared: "growth-action.manual.prepared.v11",
  applied: "growth-action.manual.applied.v11",
  reopened: "growth-action.manual.reopened.v11",
  stillMissing: "growth-action.manual.still-missing.v11",
  rescanRequested: "growth-action.manual.rescan-requested.v11",
  observedComplete: "growth-action.manual.observed-complete.v11",
} as const;

export type BlueprintControlActivity = {
  id: string;
  businessId?: string | null;
  action: string;
  detail: string;
  actor: string;
  createdAt: string;
};

export type BlueprintControlEvidence = {
  claimId: string;
  field: string;
  value: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
};

const clean = (value: unknown, limit = 3000) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
const uniq = <T,>(values: T[]) => [...new Set(values)];

function parseDetail(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function stateFromActivity(action: string): BlueprintManualCompletionStatus | null {
  if (action === BLUEPRINT_ACTIVITY.prepared || action === CANONICAL_ACTION_ACTIVITY.prepared) return "prepared";
  if ([BLUEPRINT_ACTIVITY.applied, BLUEPRINT_ACTIVITY.rescanRequested, CANONICAL_ACTION_ACTIVITY.applied, CANONICAL_ACTION_ACTIVITY.rescanRequested].includes(action as never)) return "applied-awaiting-observation";
  if (action === BLUEPRINT_ACTIVITY.reopened || action === CANONICAL_ACTION_ACTIVITY.reopened) return "not-started";
  if (action === BLUEPRINT_ACTIVITY.stillMissing || action === CANONICAL_ACTION_ACTIVITY.stillMissing) return "still-missing";
  if (action === BLUEPRINT_ACTIVITY.observedComplete || action === CANONICAL_ACTION_ACTIVITY.observedComplete) return "observed-complete";
  return null;
}

export function compileBlueprintManualLedger(input: {
  businessId: string;
  actions: GrowthBlueprintAction[];
  activity?: BlueprintControlActivity[];
  evidence?: BlueprintControlEvidence[];
}): BlueprintManualCompletionEntry[] {
  const activity = (input.activity || [])
    .filter((row) => !row.businessId || row.businessId === input.businessId)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const evidence = (input.evidence || []).filter((row) => row.field.startsWith("blueprint.action-result.") || row.field.startsWith("growth-action.result."));

  return input.actions.map((action) => {
    const evidenceKey = action.canonicalGrowthActionId ? `growth-action.result.${action.canonicalGrowthActionId}` : `blueprint.action-result.${action.id}`;
    const actionEvidence = evidence
      .filter((row) => row.field === evidenceKey || (!action.canonicalGrowthActionId && row.field === `blueprint.action-result.${action.id}`))
      .sort((a, b) => b.observedAt.localeCompare(a.observedAt))[0];
    const event = activity.find((row) => {
      if (![...Object.values(BLUEPRINT_ACTIVITY), ...Object.values(CANONICAL_ACTION_ACTIVITY)].includes(row.action as never)) return false;
      const detail = parseDetail(row.detail);
      return action.canonicalGrowthActionId
        ? clean(detail.canonicalGrowthActionId, 300) === action.canonicalGrowthActionId
        : clean(detail.actionId, 300) === action.id;
    });
    const detail = event ? parseDetail(event.detail) : {};
    let status: BlueprintManualCompletionStatus = event ? stateFromActivity(event.action) || "not-started" : "not-started";
    if (action.blockers.length && status === "not-started") status = "blocked";
    if (actionEvidence && (!event || actionEvidence.observedAt >= event.createdAt)) {
      status = "observed-complete";
    }
    return {
      actionId: action.id,
      canonicalGrowthActionId: action.canonicalGrowthActionId,
      actionAuthority: action.actionAuthority,
      title: action.title,
      status,
      lastEventAt: event?.createdAt || null,
      lastActor: event?.actor || "",
      note: clean(detail.note, 1200),
      sourceUrl: actionEvidence?.sourceUrl || clean(detail.sourceUrl, 1200),
      observedEvidenceId: actionEvidence?.claimId || "",
      observedAt: actionEvidence?.observedAt || null,
    };
  });
}

function generalAssets(action: GrowthBlueprintAction): PreparedBlueprintAsset[] {
  const implementation = [
    `# ${action.title}`,
    `Priority: ${action.priority}`,
    `Area: ${action.areaLabel}`,
    `Evidence confidence: ${action.evidenceConfidence}`,
    "",
    `Observed: ${action.observed}`,
    `Why: ${action.why}`,
    `Business outcome mechanism: ${action.businessOutcome}`,
    `Where: ${action.where.join(" · ") || "Confirm exact destination before implementation."}`,
    "",
    "## Manual implementation",
    ...action.manualSteps.map((step, index) => `${index + 1}. ${step.replace(/^\d+\.\s*/, "")}`),
    "",
    "## Sources / evidence references",
    ...(action.sourceUrls.length ? action.sourceUrls.map((url) => `- ${url}`) : ["- No public source URL is attached to this action yet."]),
    ...(action.evidenceRefs.length ? action.evidenceRefs.map((ref) => `- evidence:${ref}`) : ["- No canonical evidence reference is attached yet."]),
  ].join("\n");
  const verify = [
    `# Verification checklist — ${action.title}`,
    ...action.verification.map((item) => `- [ ] ${item}`),
    "",
    "Manual checkbox completion is not independent verification. Re-open the public result and capture source-bound evidence after applying the change.",
  ].join("\n");
  return [
    { key: "implementation-brief", label: "Implementation brief", format: "markdown", preparationMode: "deterministic", content: implementation, truthBoundary: UNIFIED_GROWTH_CONTROL_BOUNDARY },
    { key: "verification-sheet", label: "Re-scan / verification sheet", format: "checklist", preparationMode: "deterministic", content: verify, truthBoundary: UNIFIED_GROWTH_CONTROL_BOUNDARY },
  ];
}

function areaAssets(action: GrowthBlueprintAction): PreparedBlueprintAsset[] {
  const where = action.where.join(" · ") || "TBD";
  if (["website", "content", "search-intent", "conversion"].includes(action.area)) {
    return [{
      key: "page-content-blueprint",
      label: "Page / content blueprint scaffold",
      format: "worksheet",
      preparationMode: "deterministic",
      content: [
        `Asset: ${action.title}`,
        `Canonical destination: ${where}`,
        `Primary purpose: ${action.why}`,
        `Business outcome: ${action.businessOutcome}`,
        "Primary intent/query: [fill only from measured/observed search evidence]",
        "H1: [draft after intent is confirmed]",
        "Required sections:",
        "- Customer problem / intent answer",
        "- Approved business proof / differentiator",
        "- Relevant product/service/entity details",
        "- FAQ only where real customer questions are evidenced",
        "- Clear CTA tied to the primary business outcome",
        "Internal links: [source page → destination → supporting evidence/content]",
        "Title/meta: [draft; do not invent awards, prices, availability or rankings]",
        "Schema: [use only schema types supported by visible page facts]",
        "Image requirements: [real business/offer images, descriptive alt text where useful]",
      ].join("\n"),
      truthBoundary: "This scaffold contains placeholders, not approved business facts or measured keyword metrics.",
    }];
  }
  if (action.area === "technical") {
    return [{
      key: "technical-fix-spec",
      label: "Technical correction specification",
      format: "worksheet",
      preparationMode: "deterministic",
      content: [
        `Issue: ${action.title}`,
        `Affected surface: ${where}`,
        `Observed state: ${action.observed}`,
        "Expected corrected state: [write exact expected HTTP/HTML/config result]",
        "Change specification: [exact code/config/settings]",
        "Rollback: [record old value/config before applying]",
        "Post-change checks:",
        ...action.verification.map((item) => `- ${item}`),
      ].join("\n"),
      truthBoundary: "No technical change is executed by this specification.",
    }];
  }
  if (action.area === "local-geo") {
    return [{
      key: "local-geo-worksheet",
      label: "GBP / entity correction worksheet",
      format: "worksheet",
      preparationMode: "manual-input",
      content: [
        `Action: ${action.title}`,
        "Business name: [owner-approved]",
        "Primary category: [current observed value / approved correction]",
        "Secondary categories: [observed/approved only]",
        "Address: [owner-approved]",
        "Phone: [owner-approved]",
        "Hours: [owner-approved]",
        "Website: [canonical URL]",
        "Description / services: [evidence-bound draft]",
        "Photos missing / quality issues: [observed only]",
        "Website ↔ GBP inconsistencies: [list exact mismatches]",
      ].join("\n"),
      truthBoundary: "Owner-approved facts are required before changing GBP or entity fields.",
    }];
  }
  if (action.area === "authority") {
    return [{
      key: "authority-qualification",
      label: "Authority / backlink qualification sheet",
      format: "checklist",
      preparationMode: "deterministic",
      content: [
        `Opportunity: ${action.title}`,
        `Observed source(s): ${action.sourceUrls.join(" · ") || "TBD"}`,
        "- [ ] Real organization/publisher",
        "- [ ] Topically or locally relevant audience",
        "- [ ] Recently active/editorial evidence observed",
        "- [ ] Public contact path observed",
        "- [ ] No obvious link-farm / manipulative placement pattern",
        `Recommended destination: ${where}`,
        "Relationship/content angle: [derive from real audience + business relevance]",
        "Measured authority/traffic: unavailable unless a provider dataset is attached",
        "Outreach: prepare a value-led draft; send manually unless governed execution is explicitly approved",
      ].join("\n"),
      truthBoundary: "A candidate is not a backlink and a draft is not a placement. Placement must later be observed at a real source URL.",
    }];
  }
  if (action.area === "measurement") {
    return [{
      key: "measurement-spec",
      label: "Business-outcome measurement specification",
      format: "worksheet",
      preparationMode: "deterministic",
      content: [
        `Primary mechanism: ${action.businessOutcome}`,
        "Event name: [booking / lead / call / purchase / other actual business outcome]",
        "Trigger definition: [exact observable condition]",
        "Required properties: [only necessary non-sensitive fields]",
        "Source system: [GA4 / first-party CRM / booking system / call evidence]",
        "Baseline window: [real dates after connection]",
        "Observation window: [real dates]",
        "SEO metrics remain diagnostic; they do not substitute for a business outcome.",
      ].join("\n"),
      truthBoundary: "This specification does not create measurement data or causal attribution.",
    }];
  }
  return [];
}

export function compilePreparedBlueprintAssetPack(input: {
  business: { id: string; name: string };
  action: GrowthBlueprintAction;
  sourcePack?: AssistedBlueprintAssetPack | null;
  aiJobs?: MobileOperatorAIJobCard[];
}): PreparedBlueprintAssetPack {
  const recipeIds = input.sourcePack?.recommendedRecipeIds || [];
  const aiJobs = (input.aiJobs || []).filter((job) =>
    input.action.commitmentIds.includes(job.commitmentId) && recipeIds.includes(job.recipeId),
  );
  const missingInputs = uniq([
    ...input.action.blockers,
    ...((input.sourcePack?.assets || []).filter((asset) => asset.preparationMode === "manual-input").flatMap((asset) => asset.requiredEvidence)),
  ]).filter(Boolean);
  return {
    schemaVersion: 1,
    modeVersion: UNIFIED_GROWTH_CONTROL_VERSION,
    businessId: input.business.id,
    businessName: input.business.name,
    blueprintActionId: input.action.id,
    canonicalGrowthActionId: input.action.canonicalGrowthActionId,
    actionAuthority: input.action.actionAuthority,
    compilerRunId: input.action.compilerRunId,
    title: input.action.title,
    priority: input.action.priority,
    area: input.action.area,
    evidenceRefs: input.action.evidenceRefs,
    sourceUrls: input.action.sourceUrls,
    assets: [...generalAssets(input.action), ...areaAssets(input.action)],
    recommendedRecipeIds: recipeIds,
    eligibleAIJobs: aiJobs.map((job) => ({ commitmentId: job.commitmentId, recipeId: job.recipeId, label: job.recipeLabel })),
    missingInputs,
    manualSteps: input.action.manualSteps,
    verification: input.action.verification,
    boundary: input.action.actionAuthority === "canonical-growth-action"
      ? `${UNIFIED_GROWTH_CONTROL_BOUNDARY} This pack is bound to canonical GrowthAction ${input.action.canonicalGrowthActionId} from compiler run ${input.action.compilerRunId}; preparing it grants no external mutation or independent verification authority.`
      : `${UNIFIED_GROWTH_CONTROL_BOUNDARY} This is a compatibility/proposal pack and has no canonical GrowthAction execution authority.`,
  };
}

function stageStatus(input: { complete?: boolean; ready?: boolean; blocked?: boolean }): GrowthControlStageStatus {
  if (input.complete) return "complete";
  if (input.blocked) return "blocked";
  if (input.ready) return "ready";
  return "needs-attention";
}

export function compileUnifiedGrowthControlCenter(input: {
  business: { id: string; name: string; primaryGoal: string };
  blueprint: UnifiedGrowthBlueprint;
  guidedSetup: GuidedGrowthSetupPlan;
  activity?: BlueprintControlActivity[];
  evidence?: BlueprintControlEvidence[];
  aiJobs?: MobileOperatorAIJobCard[];
  compiledAt?: string;
}): UnifiedGrowthControlCenter {
  const compiledAt = input.compiledAt || new Date().toISOString();
  const actionAuthority = input.blueprint.actionAuthority;
  const canonicalMode = actionAuthority?.mode === "canonical";
  const operationalActions = canonicalMode
    ? input.blueprint.actions.filter((action) => action.actionAuthority === "canonical-growth-action")
    : input.blueprint.actions;
  const ledger = compileBlueprintManualLedger({
    businessId: input.business.id,
    actions: operationalActions,
    activity: input.activity,
    evidence: input.evidence,
  });
  const packByAction = new Map(input.guidedSetup.assetPacks.map((pack) => [pack.blueprintActionId, pack]));
  const queue = operationalActions.map((action) => ({
    action,
    assetPack: packByAction.get(action.id) || null,
    ledger: ledger.find((row) => row.actionId === action.id) || {
      actionId: action.id, canonicalGrowthActionId: action.canonicalGrowthActionId, actionAuthority: action.actionAuthority, title: action.title, status: "not-started" as const, lastEventAt: null, lastActor: "", note: "", sourceUrl: "", observedEvidenceId: "", observedAt: null,
    },
  }));
  const preparedActions = ledger.filter((row) => row.status === "prepared").length;
  const awaitingObservation = ledger.filter((row) => row.status === "applied-awaiting-observation").length;
  const observedComplete = ledger.filter((row) => row.status === "observed-complete").length;
  const stillMissing = ledger.filter((row) => row.status === "still-missing").length;
  const scanComplete = input.guidedSetup.scanState === "scan-complete";
  const aiReviewReady = input.guidedSetup.aiReviewState === "review-ready";
  const setupComplete = input.guidedSetup.summary.requiredSetupRemaining === 0;
  const readyQueue = queue.filter((row) => row.action.blockers.length === 0 && row.ledger.status !== "observed-complete");
  const anyImplemented = queue.some((row) => ["applied-awaiting-observation", "observed-complete", "still-missing"].includes(row.ledger.status));

  const stages = [
    {
      key: "scan" as const,
      label: "1 · Scan",
      status: stageStatus({ complete: scanComplete, ready: !scanComplete }),
      detail: scanComplete ? `Canonical scan/evidence is available. Coverage ${input.blueprint.evidenceCoveragePercent}%.` : "Scan the selected business with Scout/Maps/website evidence before relying on the Blueprint.",
      next: scanComplete ? "Keep evidence current while researching gaps." : "Open Scout and complete the business scan.",
    },
    {
      key: "ai-review" as const,
      label: "2 · AI review",
      status: stageStatus({ complete: aiReviewReady, ready: scanComplete }),
      detail: aiReviewReady ? "A final AI review/draft overlay is available; canonical evidence remains authoritative." : input.guidedSetup.aiReviewState === "drafts-available" ? "AI drafts exist but the final review layer is not complete." : "AI review is optional until the scan evidence exists.",
      next: aiReviewReady ? "Use AI review to challenge priorities, never as proof." : scanComplete ? "Run Final AI Review or hosted draft jobs where useful." : "Complete the scan first.",
    },
    {
      key: "data-setup" as const,
      label: "3 · Data / setup",
      status: stageStatus({ complete: setupComplete, ready: scanComplete, blocked: input.guidedSetup.nextSetupSteps.some((row) => row.required && row.status === "blocked") }),
      detail: setupComplete ? "All currently required setup layers are complete." : `${input.guidedSetup.summary.requiredSetupRemaining} required setup step(s) remain. Optional APIs do not block manual work unless this Blueprint needs them.`,
      next: setupComplete ? "Proceed with the highest-value Blueprint action." : input.guidedSetup.nextSetupSteps[0]?.title || "Resolve the next required data/access setup step.",
    },
    {
      key: "implementation" as const,
      label: "4 · Implement",
      status: stageStatus({ complete: operationalActions.length > 0 && observedComplete === operationalActions.length, ready: readyQueue.length > 0, blocked: canonicalMode ? operationalActions.length === 0 || (!readyQueue.length && operationalActions.some((row) => row.blockers.length > 0)) : !readyQueue.length && operationalActions.some((row) => row.blockers.length > 0) }),
      detail: canonicalMode
        ? `${operationalActions.filter((row) => !row.blockers.length).length} canonical GrowthAction(s) ready · ${actionAuthority?.proposalCount || 0} analysis proposal(s) · ${preparedActions} prepared · ${awaitingObservation} applied awaiting observation · ${observedComplete} observed complete.`
        : `${input.blueprint.summary.readyActionCount} compatibility Blueprint actions · ${preparedActions} prepared · ${awaitingObservation} applied awaiting observation · ${observedComplete} observed complete.`,
      next: readyQueue[0]?.ledger.status === "prepared" ? `Apply: ${readyQueue[0].action.title}` : readyQueue[0] ? `Prepare: ${readyQueue[0].action.title}` : canonicalMode ? "No canonical GrowthAction is currently ready. Recompile strategy or resolve the canonical blocker; proposal rows are not executable." : "Collect the missing evidence/access shown in the Blueprint.",
    },
    {
      key: "rescan" as const,
      label: "5 · Re-scan",
      status: stageStatus({ complete: anyImplemented && awaitingObservation === 0 && stillMissing === 0, ready: awaitingObservation > 0 || stillMissing > 0 }),
      detail: awaitingObservation ? `${awaitingObservation} applied action(s) still need a source-bound public observation.` : stillMissing ? `${stillMissing} action(s) were re-observed as still missing.` : observedComplete ? `${observedComplete} action(s) have source-bound manual closure evidence.` : "Re-scan becomes active after a manual change is applied.",
      next: awaitingObservation || stillMissing ? "Open the public result, re-scan with Scout, and record what is actually observed." : "No re-scan is currently pending.",
    },
  ];

  let next: UnifiedGrowthControlCenter["next"];
  if (!scanComplete) next = { kind: "scan", title: "Scan this business", detail: "Collect Maps, website and public business evidence first.", actionId: "" };
  else if (!aiReviewReady && input.guidedSetup.aiReviewState !== "drafts-available") next = { kind: "ai-review", title: "Run AI review", detail: "Use the completed scan as the evidence base for the final AI review.", actionId: "" };
  else if (awaitingObservation > 0) {
    const row = queue.find((item) => item.ledger.status === "applied-awaiting-observation")!;
    next = { kind: "rescan", title: `Re-scan: ${row.action.title}`, detail: "Do not mark this complete from intention. Observe the public result and attach its source URL.", actionId: row.action.id };
  } else if (stillMissing > 0) {
    const row = queue.find((item) => item.ledger.status === "still-missing")!;
    next = { kind: "apply", title: `Correct again: ${row.action.title}`, detail: "The latest manual observation says the result is still missing. Re-open the asset pack and correction steps.", actionId: row.action.id };
  } else if (!setupComplete && input.guidedSetup.nextSetupSteps.some((row) => row.required)) {
    const step = input.guidedSetup.nextSetupSteps.find((row) => row.required) || input.guidedSetup.nextSetupSteps[0];
    next = { kind: "setup", title: step?.title || "Finish data setup", detail: step?.why || "Resolve the next required setup dependency.", actionId: "" };
  } else {
    const candidate = queue.find((row) => row.ledger.status === "prepared" && !row.action.blockers.length)
      || queue.find((row) => ["not-started", "blocked"].includes(row.ledger.status) && !row.action.blockers.length);
    if (candidate) {
      next = candidate.ledger.status === "prepared"
        ? { kind: "apply", title: `Apply: ${candidate.action.title}`, detail: "The deterministic asset pack is prepared. Apply manually, then record it as awaiting observation.", actionId: candidate.action.id }
        : { kind: "prepare", title: `Prepare: ${candidate.action.title}`, detail: "Open the action pack, fill required facts, and use an eligible AI draft only when evidence/policy permits.", actionId: candidate.action.id };
    } else if (operationalActions.length && observedComplete === operationalActions.length) {
      next = { kind: "complete", title: canonicalMode ? "Canonical manual loop closed" : "Manual Blueprint loop closed", detail: canonicalMode ? "All current canonical GrowthActions have source-bound manual closure evidence. Independent verification and business outcomes remain separate." : "All current Blueprint actions have source-bound manual closure evidence. Continue measuring real business outcomes separately.", actionId: "" };
    } else if (canonicalMode && operationalActions.length === 0) {
      next = { kind: "research", title: "Compile a canonical GrowthAction", detail: "Analysis proposals exist, but the latest Strategy Compiler run has not materialized an executable GrowthAction. Recompile after resolving missing evidence/constraints.", actionId: "" };
    } else {
      next = { kind: "research", title: "Collect the next missing evidence", detail: canonicalMode ? "The remaining canonical GrowthActions are blocked. Resolve canonical evidence/access/constraint blockers; proposal rows cannot bypass this authority." : "The remaining Blueprint actions are blocked by evidence/access. Follow Research Mode / Setup Navigator.", actionId: "" };
    }
  }

  return {
    schemaVersion: 1,
    modeVersion: UNIFIED_GROWTH_CONTROL_VERSION,
    compiledAt,
    businessId: input.business.id,
    businessName: input.business.name,
    primaryOutcome: clean(input.business.primaryGoal) || input.blueprint.primaryOutcome,
    summary: {
      evidenceCoveragePercent: input.blueprint.evidenceCoveragePercent,
      setupLayersComplete: input.guidedSetup.summary.completeLayers,
      setupLayersTotal: input.guidedSetup.summary.totalLayers,
      blueprintReadyActions: operationalActions.filter((row) => !row.blockers.length).length,
      preparedActions,
      awaitingObservation,
      observedComplete,
      stillMissing,
    },
    stages,
    next,
    queue,
    boundary: canonicalMode
      ? `${UNIFIED_GROWTH_CONTROL_BOUNDARY} Canonical action authority is active: only GrowthActions from compiler run ${actionAuthority?.compilerRunId || "unknown"} can enter prepare/apply/re-scan/manual closure state; ${actionAuthority?.proposalCount || 0} proposal row(s) remain analysis-only.`
      : `${UNIFIED_GROWTH_CONTROL_BOUNDARY} Compatibility fallback is active because no current canonical Strategy Compiler run is available.`,
  };
}
